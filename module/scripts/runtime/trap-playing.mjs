/**
 * TRP-113, at the active GM: what a chest's opening must know of its trap beyond its written state. In memory on purpose: a reload
 * forgets it, so a chest can never stay locked out. A leaf file: taking, sharing and depositing ask it too.
 */
import { loc } from "../shared.mjs";
import { trapHandle, trapMasked } from "../adapter/trapped.mjs";

/** Traps whose chest a GM let open while they were still playing: they hold nothing closed until they go off again, their turn included. */
const released = new Set();

/** What is being done with a trap now: `fire` (it goes off, its activity is being used), `judge` (the GM's window). */
const runs = new Map();

/**
 * Start one of these on this trap. Null when it is already under way; else the function that ends it (and only it: a run given up,
 * `releaseTrap`, then started again is not ended by the first one).
 * @param {"fire"|"judge"} what
 */
export function startRun(what, uuid) {
  const key = `${what}|${uuid}`;
  if ( runs.has(key) ) return null;
  const run = Symbol(key);
  runs.set(key, run);
  if ( what === "fire" ) released.delete(uuid);   // it goes off again: it holds its chest closed again
  return () => {
    if ( runs.get(key) !== run ) return;
    runs.delete(key);
    changed(uuid);
  };
}

/** Called with a trap's UUID each time something that kept it playing ends (runtime/trap-door.mjs). */
const listeners = [];
export const onTrapEnds = fn => { listeners.push(fn); };
const changed = uuid => { for ( const fn of listeners ) fn(uuid); };

/**
 * At the active GM: this trap went off and is not played to its end yet — being used, its window open, or waiting for its turn. Taken out
 * of play meanwhile, it holds nothing closed any more (lot 5d: a trap out of play does nothing at all).
 */
export const trapPlaying = h => !!h && !trapMasked(h) && !released.has(h.uuid) && (runs.has(`fire|${h.uuid}`) || runs.has(`judge|${h.uuid}`) || waitsForTurn(h.uuid));

/**
 * At the active GM: the chest opens again, whatever its trap is still doing (reset, or a GM's « Open anyway »): an activity may wait for
 * ever on a prompt nobody answers. It lasts until the trap goes off again: its turn in the initiative, still to come, closes nothing.
 */
export function releaseTrap(uuid) {
  released.add(uuid);
  for ( const what of ["fire", "judge"] ) runs.delete(`${what}|${uuid}`);
  waiting.delete(uuid);
  changed(uuid);
}

/** At the active GM: nothing is taken from, put into or shared from a container whose trap is still being played. A GM may. */
export function refuseWhilePlaying(source, user) {
  if ( user.isGM || (source.kind !== "container") || !trapPlaying(trapHandle(source.doc)) ) return;
  throw new Error(loc("TrappedTrap.StillPlaying", { name: source.name }));
}

/** Traps waiting for their turn in the combat they started (advanced mode): trap UUID → combat id. */
const waiting = new Map();

export const waitForTurn = (uuid, combat) => { waiting.set(uuid, combat.id); };
export const turnPlayed = uuid => { waiting.delete(uuid); changed(uuid); };

/** Is this trap still waiting for its turn? No longer once the GM ended that combat, or its round went by. */
export function waitsForTurn(uuid) {
  const combat = game.combats.get(waiting.get(uuid));
  if ( combat && ((combat.round ?? 0) <= 1) ) return true;
  waiting.delete(uuid);
  return false;
}

/** Chests and doors whose trap rearms at once (a delay of 0): trap UUID → who set it off, and opens on the next try. */
const passes = new Map();

/** A trap that holds something closed while it is played: a chest's, a door's (TRP-22). */
export const holdsClosed = h => ["container", "door"].includes(h?.kind);

const rearmsAtOnce = h => holdsClosed(h) && (h.trap.rearm === "time") && !(h.trap.delay > 0);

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
