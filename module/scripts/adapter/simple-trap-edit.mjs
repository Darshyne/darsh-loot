/**
 * TRP-118: a simple trap (core/simple-trap.mjs) edited again from the trap window — is this actor still one, which other traps use it,
 * a few words on an actor the form cannot hold, and the writes of « Save ».
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { readSimple, simpleChanges, simpleEffect, simpleProblems } from "../core/simple-trap.mjs";
import { bodyWrites, readBody } from "../core/trap-body.mjs";
import { conditionOf, simpleIds, simpleLists } from "./simple-trap.mjs";
import { lockedTrapActor } from "./trap-sheet.mjs";
import { allTraps } from "./trapped.mjs";

const stored = actor => readSimple(actor.name, actor.items.map(i => i.toObject()), actor.system);

/**
 * The simple trap this actor holds, or null: made by the form, of this world, and still nothing more than the form shows. A trap token's own
 * actor is read as it is, its world actor saying what it was made from.
 * @param {Actor|null} actor
 * @returns {{ values: object, ids: object }|null}
 */
export function simpleTrapOf(actor) {
  const base = actor?.isToken ? actor.token.baseActor : actor;
  if ( (base?.documentName !== "Actor") || (base.getFlag(MODULE_ID, "simpleTrap") !== true) || lockedTrapActor(base) ) return null;
  const read = stored(actor);
  return (read && !Object.keys(simpleProblems(read.values, simpleIds(simpleLists()))).length) ? read : null;
}

/** The other traps of this world this actor serves, on every scene, as handles (`own`: the uuid of the one being edited). */
export function siblingTraps(actor, own) {
  return game.scenes.reduce((list, scene) => list.concat(allTraps(scene)
    .filter(h => (h.uuid !== own) && ((h.kind === "token") ? (h.doc.actorId === actor.id) : (h.trap.actor === actor.uuid)))), []);
}
export const otherTrapsOf = (actor, own) => siblingTraps(actor, own).length;

const SHOWN = 4;

/** « DC 13 Constitution »: dnd5e's own label names the ability behind the DC, none for a fixed one, never the one that saves. */
function saveLabel(activity) {
  const dc = activity.save?.dc?.value;
  if ( !dc ) return "";
  const names = [...(activity.save.ability ?? [])].map(id => CONFIG.DND5E.abilities[id]?.label).filter(Boolean);
  return game.i18n.format("DND5E.SaveDC", { dc, ability: game.i18n.getListFormatter({ type: "disjunction" }).format(names) }).trim();
}

/** What an actor the form does not hold launches, in dnd5e's own words: one line by activity, the first ones only. */
export function strikeSummary(actor) {
  const items = (actor?.items?.contents ?? []).filter(i => i.system.activities?.size);
  const lines = items.flatMap(item => item.system.activities.contents.map(a => {
    const { toHit, damages } = a.labels ?? {};
    const what = [toHit, saveLabel(a), ...(damages ?? []).map(d => d.label)].filter(Boolean).join(" · ");
    const name = a.name || item.name;
    return what ? loc("SimpleTrap.SummaryLine", { name, what }) : name;
  }));
  const more = lines.length - SHOWN;
  return (more > 0) ? [...lines.slice(0, SHOWN), (more > 1) ? loc("SimpleTrap.MoreEffects", { n: more }) : loc("SimpleTrap.MoreEffect")] : lines;
}

/** TRP-153: the trap's Armor Class, Hit Points and damage immunities and resistances, on its sheet. */
async function updateBody(actor, values, op, done) {
  const writes = bodyWrites(readBody(actor.system), values, actor.system.attributes.hp.value);
  if ( !Object.keys(writes).length ) return;
  const old = Object.fromEntries(Object.keys(writes).map(path => [path, foundry.utils.deepClone(foundry.utils.getProperty(actor._source, path)) ?? null]));
  await actor.update(writes);
  op.did(done, () => actor.update(old));
}

/**
 * Writes a saved form on its actor: only what changed. Each write is undone if a later one fails (adapter/ledger.mjs `operation`).
 * @param {Actor} actor
 * @param {object} values   checked (`simpleProblems`)
 * @param {string} name
 * @param {{ did: Function }} op
 */
export async function updateSimpleTrap(actor, values, name, op) {
  const read = simpleTrapOf(actor);
  if ( !read ) throw new Error(`${actor.uuid} is no longer a simple trap`);
  // Read again at each write: the first one on a token's own actor replaces its item by the token's copy.
  const itemNow = () => actor.items.get(read.ids.item);
  const item = itemNow(), done = loc("SimpleTrap.EditLabel", { name: actor.name });
  const old = { name: actor.name, item: item.name, token: actor.isToken ? null : actor.prototypeToken.name, data: item.toObject() };
  const activity = old.data.system.activities[read.ids.activity];
  const change = simpleChanges(read, values, activity, foundry.utils.randomID());
  const { ForcedReplacement } = foundry.data.operators;
  const path = `system.activities.${read.ids.activity}`;

  if ( name !== old.name ) {
    // The token of an actor renamed keeps a name the GM gave it.
    await actor.update({ name, ...((old.token === old.name) ? { "prototypeToken.name": name } : {}) });
    op.did(done, () => actor.update({ name: old.name, ...(actor.isToken ? {} : { "prototypeToken.name": old.token }) }));
  }
  await updateBody(actor, values, op, done);
  const effect = (change.effect === "new") ? (change.replace ?? change.fields).effects[0]._id : null;
  if ( effect ) {
    await item.createEmbeddedDocuments("ActiveEffect", [simpleEffect(values.condition, { effect, ...conditionOf(values.condition) })], { keepId: true });
    op.did(done, () => itemNow().effects.get(effect)?.delete());
  }
  const writes = change.replace ? { [path]: ForcedReplacement.create(change.replace) }
    : Object.fromEntries(Object.entries(change.fields).map(([k, v]) => [`${path}.${k}`, v]));
  if ( (name !== old.name) && (old.item === old.name) ) writes.name = name;
  if ( Object.keys(writes).length ) {
    await itemNow().update(writes);
    op.did(done, () => itemNow().update({ name: old.item, [path]: ForcedReplacement.create(activity) }));
  }
  if ( (change.effect !== "keep") && read.ids.effect ) {
    const gone = old.data.effects.find(e => e._id === read.ids.effect);
    await itemNow().effects.get(read.ids.effect)?.delete();
    op.did(done, () => itemNow().createEmbeddedDocuments("ActiveEffect", [gone], { keepId: true }));
  }
}
