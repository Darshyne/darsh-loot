/**
 * Thrown weapons (SPEC §3.10, user request 2026-09-30) — pure rules, tested by tests/throw.test.mjs.
 * A thrown weapon leaves the hand: if it hits, one time in two it stays stuck in the target (in its
 * inventory, recoverable on its death), otherwise it falls at its feet; if it misses, it flies past the target and
 * falls a few squares away, stopped by walls.
 */

/** On a hit: does the weapon stay stuck? (d2: 1 = stuck, 50%). */
export function lodges(d2) {
  return d2 === 1;
}

/**
 * Where a missed weapon falls: beyond the target, along the throw axis, `beyond` squares, offset `lateral` squares
 * to the side (negative: to the left).
 * @param {{x: number, y: number}} from    Centre of the thrower.
 * @param {{x: number, y: number}} target  Centre of the target.
 * @param {number} beyond   Squares beyond the target (1 to 3).
 * @param {number} lateral  Squares to the side (-1, 0 or 1).
 * @param {number} size     Size of a square in pixels.
 */
export function missLanding(from, target, beyond, lateral, size) {
  let dx = target.x - from.x;
  let dy = target.y - from.y;
  const len = Math.hypot(dx, dy);
  if ( len < 1e-6 ) { dx = 1; dy = 0; }
  else { dx /= len; dy /= len; }
  return {
    x: target.x + (dx * beyond * size) + (-dy * lateral * size),
    y: target.y + (dy * beyond * size) + (dx * lateral * size)
  };
}

/** A point brought back half a square behind an obstacle, towards `origin` (the weapon stops in front of the wall). */
export function stopBefore(origin, obstacle, size) {
  const dx = obstacle.x - origin.x;
  const dy = obstacle.y - origin.y;
  const len = Math.hypot(dx, dy);
  if ( len <= (size / 2) ) return { x: origin.x, y: origin.y };
  const k = (len - (size / 2)) / len;
  return { x: origin.x + (dx * k), y: origin.y + (dy * k) };
}
