/**
 * TRP-117, TRP-118: « Save » of a trap window that holds a simple trap's form. A new trap's actor is made here, never before: « Cancel »
 * leaves nothing, and a « Save » that fails afterwards takes it away again. A simple trap edited again is written here too, undone the
 * same way.
 */
import { loc, log } from "../shared.mjs";
import { setDraftValue } from "../core/trap-draft.mjs";
import { operation, updateWithin } from "../adapter/ledger.mjs";
import { createSimpleTrap } from "../adapter/simple-trap.mjs";
import { otherTrapsOf, updateSimpleTrap } from "../adapter/simple-trap-edit.mjs";

/**
 * @param {object|null} simple   what the form asks (apps/trap-editor-simple.mjs `checkSimple`): `{ actor, values, name, made }`, `actor`
 *   null for a new trap, `made(uuid)` being told once everything is saved
 * @param {object} draft
 * @param {(draft: object) => Promise<boolean>} save   the window's usual « Save »
 * @param {string[]} [born]   the actors this window made, by uuid: a new one is added
 * @returns {Promise<boolean>}
 */
export async function saveSimple(simple, draft, save, born=[]) {
  if ( !simple ) return save(draft);
  if ( !game.user.isGM ) return false;
  return simple.actor ? saveEdited(simple, draft, save) : saveNew(simple, draft, save, born);
}

async function saveNew(simple, draft, save, born) {
  const actor = await createSimpleTrap(simple.values, simple.name);
  if ( !actor ) return false;   // refused by another module's hook
  let saved = false;
  try { saved = await save(setDraftValue(setDraftValue(draft, "actor", actor.uuid), "activity", "")); }
  finally { if ( !saved ) await actor.delete().catch(err => log.warn("simple trap: its actor stays:", err.message)); }
  if ( saved ) { born.push(actor.uuid); simple.made(actor.uuid); }
  return saved;
}

/**
 * A creation cancelled after a « Save » that could not put its trap in play (TRP-42): the actors that window made go with the trap,
 * unless another trap uses them.
 * @param {string[]} born
 */
export async function dropBorn(born) {
  for ( const uuid of born.splice(0) ) {
    const actor = fromUuidSync(uuid, { strict: false });
    if ( actor && !otherTrapsOf(actor, null) ) await actor.delete();
  }
}

/** On a trap token (TRP-173), the token's own copy of the actor; the token takes the name, its actor only when the GM changed it. */
async function saveEdited(simple, draft, save) {
  const { token } = simple, actor = token?.actor ?? simple.actor, label = loc("SimpleTrap.EditLabel", { name: actor.name });
  await operation({ label, journal: false, secret: true }, async op => {
    await updateSimpleTrap(actor, simple.values, (token && !simple.renamed) ? actor.name : simple.name, op);
    if ( token && simple.renamed ) await updateWithin(op, label, token, { name: simple.name });
    if ( !(await save(draft)) ) throw new Error("the trap's own settings were refused");
  });
  simple.made(simple.actor.uuid);
  return true;
}
