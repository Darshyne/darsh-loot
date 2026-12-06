/**
 * Looting during a combat (user's decision, 2026-12-06, after Ceddy's report « cannot pick up items during combat »). Pure rules.
 *
 * World setting `combatLoot`:
 *  - `off`: as before 0.25.0 — corpses, chests and ground piles are closed while a combat runs;
 *  - `free`: they open in combat, taking costs nothing;
 *  - `action` (default): they open in combat; **taking** from a corpse or a chest is the Utilize action of the 2024 rules (rummaging
 *    through a body or a chest is more than the one free object interaction of the turn), spent through the Core's turn budget
 *    (`api.budget`), once per turn and per source. Picking something up from a ground pile stays free (« pick up a dropped axe » is
 *    the free object interaction). Looking (opening the window) is always free. A character who is not in the combat pays nothing.
 *
 * Trading with a merchant and pickpocketing stay out of combat, whatever this setting says.
 */

/** The values of the world setting `combatLoot`. */
export const COMBAT_LOOT = Object.freeze(["off", "free", "action"]);

/** The setting's value, made safe: an unknown value is the default (`action`). */
export const combatLootMode = value => (COMBAT_LOOT.includes(value) ? value : "action");

/** Source kinds that open during a combat when the setting allows it: corpses and containers (chests, ground piles). */
export const COMBAT_LOOT_KINDS = Object.freeze(["corpse", "container"]);

/** May a source of this kind be searched while a combat runs? */
export function lootableInCombat(mode, kind) {
  return (combatLootMode(mode) !== "off") && COMBAT_LOOT_KINDS.includes(kind);
}

/**
 * What taking from a source costs in combat: `"action"` or null (free).
 * @param {{ mode: string, kind: string, pile?: boolean, fighting?: boolean }} what
 *   `pile`: the container is a ground pile; `fighting`: the looter is a combatant of the running combat.
 */
export function takeCost({ mode, kind, pile=false, fighting=false }={}) {
  if ( !fighting || (combatLootMode(mode) !== "action") ) return null;
  if ( kind === "corpse" ) return "action";
  if ( kind === "container" ) return pile ? null : "action";
  return null;
}

/** The key of « this character already paid for this source this turn » (combat, round, turn, actor, source). */
export function paidKey(combat, actorId, sourceUuid) {
  if ( !combat || !actorId || !sourceUuid ) return null;
  return `${combat.id}:${combat.round ?? 0}:${combat.turn ?? 0}:${actorId}:${sourceUuid}`;
}

/**
 * Is this corpse reserved for the GM's end-of-combat loot while the combat runs? Only when that feature is on, for a creature no player
 * owns that takes part in a started combat; never once a player forced it open (`released`).
 */
export function reservedInCombat({ endLootOn=false, inStartedCombat=false, playerOwned=false, released=false }={}) {
  return !!endLootOn && !!inStartedCombat && !playerOwned && !released;
}
