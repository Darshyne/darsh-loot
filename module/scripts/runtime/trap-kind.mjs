/**
 * TRP-174: « Every trap of this kind » — a trap token's « Save » carried to its actor, the actor's prototype token (the next drops) and the
 * other traps of that actor, on every scene: the CHANGED fields only. One operation with the token's own « Save »: a write refused undoes all.
 */
import { loc, log } from "../shared.mjs";
import { draftChanges } from "../core/trap-draft.mjs";
import { changesFor, kindChanges, prototypeWrites } from "../core/trap-kind.mjs";
import { mergeSimple } from "../core/simple-trap.mjs";
import { operation, updateWithin } from "../adapter/ledger.mjs";
import { siblingTraps, simpleTrapOf, updateSimpleTrap } from "../adapter/simple-trap-edit.mjs";

const unlinked = h => (h.kind === "token") && !h.doc.isLinked;

/** A trap set apart keeps its own copy of what the actor launches: the changed fields are merged into it, never the whole form. */
async function followSimple(actor, before, simple, op) {
  const now = simpleTrapOf(actor);
  if ( !before || !now ) return;   // more than the form holds: the GM's own work on that trap
  const values = mergeSimple(before.values, simple.was, simple.values);
  await updateSimpleTrap(actor, values, actor.name, op);
}

/**
 * @param {object} carrier    a trap token's (adapter/trap-carrier.mjs)
 * @param {object} initial    the draft read when the window opened
 * @param {object} draft      the draft saved
 * @param {object|null} simple  the simple form's (`checkSimple`)
 * @param {() => Promise<boolean>} save   the token's own « Save »
 * @returns {Promise<boolean>}
 */
export async function saveKind(carrier, initial, draft, simple, save) {
  const base = carrier.doc.baseActor, label = loc("TrapScope.SaveLabel", { name: base.name });
  const changes = kindChanges(draftChanges(carrier.kind, initial, draft));
  const siblings = siblingTraps(base, carrier.doc.uuid);
  let saved = false;
  await operation({ label, journal: false, secret: true }, async op => {
    const old = base.name, renamed = simple?.renamed ? simple.name : null;
    if ( simple ) {
      const own = siblings.filter(unlinked).map(h => ({ actor: h.doc.actor, before: simpleTrapOf(h.doc.actor) }));
      await updateSimpleTrap(base, mergeSimple(simpleTrapOf(base).values, simple.was, simple.values), renamed ?? old, op);
      for ( const { actor, before } of own ) await followSimple(actor, before, simple, op);
    }
    if ( Object.keys(changes).length ) await updateWithin(op, label, base, prototypeWrites(changes, draft, base.uuid));
    for ( const h of siblings ) {
      const fields = Object.fromEntries(Object.entries(changesFor(h.kind, changes)).map(([k, v]) => [h.prefix + k, v]));
      // A token the GM renamed keeps its name.
      if ( renamed && (h.kind === "token") && (h.doc.name === old) ) fields.name = renamed;
      await updateWithin(op, label, h.doc, fields);
    }
    saved = await save();
    if ( !saved ) throw new Error("this trap's own settings were refused");
  });
  log.info(`trap kind ${base.name}: ${[...Object.keys(changes), ...(simple ? ["the simple form"] : [])].join(", ")} on ${siblings.length} other trap(s)`);
  if ( siblings.length ) ui.notifications.info(loc((siblings.length === 1) ? "TrapScope.DoneOne" : "TrapScope.DoneMany", { n: siblings.length }));
  return saved;
}
