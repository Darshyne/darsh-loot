/**
 * The arrival: the one stage between « a creature enters » and what its entry sets off (TRP-198 to TRP-200) — traps, hazards, mechanisms.
 *
 * Foundry sends `tokenMoveIn` when a move is WRITTEN: every screen still draws the creature at its start. Like the core's own teleporter
 * (data/region-behaviors/teleport-token.mjs `#onTokenMoveIn`): whoever moves the creature stops it, then the client that acts waits for the
 * drawing. Two of the core's signals, and no delay of ours:
 * - `movement.animation.ended`: this part of the path is drawn here. It settles at once when this client does not draw the scene, and
 *   `game.raceWithWindowHidden` gives up when the window is hidden, where a drawing never ends;
 * - `movement.finished`: the whole move is over — completed, stopped by its mover, or its mover disconnected.
 */
import { log } from "../shared.mjs";
import { squareAt, takenAway } from "../core/arrival.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/** At the active GM: the arrivals waited for, by movement. A creature entering several triggers at once arrives once for all of them. */
const arrivals = new Map();

/** The movements by which this client puts a creature on its square: they are not entries. */
const placements = new Set();

/**
 * A creature entered and sets something off: `play` runs at the active GM once it has arrived. It must check again what may have changed
 * meanwhile (a trap set off by another creature).
 * @param {object} event  the core's `tokenMoveIn`
 * @param {object} options
 * @param {boolean} options.stops  the creature stops there, and is put on its square
 * @param {() => Promise<*>|*} options.play
 */
export function onArrival(event, { stops, play }) {
  const { token, movement } = event.data;
  if ( placements.has(movement.id) ) return;
  // Only the client that moves a creature can stop it (documents/token.mjs `stopMovement`).
  if ( stops && event.user?.isSelf ) token.stopMovement();
  if ( !isActiveGM() ) return;
  let arrival = arrivals.get(movement.id);
  if ( !arrival ) {
    arrival = { stops: false };
    arrival.done = arrive(token, movement, arrival).finally(() => arrivals.delete(movement.id));
    arrivals.set(movement.id, arrival);
  }
  arrival.stops ||= stops;   // read after the drawing: every trigger of this entry has spoken by then
  arrival.done.then(arrived => (arrived ? play() : null)).catch(err => log.error(`arrival of ${token.name}:`, err));
}

/** Resolves once the creature has arrived: false when it is gone, or when a GM moved it again. */
async function arrive(token, movement, arrival) {
  await game.raceWithWindowHidden(movement.animation.ended);
  if ( arrival.stops ) await movement.finished;
  if ( (token.parent?.tokens.get(token.id) !== token) || takenAway(movement, token.movement) ) return false;
  if ( arrival.stops ) await place(token, movement.passed.waypoints.at(-1));
  return true;
}

/**
 * On the square where it entered, wherever it was moved since. At once (`animate: false`): the core draws moves one after the other, and a
 * creature that left again would be seen walking away before it is brought back.
 */
async function place(token, entry) {
  const { elevation, level } = entry;
  const to = { ...squareAt(entry, token.parent.grid), elevation, level };
  if ( Object.entries(to).every(([k, v]) => token._source[k] === v) ) return;
  const id = foundry.utils.randomID();
  placements.add(id);
  try { await token.move({ ...to, action: "displace" }, { id, animate: false }); }
  catch(err) { log.warn(`arrival: ${token.name} not put on its square`, err.message); }
  finally { placements.delete(id); }
}
