/**
 * Lot 5a (TRP-45, decision 4): the carrier actor of an item of the GM's own marked « trap » (`flags.darsh-loot.trap`). An item alone
 * casts nothing: its activities must belong to an actor. At its first drop, an NPC « Trap — <name> » of creature type « Trap » is made
 * once, holding a copy of the item, in a folder « DAS · Traps »; it is found again by `flags.darsh-loot.fromItem` afterwards.
 * A cancelled creation keeps this actor and its folder on purpose: they are the item's carrier, reused by its next drop.
 * TRP-112: also the world copy of a compendium trap actor, which dnd5e cannot use from its compendium (`worldCopyOf`, `makeWorldCopy`).
 * Never for a premium module's item (a DMG trap item goes through core/dmg-traps.mjs): only a world item is marked.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { isDuplicate } from "../core/simple-trap-model.mjs";
import { playsAlike, sameName, sheetPlayed } from "../core/trap-played-sheet.mjs";
import { sourcesOf } from "../core/trap-export-link.mjs";

/** Is this item marked « trap » (a world item only)? */
export const isMarkedTrapItem = item => (item?.documentName === "Item") && !item.parent && !item.pack
  && (item.getFlag(MODULE_ID, "trap") === true);

let folderPending = null;

/** The folder of these actors, made once (found by its flag, whatever its name became), even when two actors are made at once. */
export function trapFolder() {
  const found = game.folders.find(f => (f.type === "Actor") && f.getFlag(MODULE_ID, "trapActors"));
  if ( found ) return Promise.resolve(found);
  folderPending ??= Folder.create({ name: loc("TrapActor.Folder"), type: "Actor", flags: { [MODULE_ID]: { trapActors: true } } })
    .finally(() => { folderPending = null; });
  return folderPending;
}

/** The carrier actors being made, by item UUID. */
const making = new Map();

/**
 * The trap actor that carries this marked item: the one made earlier, else a new one.
 * @param {Item} item
 * @returns {Promise<Actor>}
 */
export function trapActorForItem(item) {
  // One at a time per item: two quick drops would each find nothing and make two actors (review, 7).
  const running = making.get(item.uuid);
  if ( running ) return running;
  const promise = findOrMake(item).finally(() => making.delete(item.uuid));
  making.set(item.uuid, promise);
  return promise;
}

async function findOrMake(item) {
  const existing = game.actors.find(a => (a.getFlag(MODULE_ID, "fromItem") === item.uuid) && !isDuplicate(a));
  if ( existing ) return existing;
  const folder = await trapFolder();
  const data = item.toObject();
  delete data._id;
  return Actor.create({
    name: loc("TrapActor.Name", { name: item.name }), type: "npc", img: item.img, folder: folder?.id ?? null,
    system: { details: { type: { value: "custom", custom: "Trap" } } },
    items: [data],
    flags: { [MODULE_ID]: { fromItem: item.uuid } }
  });
}

/** Does this actor have an activity to play? */
export const canPlay = actor => !!actor?.items.some(i => i.system.activities?.size);

/**
 * The world actor already made from this compendium entry, or null: matched on its source. One able to play first,
 * our own copy before one imported by hand, renamed or changed by the GM, but not both: that one is another trap (`sameName`); else our own copy even with nothing left to play — a second one is never made. Never a
 * duplicate the GM made of it: that one is a trap of its own (TRP-168).
 */
export async function worldCopyOf(uuid) {
  const names = a => [a?.name, a?.flags?.babele?.originalName];
  const copies = game.actors.filter(a => (a._stats?.compendiumSource === uuid) && !isDuplicate(a));
  if ( copies.some(a => !a.getFlag(MODULE_ID, "trapCopy")) ) {
    const original = await fromUuid(uuid).catch(() => null);
    for ( const a of copies.filter(a => !a.getFlag(MODULE_ID, "trapCopy")) ) {
      if ( original && !sameName(names(a), names(original)) && await changedHere(a) ) copies.splice(copies.indexOf(a), 1);
    }
  }
  const ours = list => list.find(a => a.getFlag(MODULE_ID, "trapCopy"));
  const able = copies.filter(canPlay);
  return ours(able) ?? able[0] ?? ours(copies) ?? null;
}

/** TRP-180: the actor whose sheet this trap plays now — nothing is made here: a compendium trap not copied yet is its compendium's. */
export async function playedActor(uuid) {
  const played = await sheetPlayed(uuid, worldCopyOf);
  return played.copy ?? (played.uuid ? fromUuid(played.uuid).catch(() => null) : null);
}

/** TRP-180: does this actor of the world play otherwise than the compendium sheet it came from? False when that one cannot be read. */
export async function changedHere(actor) {
  if ( !actor || actor.pack || isDuplicate(actor) ) return false;
  const source = sourcesOf(actor).find(s => s.startsWith("Compendium.") && !s.startsWith("Compendium.world."));
  const original = source ? await fromUuid(source).catch(() => null) : null;
  return !!original && !playsAlike(game.actors.fromCompendium(original), actor.toObject());
}

/** The copies being made, by compendium UUID. */
const copying = new Map();

/** At the active GM: the one world copy of a compendium trap actor, in the trap actors' folder. Two traps at once share it. */
export function makeWorldCopy(actor) {
  const running = copying.get(actor.uuid);
  if ( running ) return running;
  const promise = (async () => {
    const existing = await worldCopyOf(actor.uuid);
    if ( existing ) return existing;
    const folder = await trapFolder();
    const data = game.actors.fromCompendium(actor);
    foundry.utils.mergeObject(data, { folder: folder?.id ?? null, flags: { [MODULE_ID]: { trapCopy: true } } });
    if ( data._stats ) data._stats.duplicateSource = null;   // its author's, of another world: not a duplicate of this one
    data.ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE };   // whatever the compendium gave: never in the players' sidebar
    return Actor.implementation.create(data);
  })().finally(() => copying.delete(actor.uuid));
  copying.set(actor.uuid, promise);
  return promise;
}
