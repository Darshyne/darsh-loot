/**
 * Lot 3e (TRP-89, darsh-loot#18): the disarm roll of a trap — a thieves' tools check or a skill check
 * (core/trap-disarm.mjs). Rolled by the disarmer's client, dice shown, no dialog; the GM compares the total to the DC
 * (runtime/traps.mjs `handleDisarm`).
 */
import { loc } from "../shared.mjs";
import { hiddenSkills } from "../core/hidden.mjs";
import { disarmCheckOf, hasDisarmDc } from "../core/trap-disarm.mjs";

/**
 * @param {Actor} actor       the disarmer
 * @param {object} trap       the trap's settings (`h.trap`)
 * @returns {Promise<D20Roll[]|null>}
 */
export function rollDisarm(actor, trap) {
  const target = hasDisarmDc(trap) ? trap.disarmDc : undefined;   // TRP-176: rolled all the same, the card then judges nothing
  const skill = disarmCheckOf(trap);
  if ( skill !== "thief" ) return actor.rollSkill({ skill, target }, { configure: false });
  return actor.rollToolCheck({ tool: "thief", target }, { configure: false });
}

/** Name the check about to be rolled. */
export function disarmConfirmText(trap, names) {
  const skill = disarmCheckOf(trap);
  if ( skill === "thief" ) return loc("TrapZone.ConfirmText", names);
  return loc("TrapZone.ConfirmTextSkill", { ...names, skill: foundry.utils.escapeHTML(game.i18n.localize(hiddenSkills()[skill])) });
}
