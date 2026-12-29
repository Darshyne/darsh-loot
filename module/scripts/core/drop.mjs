/**
 * Putting an object on the ground (SPEC §3.8) — pure rules, tested by tests/drop.test.mjs: where the pile falls, which sound,
 * which trajectory for the "Diablo-style" throw effect.
 */

/** Size of a pile, as a fraction of a square (user decision 2026-09-30: half a square). */
export const PILE_FRACTION = 0.5;

/**
 * Where the pile of a square is placed: in its **top-left quarter** (user decision 2026-09-30: that way it is seen
 * even when a creature is on the square). Pile centre = square corner + a quarter square.
 * @param {{x: number, y: number}} cellTopLeft  Top-left corner of the square.
 * @param {number} size                        Size of a square in pixels.
 */
export function pileSpot(cellTopLeft, size) {
  const offset = (size * PILE_FRACTION) / 2;
  return { x: cellTopLeft.x + offset, y: cellTopLeft.y + offset };
}

/**
 * 2026-10-28 (user request, "let it breathe"): the display scale of a placed object (chest, pile, trap) so that its
 * image fits within `max` (fraction, 0.8 by default) of the squares it occupies — an object already smaller (the half-square pile) does not
 * grow. `width` / `height`: its size in pixels, `size`: the square.
 */
export function objectScale(width, height, size, max) {
  if ( !(width > 0) || !(height > 0) || !(size > 0) || !(max > 0) ) return 1;
  const cells = v => Math.max(1, Math.ceil((v / size) - 1e-6)) * size;
  return Math.min(1, (max * cells(width)) / width, (max * cells(height)) / height);
}

/** Flight duration, in milliseconds. */
export const FLIGHT_MS = 520;

/** Equipment types that sound like metal (CONFIG.DND5E.armorTypes, shield included). */
const METAL_EQUIPMENT = new Set(["light", "medium", "heavy", "shield"]);

/**
 * The landing sound of an object: "metal" (weapons, armour), "glass" (potions), "coins" (coins, gems, art
 * objects), "soft" otherwise.
 * @param {{ type: string, subtype?: string }} item  dnd5e type and `system.type.value`.
 */
export function soundKind({ type, subtype }) {
  if ( type === "coins" ) return "coins";
  if ( type === "weapon" ) return "metal";
  if ( (type === "equipment") && METAL_EQUIPMENT.has(subtype) ) return "metal";
  if ( (type === "consumable") && (subtype === "potion") ) return "glass";
  if ( (type === "loot") && ((subtype === "gem") || (subtype === "art")) ) return "coins";
  return "soft";
}

/** Brings a point back to a maximum distance from a centre (an object is not thrown to the other end of the room). */
export function clampDrop(center, point, maxDist) {
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const dist = Math.hypot(dx, dy);
  if ( dist <= maxDist ) return { x: point.x, y: point.y };
  const k = maxDist / dist;
  return { x: center.x + (dx * k), y: center.y + (dy * k) };
}

/**
 * Pushes the centre of a pile out of a rectangle (the token of whoever drops it): a pile under one's own token could not be
 * clicked. `margin`: half size of the pile. Exits by the closest side; at the exact centre, to the right.
 * @param {{ x: number, y: number, w: number, h: number }} rect
 */
export function outsideRect(rect, point, margin) {
  const left = rect.x - margin;
  const right = rect.x + rect.w + margin;
  const top = rect.y - margin;
  const bottom = rect.y + rect.h + margin;
  if ( (point.x <= left) || (point.x >= right) || (point.y <= top) || (point.y >= bottom) ) return { ...point };
  const exits = [
    { d: point.x - left, p: { x: left, y: point.y } },
    { d: right - point.x, p: { x: right, y: point.y } },
    { d: point.y - top, p: { x: point.x, y: top } },
    { d: bottom - point.y, p: { x: point.x, y: bottom } }
  ];
  // On a tie (exact centre), right wins: order of preference right, bottom, left, top.
  const order = [1, 3, 0, 2];
  const best = order.reduce((a, i) => (exits[i].d < exits[a].d ? i : a), order[0]);
  return exits[best].p;
}

/**
 * The position of the object in flight at instant t (0 → 1): parabolic arc, one turn on itself, small squash on
 * landing.
 * @returns {{ x: number, y: number, rotation: number, scaleX: number, scaleY: number }}
 */
export function flight(from, to, t) {
  const u = Math.min(Math.max(t, 0), 1);
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const height = Math.max(40, dist * 0.6);
  const x = from.x + ((to.x - from.x) * u);
  const y = from.y + ((to.y - from.y) * u) - (4 * height * u * (1 - u));
  // A full turn, finished during the flight (85%): the object lands upright, without an angle jump.
  const rotation = Math.min(u / 0.85, 1) * Math.PI * 2;
  // The last 15 per cent: squashed on impact, then back to its shape.
  const land = u > 0.85 ? (u - 0.85) / 0.15 : 0;
  const squash = land > 0 ? Math.sin(land * Math.PI) * 0.25 : 0;
  return { x, y, rotation, scaleX: 1 + squash, scaleY: 1 - squash };
}

/**
 * 2026-11-25 (V14 levels): what a pile left by an older version needs on an upper floor. The region follows its tile's levels (a GM
 * who moved only the tile to the right floor left the region on the old one, so no player there could reach it), and a tile that
 * stands below the floor of its only level is raised onto it (a GM drop used to create it at 0, under that floor).
 * @param {{ tileLevels: string[], regionLevels: string[], elevation: number, base: number|null }} pile
 * @returns {{ levels?: string[], elevation?: number }}  Only what must change.
 */
export function pileLevelFix({ tileLevels=[], regionLevels=[], elevation=0, base=null }) {
  const fix = {};
  const sorted = a => [...a].sort().join("|");
  if ( tileLevels.length && (sorted(tileLevels) !== sorted(regionLevels)) ) fix.levels = [...tileLevels];
  if ( (tileLevels.length === 1) && Number.isFinite(base) && (elevation < base) ) fix.elevation = base;
  return fix;
}

/**
 * OBJ-48 (owner, 2026-12-21): which pile of a square a drop joins. A disabled (out of play, `masked`) pile only takes the GM's own
 * drop (a world or compendium item: today's behaviour); any other drop — a character's, a thrown weapon, a creature's — ignores it
 * and joins the visible pile, or makes its own, as if the disabled one were not there. A visible pile always comes first.
 * @param {{ id: string, masked: boolean }[]} piles  The piles under the point, in scene order.
 * @param {{ gmOwnDrop?: boolean }} [options]
 * @returns {string|null}  The id of the pile to join, null for a new one.
 */
export function choosePile(piles, { gmOwnDrop=false }={}) {
  const shown = piles.find(p => !p.masked);
  if ( shown ) return shown.id;
  return gmOwnDrop ? (piles[0]?.id ?? null) : null;
}

/** OBJ-48: does a disabled (out of play) container take a deposit? Only from the GM; for anyone else it is not there. */
export const takesDeposit = ({ masked=false, byGM=false }={}) => !masked || byGM;
