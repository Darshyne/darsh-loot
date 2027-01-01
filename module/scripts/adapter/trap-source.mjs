/**
 * TRP-207, TRP-208: the trap actors the « Create a trap » window may start from, one of them as its drop would have it, its copy, and what
 * a changed one writes. A copy is a kind of trap of its own (core/simple-trap-model.mjs `isDuplicate`): the trap it comes from, the GM's or
 * the DMG's, is never written.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { chosenTrap } from "../core/trap-creator.mjs";
import { changesOf, editedSettings, rebase } from "../core/trap-creator-source.mjs";
import { readText, sameText, summaryLines } from "../core/trap-creator-text.mjs";
import { isVideo } from "../core/trap-images.mjs";
import { trapChecks } from "../core/traps.mjs";
import { operation, updateWithin } from "./ledger.mjs";
import { siblingTraps, simpleTrapOf, strikeSummary, updateSimpleTrap } from "./simple-trap-edit.mjs";
import { isSimpleModel } from "./simple-trap-model.mjs";
import { lockedTrapActor, premiumText } from "./trap-sheet.mjs";
import { activityNow, definesArea } from "./trap-attack-area.mjs";
import { trapFolder } from "./trap-actor.mjs";
import { dmgTraps } from "./trap-carrier.mjs";
import { isTrapActor } from "./trapped.mjs";

/** A trap actor of this world: one that may be copied. */
export const isTrapNpc = actor => (actor?.documentName === "Actor") && (actor.type === "npc") && !actor.pack && !actor.isToken && isTrapActor(actor);

/**
 * May it be changed in the window? Not the « Simple trap » model, which each drop copies, nor a premium trap's world copy, which every trap
 * that names it shares (TRP-116): the GM starts from a copy of these.
 */
export const isTrapToEdit = actor => isTrapNpc(actor) && !isSimpleModel(actor) && !lockedTrapActor(actor);

/** What may be copied: `{ world, dmg }`, lists of `{ uuid, name }` by name. */
export async function trapSources() {
  const world = game.actors.filter(isTrapNpc).map(({ uuid, name }) => ({ uuid, name })).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
  return { world, dmg: await dmgTraps() };
}

/** The DCs written in a trap actor's texts (the DMG's), or null (core/traps.mjs `trapChecks`). */
export const actorChecks = actor => trapChecks(actor.items.contents.flatMap(i => [i.system.description?.value ?? "",
  ...(i.system.activities?.contents ?? []).map(a => a.description?.chatFlavor ?? "")]));

/** The lines of the summary last written in its biography: what the module may replace there. */
const ownLines = actor => actor.getFlag(MODULE_ID, "trapSummary") ?? [];

/** The GM's own words in its biography (TRP-209), or null: a premium module's trap, whose text stays as it is. */
function wordsOf(actor) {
  const { summary, words } = readText(actor.system.details.biography.value, ownLines(actor));
  return (!summary && premiumText(actor)) ? null : words;
}

/** May a player open its sheet? dnd5e shows the biography to whoever has the least right on it. */
export const seenByPlayers = actor => Object.entries(actor.ownership).some(([id, level]) => (level > CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE)
  && ((id === "default") || (game.users.get(id)?.isGM === false)));

/** A trap actor as the window reads it (core/trap-creator-source.mjs `fromTrap`). Its DCs are those its next token would have. */
export function readTrap(actor) {
  const own = actor.prototypeToken.flags?.[MODULE_ID] ?? {}, raw = foundry.utils.deepClone(own.trap ?? {});
  const found = (own.trapChecksFrom === actor.uuid) ? null : actorChecks(actor);
  const trap = found ? { ...raw, hidden: { ...raw.hidden, ...found.hidden }, disarmDc: found.disarmDc, failure: found.failure } : raw;
  const values = simpleTrapOf(actor)?.values ?? null;
  // A token may draw one image among several (`*`): the sheet's is shown then.
  const src = actor.prototypeToken.texture.src, img = (!src || actor.prototypeToken.randomImg) ? actor.img : src;
  return { uuid: actor.uuid, name: actor.name, img, values, sheet: values ? [] : strikeSummary(actor), trap, hasArea: definesArea(activityNow(actor, raw.activity)), text: wordsOf(actor) };
}

/** How many traps of this kind are placed, on every scene. */
export const placedOf = actor => siblingTraps(actor, null).length;

const BIOGRAPHY = "system.details.biography.value";

