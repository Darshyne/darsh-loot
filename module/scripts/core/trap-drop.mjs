/**
 * Lot 5 (TRP-44 replaced, TRP-45): is what the GM drops on the canvas a trap? Pure: the caller reads the documents (synchronously —
 * Foundry's `dropCanvasData` hook does not wait) and hands their facts here.
 *
 * | Dropped                                   | A trap when                                               | The trap's actor     |
 * |-------------------------------------------|-----------------------------------------------------------|----------------------|
 * | an actor (world, or a compendium indexed) | a trap actor (a « Trap » NPC, or its prototype ticked)    | that actor's UUID    |
 * | an item of the DMG                        | in the table of its trap items (core/dmg-traps.mjs)       | the DMG's trap actor |
 * | an item of the world marked « trap »      | its flag `darsh-loot.trap` is true                        | made once (lot 5a-3) |
 * An item dropped from a character's sheet is never a trap (decision 3: it falls on the ground as loot). A player's drop is never one.
 */

/**
 * @param {object} data   the drop data (`{ type, uuid, x, y }`)
 * @param {object} facts
 * @param {boolean} facts.gm             is the dropper a GM?
 * @param {object|null} facts.actor      for an actor: `{ trap: boolean }`, null when unknown (an unindexed compendium)
 * @param {object|null} [facts.item]     for an item: `{ owned: boolean, dmgActor: string|null, marked: boolean }`
 * @returns {{ kind: "actor"|"dmgItem"|"markedItem", actor: string|null }|null}
 */
export function dropKind(data, { gm, actor=null, item=null }={}) {
  if ( !gm || !data || (typeof data.uuid !== "string") || !Number.isFinite(data.x) || !Number.isFinite(data.y) ) return null;
  if ( data.type === "Actor" ) return actor?.trap === true ? { kind: "actor", actor: data.uuid } : null;
  if ( (data.type !== "Item") || !item || item.owned ) return null;
  if ( item.dmgActor ) return { kind: "dmgItem", actor: item.dmgActor };
  if ( item.marked === true ) return { kind: "markedItem", actor: null };
  return null;
}
