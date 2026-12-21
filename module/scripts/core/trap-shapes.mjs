/**
 * Lot 3c (TRP-07, TRP-11): the shapes of a new trap's elements, pure. A trap is created on one grid space: its trigger is that
 * space, its effect area that space and `n` spaces around it (the world setting `trapArea`: the space alone, one around, two
 * around). Lot 4b reuses these for the trap window's one-click layouts.
 *
 * - square grid (and gridless, where the "space" is a grid-size square around the point): a square of (2n + 1) spaces, as one
 *   rectangle shape of the core (`common/data/data.mjs` RectangleShapeData: x, y is its top-left corner);
 * - hexagonal grid: every hex within `n` steps, as one grid shape of the core (GridShapeData: `offsets`, the union of grid spaces).
 *   The hexes are computed in cube coordinates; turning them into offsets is the grid's own job (`HexagonalGrid#cubeToOffset`,
 *   which knows the columns / even layout), done by the caller.
 */

/** The world setting's choices, and how many spaces around the trigger each one adds. */
export const TRAP_AREAS = Object.freeze({ cell: 0, one: 1, two: 2 });

/** The default choice (TRP-11: one space around, 3 × 3). */
export const DEFAULT_TRAP_AREA = "one";

/**
 * How many spaces around the trigger: a choice of `TRAP_AREAS`, or a number 0–2; anything else gives the default.
 * @param {string|number} area
 * @returns {0|1|2}
 */
export function areaReach(area) {
  if ( Object.hasOwn(TRAP_AREAS, area) ) return TRAP_AREAS[area];
  const n = Number(area);
  if ( (area !== null) && (area !== "") && Number.isInteger(n) && (n >= 0) && (n <= 2) ) return n;
  return TRAP_AREAS[DEFAULT_TRAP_AREA];
}

/**
 * A square of (2n + 1) × (2n + 1) spaces centred on a point (the centre of the trigger's space), as a core rectangle shape.
 * @param {{ x: number, y: number }} center
 * @param {number} n       Spaces around (0: the space alone).
 * @param {number} size    The grid size in pixels.
 * @returns {{ type: "rectangle", x: number, y: number, width: number, height: number }}
 */
export function squareArea(center, n, size) {
  const side = ((2 * n) + 1) * size;
  return { type: "rectangle", x: Math.round(center.x - (side / 2)), y: Math.round(center.y - (side / 2)), width: side, height: side };
}

/** The offsets {i, j} (row, column) of the spaces of a square area on a square grid, the centre first. */
export function squareOffsets(center, n) {
  const out = [{ i: center.i, j: center.j }];
  for ( let di = -n; di <= n; di++ ) {
    for ( let dj = -n; dj <= n; dj++ ) if ( di || dj ) out.push({ i: center.i + di, j: center.j + dj });
  }
  return out;
}

/**
 * The cube coordinates of every hex within `n` steps of a centre hex, the centre first: 1, 7 or 19 hexes for n = 0, 1, 2.
 * @param {{ q: number, r: number }} center
 * @param {number} n
 * @returns {{ q: number, r: number, s: number }[]}
 */
export function hexCubes(center, n) {
  const out = [{ q: center.q, r: center.r, s: -center.q - center.r }];
  for ( let dq = -n; dq <= n; dq++ ) {
    for ( let dr = Math.max(-n, -dq - n); dr <= Math.min(n, -dq + n); dr++ ) {
      if ( !dq && !dr ) continue;
      const q = center.q + dq;
      const r = center.r + dr;
      out.push({ q, r, s: -q - r });
    }
  }
  return out;
}

/**
 * A core grid shape covering these offsets (the first one is the shape's origin by default).
 * @param {{ i: number, j: number }[]} offsets
 * @returns {{ type: "grid", offsets: { i: number, j: number }[] }}
 */
export function gridArea(offsets) {
  return { type: "grid", offsets: offsets.map(({ i, j }) => ({ i, j })) };
}

/** The number of spaces an area covers on each kind of grid (for the hints and the tests). */
export function areaCount(n, hexagonal=false) {
  return hexagonal ? 1 + (3 * n * (n + 1)) : ((2 * n) + 1) ** 2;
}
