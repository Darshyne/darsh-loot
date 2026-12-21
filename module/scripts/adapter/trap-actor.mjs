/**
 * Lot 5a (TRP-45, decision 4): the carrier actor of an item of the GM's own marked « trap » (`flags.darsh-loot.trap`). An item alone
 * casts nothing: its activities must belong to an actor. At its first drop, an NPC « Trap — <name> » of creature type « Trap » is made
 * once, holding a copy of the item, in a folder « DAS · Traps »; it is found again by `flags.darsh-loot.fromItem` afterwards.
 * Never for a premium module's item (a DMG trap item goes through core/dmg-traps.mjs): only a world item is marked.
 */
import { MODULE_ID, loc } from "../shared.mjs";

/** Is this item marked « trap » (a world item only)? */
export const isMarkedTrapItem = item => (item?.documentName === "Item") && !item.parent && !item.pack
  && (item.getFlag(MODULE_ID, "trap") === true);

/** The folder of these actors, made once (found by its flag, whatever its name became). */
async function trapFolder() {
  const found = game.folders.find(f => (f.type === "Actor") && f.getFlag(MODULE_ID, "trapActors"));
  if ( found ) return found;
  return Folder.create({ name: loc("TrapActor.Folder"), type: "Actor", flags: { [MODULE_ID]: { trapActors: true } } });
}

/**
 * The trap actor that carries this marked item: the one made earlier, else a new one.
 * @param {Item} item
 * @returns {Promise<Actor>}
 */
export async function trapActorForItem(item) {
  const existing = game.actors.find(a => a.getFlag(MODULE_ID, "fromItem") === item.uuid);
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