/** The data of a copy, before the answers of the simple form. */
function copyData(source, state, folder, biography) {
  const data = source.pack ? game.actors.fromCompendium(source) : source.toObject(), _id = foundry.utils.randomID(), name = state.name.trim();
  const { simpleModel, fromItem, trapCopy, ...own } = data.flags?.[MODULE_ID] ?? {}, token = data.prototypeToken;
  for ( const item of data.items ) if ( item.name === data.name ) item.name = name;
  if ( changesOf(state).img ) {
    if ( !isVideo(state.img) ) {
      for ( const item of data.items ) if ( item.img === data.img ) item.img = state.img;
      data.img = state.img;
    }
    Object.assign(token, { randomImg: false, texture: { ...token.texture, src: state.img } });
  }
  // Its DCs are written: never read again from its texts at the drop.
  token.flags = { ...token.flags, [MODULE_ID]: { ...token.flags?.[MODULE_ID], trap: chosenTrap(state), trapChecksFrom: `Actor.${_id}` } };
  if ( biography !== null ) foundry.utils.setProperty(data, BIOGRAPHY, biography);
  delete data.sort;
  return { ...data, _id, name, folder, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }, prototypeToken: { ...token, name },
    flags: { ...data.flags, [MODULE_ID]: { ...own, ...((biography !== null) ? { trapSummary: summaryLines(biography) } : {}), ownTrap: true } } };
}

/**
 * A copy of the trap chosen, with the GM's answers; nothing is left of one that could not be finished.
 * @param {object} state   core/trap-creator-source.mjs `fromTrap`
 * @param {string|null} folder   an actors' folder, else « DAS · Traps »
 * @param {string|null} biography   null: its text stays as it is
 * @returns {Promise<Actor|null>}  null: refused
 */
export async function copyTrap(state, folder=null, biography=null) {
  const source = await fromUuid(state.source);
  if ( !source ) throw new Error(`${state.source} is no longer there`);
  const actor = await Actor.implementation.create(copyData(source, state, folder ?? (await trapFolder())?.id ?? null, biography), { keepId: true });
  if ( !actor || state.sheet || !changesOf(state).values ) return actor ?? null;
  try { await operation({ label: loc("SimpleTrap.EditLabel", { name: actor.name }), journal: false, secret: true }, op => updateSimpleTrap(actor, state.values, actor.name, op)); }
  catch(err) {
    await actor.delete().catch(failure => log.warn("trap creator: the unfinished copy stays:", failure.message));
    throw err;
  }
  return actor;
}

/**
 * Writes what the GM changed on the trap itself, as it is now; all of it, or nothing. What was changed elsewhere since the window opened
 * stays. The traps already placed keep their own settings.
 * @param {object} draft   core/trap-creator-source.mjs `fromTrap`
 * @param {(state: object) => string|null} [write]   its biography from what is saved; null: left alone
 */
export async function saveTrap(draft, write=() => null) {
  const actor = await fromUuid(draft.source);
  if ( !actor ) throw new Error(`${draft.source} is no longer there`);
  const { state, lost } = rebase(draft, readTrap(actor)), name = state.name.trim(), changed = changesOf(state);
  if ( lost ) throw new Error(`${actor.uuid} is no longer a simple trap`);
  const biography = write(state);
  const label = loc("SimpleTrap.EditLabel", { name: actor.name }), token = "prototypeToken";
  await operation({ label, journal: false, secret: true }, async op => {
    if ( !state.sheet && (changed.values || changed.name) ) await updateSimpleTrap(actor, state.values, name, op);
    else if ( changed.name ) await updateWithin(op, label, actor, { name, ...((actor.prototypeToken.name === actor.name) ? { [`${token}.name`]: name } : {}) });
    if ( changed.img ) {
      const before = actor.img, still = !isVideo(state.img);   // a sheet shows no video: it keeps its image
      await updateWithin(op, label, actor, { ...(still ? { img: state.img } : {}), [`${token}.texture.src`]: state.img, [`${token}.randomImg`]: false });
      if ( still && !state.sheet ) for ( const item of actor.items.filter(i => i.img === before) ) await updateWithin(op, label, item, { img: state.img });
    }
    const own = `${token}.flags.${MODULE_ID}`, settings = Object.fromEntries(Object.entries(editedSettings(state)).map(([key, v]) => [`${own}.trap.${key}`, v]));
    await updateWithin(op, label, actor, { ...settings, ...(changed.spot ? { [`${own}.trapChecksFrom`]: actor.uuid } : {}),
      ...(((biography !== null) && !sameText(actor.system.details.biography.value, biography, ownLines(actor))) ? { [BIOGRAPHY]: biography, [`flags.${MODULE_ID}.trapSummary`]: summaryLines(biography) } : {}) });
  });
  return actor;
}
