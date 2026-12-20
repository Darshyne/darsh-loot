/**
 * TRP-59: a combat the trap itself started ends by itself once the trap has acted, when no enemy of the player characters is in it.
 * Pure decision, no Foundry.
 */

/**
 * @param {{ startedByTrap: boolean, combatants: { player: boolean, hostile: boolean, defeated: boolean }[] }} combat
 *   `player`: a player character; `hostile`: its token is hostile to the characters; `defeated`: dead or at 0 hit points.
 * @returns {boolean} true when the combat is to be ended.
 */
export function shouldEndTrapCombat({ startedByTrap, combatants }) {
  if ( !startedByTrap ) return false;
  return !(combatants ?? []).some(c => c && c.hostile && !c.player && !c.defeated);
}
