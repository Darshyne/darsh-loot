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
import { takenAway } from "../core/arrival.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/** At the active GM: the arrivals waited for, by movement. A creature entering several triggers at once arrives once for all of them. */
const arrivals = new Map();

/**
 * The movements by which this client puts a creature on its square, with the arrival each one ends: not an entry again in the regions of
 * that arrival. In any other region it is one: the creature does stand on that trigger.
 */
const placements = new Map();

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
  if ( placements.get(movement.id)?.regions.has(event.region) ) return;
  // Only the client that moves a creature can stop it (documents/token.mjs `stopMovement`).
  if ( stops && event.user?.isSelf ) token.stopMovement();
  if ( !isActiveGM() ) return;
  let arrival = arrivals.get(movement.id);
  if ( !arrival ) {
    arrival = { stops: false, regions: new Set(), played: placements.get(movement.id)?.played ?? Promise.resolve() };
    arrival.done = arrive(token, movement, arrival).finally(() => arrivals.delete(movement.id));
    arrivals.set(movement.id, arrival);
  }
  arrival.regions.add(event.region);
  arrival.stops ||= stops;   // read after the drawing: every trigger of this entry has spoken by then
  // One after the other, in the order entered: an activity is played on the GM's own targets, of which there is one set.
  arrival.played = Promise.all([arrival.done, arrival.played]).then(([arrived]) => (arrived ? play() : null))
    .catch(err => log.error(`arrival of ${token.name}:`, err));
}

/** Resolves once the creature has arrived: false when it is gone, or when a GM moved it again. */
async function arrive(token, movement, arrival) {
  await game.raceWithWindowHidden(movement.animation.ended);
  if ( arrival.stops ) await movement.finished;
  if ( token.parent?.tokens.get(token.id) !== token ) return false;
  if ( takenAway(movement, token.movement) ) {
    log.info(`arrival: ${token.name} moved again by a GM (${token.movement.user.name}) before it arrived, nothing goes off`);
    return false;
  }
  if ( arrival.stops ) await place(token, movement.passed.waypoints.at(-1), arrival);
  return true;
}

/**
 * On the square where it entered, wherever it was moved since. The entry was recorded at the edge of the trigger, astride two squares: the
 * core snaps it, whatever the creature's size. At once (`animate: false`): the core draws moves one after the other, and a creature that
 * left again would be seen walking away before it is brought back.
 */
async function place(token, entry, arrival) {
  const { elevation, level } = entry;
  const { x, y } = token.getSnappedPosition(entry);
  const to = { x: Math.round(x), y: Math.round(y), elevation, level };
  const there = () => Object.entries(to).every(([k, v]) => token._source[k] === v);
  if ( there() ) return;
  const id = foundry.utils.randomID();
  placements.set(id, arrival);
  try { await token.move({ ...to, action: "displace" }, { id, animate: false }); }
  catch(err) { log.warn(`arrival: moving ${token.name} failed`, err.message); }
  finally { placements.delete(id); }
  // A move refused by a `preMoveToken` hook does not throw. That refusal is respected: the effect plays all the same, where the creature is.
  if ( !there() ) log.warn(`arrival: ${token.name} not put on its square, the move was refused or cut short`);
}
