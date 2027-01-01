/**
 * Lot 3c review: a new trap put on a container or a door (`createTrap({ carrier })`), pure. The new trap is born as any new trap is:
 * armed, hidden (trigger and origin to discover), locked, with a clean state — not the leftovers of an earlier trap on that object
 * (disarmed, found, gone off). An object carries one trap at most (TRP-110): it has room for one, a second would overwrite the first.
 */

import { pointSegmentDistance } from "./hidden.mjs";
import { normalizeFx } from "./trap-fx.mjs";

/**
 * Does the object already carry a trap, whatever its state — armed, gone off, disarmed, out of play (TRP-110)? The same reading as
 * `trapHandle` (adapter/trapped.mjs), so an object that shows a trap's entries is never offered a new one.
 * @param {object|null|undefined} trap   `system.trap` of a container, `flags.darsh-loot.trap` of a door.
 */
export const carriesTrap = trap => trap?.enabled === true;

/**
 * Why this object takes no new trap: it carries one already (TRP-110), or it is a ground pile (OBJ-07, OBJ-50: a pile has neither
 * lock nor trap; one trapped in an older world keeps its trap, OBJ-08). Null: it takes one.
 * @param {{ trap?: object|null, pile?: boolean }} object
 * @returns {"trapped"|"pile"|null}
 */
export const newTrapRefusal = ({ trap=null, pile=false }={}) => (carriesTrap(trap) ? "trapped" : (pile ? "pile" : null));

/** How near a door, in squares, a dropped trap is meant for it: less than half, so that the middle of the next square is not the door. */
export const DOOR_REACH = 0.35;

/**
 * TRP-150: the door a trap was dropped on — the nearest one within reach — or null.
 * @param {{x: number, y: number}} point
 * @param {{ ends: {x: number, y: number}[] }[]} doors  each with its two ends
 * @param {number} reach   in pixels
 */
export function doorAt(point, doors, reach) {
  const near = doors.map(door => ({ door, gap: pointSegmentDistance(point, ...door.ends) })).filter(d => d.gap <= reach);
  return near.sort((a, b) => a.gap - b.gap)[0]?.door ?? null;
}

/**
 * What the kind of trap says of its checks (its actor's prototype token: a simple trap, an NPC marked as a trap), and nothing else of it: a
 * premium trap says them in its text, read afterwards.
 * @param {object|null|undefined} kind  `prototypeToken.flags.darsh-loot.trap`
 */
function kindChecks(kind) {
  const out = {}, hidden = {};
  for ( const key of ["disarmDc", "disarmCheck", "failure"] ) if ( kind?.[key] !== undefined ) out[key] = kind[key];
  for ( const key of ["skill", "dc"] ) if ( kind?.hidden?.[key] !== undefined ) hidden[key] = kind.hidden[key];
  return { out, hidden };
}

/**
 * TRP-212: the image and the sound of the zone it strikes come with the trap, played once (an object has no « on the trap », and nothing that
 * goes on). Always written: those of an earlier trap on this object are not this one's.
 */
function kindEffects(kind) {
  const once = raw => { const { mode, src } = normalizeFx(raw); return { mode, src }; };
  return { animation: once(kind?.animation), sound: { ...once(kind?.sound), volume: normalizeFx(kind?.sound).volume ?? null } };
}

/**
 * The trap fields a new trap on a container or door writes, nested (the caller flattens them under its prefix). No effect area: it
 * hits only whoever opens it (TRP-07). Its origin is the object itself.
 * @param {string|null} actor   The trap actor's UUID.
 * @param {object|null} [kind]  its prototype token's trap settings: the DCs of that kind of trap, and its effects.
 *   Without an actor (« Trap this chest »), the object keeps the effects it had
 */
export function carrierTrapFields(actor, kind=null) {
  const { out, hidden } = kindChecks(kind);
  return {
    enabled: true, actor: actor ?? null, effectRegion: null, ...out, ...(actor ? kindEffects(kind) : {}),
    armed: true, disarmed: false, triggeredAt: null, linked: true,
    hidden: { ...hidden, enabled: true, found: false },
    source: { uuid: null, likeTrigger: true, hidden: { enabled: true, found: false } }
  };
}

/** The marks of an earlier trap, cleared with it (flag keys of this module): failed searches, « out of play, no trap chosen » (TRP-111). */
export const CARRIER_TRAP_MARKS = Object.freeze(["trapTried", "sourceTried", "noTrapOut"]);
