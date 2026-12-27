/**
 * Lot 3e (TRP-89, darsh-loot#18): the disarm roll of a trap — a thieves' tools check, or an Arcana check for a trap set so
 * (core/trap-disarm.mjs). Rolled by the disarmer's client, dice shown, no dialog; the GM compares the total to the DC
 * (runtime/traps.mjs `handleDisarm`).
 */
import { disarmCheckOf, hasDisarmDc } from "../core/trap-disarm.mjs";

/**
 * @param {Actor} actor       the disarmer
 * @param {object} trap       the trap's settings (`h.trap`)
 * @returns {Promise<D20Roll[]|null>}
 */
export function rollDisarm(actor, trap) {
  const target = hasDisarmDc(trap) ? trap.disarmDc : undefined;   // TRP-176: rolled all the same, the card then judges nothing
  if ( disarmCheckOf(trap) === "arc" ) return actor.rollSkill({ skill: "arc", target }, { configure: false });
  return actor.rollToolCheck({ tool: "thief", target }, { configure: false });
}

/** The confirmation text's key: it names the check about to be rolled. */
export const disarmConfirmKey = trap => (disarmCheckOf(trap) === "arc") ? "TrapZone.ConfirmTextArcana" : "TrapZone.ConfirmText";
