/**
 * Lot 3e (TRP-89, darsh-loot#18): the disarm roll of a trap — a thieves' tools check or a skill check
 * (core/trap-disarm.mjs). Rolled by the disarmer's client, dice shown, no dialog; the GM compares the total to the DC
 * (runtime/traps.mjs `handleDisarm`).
 */
import { loc } from "../shared.mjs";
import { disarmCheckChoices, disarmCheckOf, hasDisarmDc, isDisarmTool } from "../core/trap-disarm.mjs";

/**
 * @param {Actor} actor       the disarmer
 * @param {object} trap       the trap's settings (`h.trap`)
 * @returns {Promise<D20Roll[]|null>}
 */
export function rollDisarm(actor, trap) {
  const target = hasDisarmDc(trap) ? trap.disarmDc : undefined;   // TRP-176: rolled all the same, the card then judges nothing
  const check = disarmCheckOf(trap);
  if ( isDisarmTool(check) ) return actor.rollToolCheck({ tool: check, target }, { configure: false });
  return actor.rollSkill({ skill: check, target }, { configure: false });
}

/** Name the check about to be rolled. */
export function disarmConfirmText(trap, names) {
  const check = disarmCheckOf(trap);
  if ( check === "thief" ) return loc("TrapZone.ConfirmText", names);
  const label = game.i18n.localize(disarmCheckChoices()[check]);
  return loc("TrapZone.ConfirmTextCheck", { ...names, check: foundry.utils.escapeHTML(label) });
}
