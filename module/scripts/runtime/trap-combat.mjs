/**
 * TRP-59: the combat a trap starts (advanced mode, `springAdvanced`) is marked with a flag; once the trap has acted, it ends by
 * itself when no living hostile creature is in it. A combat that was already running is never marked, so never ended here.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { shouldEndTrapCombat } from "../core/trap-combat.mjs";

const FLAG = "trapCombat";

/** At the active GM: remember that this combat was started by a trap. Never throws. */
export async function markTrapCombat(combat) {
  try { await combat.setFlag(MODULE_ID, FLAG, true); }
  catch(err) { log.warn("trap: combat not marked —", err.message); }
}

/** A combatant as the decision reads it. */
function describe(c) {
  const token = c.token;
  const actor = c.actor;
  return {
    player: !!actor?.hasPlayerOwner,
    hostile: token?.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE,
    defeated: !!c.isDefeated || !!actor?.statuses?.has("dead")
  };
}

/**
 * At the active GM, once the trap has acted: ends the combat if the trap started it and nobody hostile is left in it.
 * @returns {Promise<boolean>} true when the combat was ended (the turn must not be passed then). Never throws.
 */
export async function endTrapCombatIfDone(combat) {
  if ( !combat || !game.combats.get(combat.id) ) return false;
  const startedByTrap = combat.getFlag(MODULE_ID, FLAG) === true;
  if ( !shouldEndTrapCombat({ startedByTrap, combatants: combat.combatants.map(describe) }) ) return false;
  try {
    await combat.delete();
    log.info("trap: its combat has no enemy left, ended");
    return true;
  } catch(err) {
    log.warn("trap: its combat could not be ended —", err.message);
    return false;
  }
}
