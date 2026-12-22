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

export function givePass(h, looter) {
  if ( looter && (h.kind === "container") && (h.trap.rearm === "time") && !(h.trap.delay > 0) ) passes.set(h.uuid, looter.uuid);
}

/** Uses up the pass of this opener, if there is one. */
export function usePass(h, looter) {
  if ( (h.kind !== "container") || !looter || (passes.get(h.uuid) !== looter.uuid) ) return false;
  return passes.delete(h.uuid);
}
