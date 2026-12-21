/**
 * Lot 5a (TRP-45): the DMG 2024's trap items and the trap actor each one stands for. Identifiers of an official Foundry premium module
 * only, no text (suite rule, Core#63). Read in the installed `dnd-dungeon-masters-guide` 3.0.0 on 2026-12-21 (its `equipment` pack,
 * folder « Traps », and its `actors` pack, folder « Traps »): eight pairs, the ids do not all match. The DMG's hazards (their own
 * folders) are not here: dropped, they stay what they are (TRP-101). An item absent from this table is not a trap.
 */

const DMG = "dnd-dungeon-masters-guide";

/** Item id (pack `equipment`) → actor id (pack `actors`). */
export const DMG_TRAP_ITEMS = Object.freeze({
  dmgCollapsingRoo: "dmgCollapsingRoo",
  dmgFallingNet000: "dmgFallingNetTra",
  dmgFirecastingSt: "dmgFireCastingSt",
  dmgHiddenPit0000: "dmgHiddenPitTrap",
  dmgPoisonedDarts: "dmgPoisonedDarts",
  dmgPoisonedNeedl: "dmgPoisonedNeedl",
  dmgRollingStone0: "dmgRollingStoneT",
  dmgSpikedPit0000: "dmgSpikedPitTrap"
});

/**
 * The DMG trap actor's UUID for a DMG trap item's UUID, or null. Only the compendium item itself (an item copied into the world or
 * onto a sheet has another UUID: it is loot).
 * @param {string} uuid
 * @returns {string|null}
 */
export function dmgTrapActorOf(uuid) {
  const match = /^Compendium\.dnd-dungeon-masters-guide\.equipment\.Item\.([A-Za-z0-9]{16})$/.exec(String(uuid ?? ""));
  const id = match?.[1];
  return (id && Object.hasOwn(DMG_TRAP_ITEMS, id)) ? `Compendium.${DMG}.actors.Actor.${DMG_TRAP_ITEMS[id]}` : null;
}

const DMG_TRAP_ACTORS = new Set(Object.values(DMG_TRAP_ITEMS));

/**
 * Is this UUID one of the DMG's eight trap actors? Read from the id alone: the answer when the pack's index does not hold the
 * creature type yet (review, 6: a drop before the index is warmed).
 * @param {string} uuid
 */
export function isDmgTrapActor(uuid) {
  const match = /^Compendium\.dnd-dungeon-masters-guide\.actors\.Actor\.([A-Za-z0-9]{16})$/.exec(String(uuid ?? ""));
  return !!match && DMG_TRAP_ACTORS.has(match[1]);
}
