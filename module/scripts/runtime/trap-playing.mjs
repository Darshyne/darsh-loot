/**
 * TRP-113, at the active GM: what a chest's opening must know of its trap beyond its written state. In memory on purpose: a reload
 * forgets it, so a chest can never stay locked out.
 */

/** Traps waiting for their turn in the combat they started (advanced mode): trap UUID → combat id. */
const waiting = new Map();

export const waitForTurn = (uuid, combat) => { waiting.set(uuid, combat.id); };
export const turnPlayed = uuid => { waiting.delete(uuid); };

/** Is this trap still waiting for its turn? No longer once the GM ended that combat, or its round went by. */
export function waitsForTurn(uuid) {
  const combat = game.combats.get(waiting.get(uuid));
  if ( combat && ((combat.round ?? 0) <= 1) ) return true;
  waiting.delete(uuid);
  return false;
}

/** Chests whose trap rearms at once (a delay of 0): trap UUID → who set it off, and opens on the next try. */
const passes = new Map();

const rearmsAtOnce = h => (h.kind === "container") && (h.trap.rearm === "time") && !(h.trap.delay > 0);

/** The trap goes off: a pass for whoever set it off, in place of any earlier one. */
export function givePass(h, looter) {
  if ( looter && rearmsAtOnce(h) ) passes.set(h.uuid, looter.uuid);
  else passes.delete(h.uuid);
}

/**
 * Uses up the pass of this opener, if there is one. It is worth nothing, and is forgotten, once the GM reset the trap (no more
 * `triggeredAt`) or changed how it rearms.
 */
export function usePass(h, looter) {
  if ( !rearmsAtOnce(h) || !Number.isFinite(h.trap.triggeredAt) ) { passes.delete(h.uuid); return false; }
  if ( !looter || (passes.get(h.uuid) !== looter.uuid) ) return false;
  return passes.delete(h.uuid);
}
