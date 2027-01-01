/**
 * Effect area layouts of the trap window's simple view (lot 4b, TRP-76 to TRP-82). Pure rules, plain data in and out.
 *
 * Grid offsets follow Foundry's convention: `i` is the row, `j` the column. A layout is described relative to its footprint
 * (footprintOf): the trigger's squares for a trap zone, a trap token or a hazard; the container's or door's squares for those,
 * with the opener next to them. « Around » grows from the whole footprint. Base direction: east for a zone layout (a line runs
 * to the right), south for an opener layout (the opener stands below the object). "Rotate" turns a layout a quarter turn
 * clockwise (rotation 0-3) about the footprint.
 *
 * Shapes written are the V14 core region shapes (`common/data/data.mjs`): rectangles in pixels on a square grid (as few
 * as possible, a line is one rectangle), one core `cone` for a cone, a `grid` shape (list of offsets) on a hex grid.
 * The cone is dnd5e's cone template (TRP-81): angle 53.13° (`CONFIG.MeasuredTemplate.defaults.angle`, passed in by the
 * caller), round end, length as radius, tip at the middle of the origin square's edge facing the cone. A square is hit
 * when its centre is inside (TRP-29).
 */

/** dnd5e's cone angle, used when the caller passes none (dnd5e 6.1.2 sets `CONFIG.MeasuredTemplate.defaults.angle`). */
export const CONE_ANGLE = 53.13;

/** Longest line, corridor or cone, in squares (TRP-80); beyond it the GM draws the area with "Edit the regions". */
export const MAX_LENGTH = 12;

/** Length bounds and defaults per layout (NOTES §4 bis). */
export const LAYOUT_LENGTHS = Object.freeze({
  line: Object.freeze({ min: 2, max: MAX_LENGTH, default: 5 }),
  corridor: Object.freeze({ min: 1, max: MAX_LENGTH, default: 2 }),
  cone: Object.freeze({ min: 2, max: MAX_LENGTH, default: 3 }),
  front: Object.freeze({ min: 1, max: MAX_LENGTH, default: 3 }),
  frontCone: Object.freeze({ min: 2, max: MAX_LENGTH, default: 3 })
});

/** Layouts of a trap zone, a trap token or a hazard (TRP-77), in display order. */
const ZONE_LAYOUTS = ["single", "area3", "area5", "cross", "ring", "pit", "line", "corridor", "cone", "custom"];
/** Layouts of a container (TRP-78); a door also has "sides". No "single": nobody stands on the object's square. */
const OPENER_LAYOUTS = ["opener", "openerAround", "front", "frontCone", "around3", "around5", "custom"];
/** Layouts with a direction, turned by "Rotate" (TRP-79). */
const ROTATING = new Set(["line", "corridor", "cone", "front", "frontCone", "sides"]);
/** TRP-192: one square beside a trap token, for its trigger alone; « Rotate » steps it around the token, not by quarter turns. */
const TILE = Object.freeze({ id: "tile", rotates: true, length: null, rule: "region" });
/** Layouts kept on a hex grid (decision 6 of the lot 4 study); a gridless scene keeps only "custom" and "opener". */
const HEX_LAYOUTS = new Set(["single", "area3", "area5", "opener", "around3", "around5", "custom"]);

/**
 * TRP-156: a trap token has the zone layouts for its trigger and for its effect area. « The square alone » is the token's own squares and
 * writes no region (rule `cells`); the effect can also be whoever sets it off (rule `opener`), first.
 */
function trapTokenLayouts(gridType, part) {
  const list = layoutsFor("token", gridType).map(l => ((l.id === "single") ? { ...l, rule: "cells" } : l));
  const noRegion = (id, rule) => ({ id, rotates: false, length: null, rule });
  if ( !list.some(l => l.id === "single") ) list.unshift(noRegion("single", "cells"));   // a gridless scene
  if ( part !== "trigger" ) return [noRegion("opener", "opener"), ...list];
  if ( gridKind(gridType) === "square" ) list.splice(1, 0, { ...TILE });
  return list;
}

/** The squares around a footprint, clockwise on screen, from the one on its right: a 1 × 1 token has 8, a 2 × 2 one 12. */
function squaresAround({ i, j, rows, cols }) {
  const run = (n, at) => Array.from({ length: n }, (_, k) => at(k));
  const all = [...run(cols + 2, k => ({ i: i - 1, j: j - 1 + k })), ...run(rows, k => ({ i: i + k, j: j + cols })),
    ...run(cols + 2, k => ({ i: i + rows, j: j + cols - k })), ...run(rows, k => ({ i: i + rows - 1 - k, j: j - 1 }))];
  const start = cols + 2 + midRow(rows);
  return [...all.slice(start), ...all.slice(0, start)];
}

/** The rotations of a layout: one per square around the footprint for « a single tile », else those of the carrier. */
export function rotationsFor(id, carrierRotations, anchor) {
  return (id === "tile") ? squaresAround(footprintOf(anchor ?? {})).map((_, k) => k) : carrierRotations;
}

/** Carriers whose area starts from the opener. */
const OPENER_CARRIERS = new Set(["container", "door"]);

/** Grid kinds, from `CONST.GRID_TYPES` (0 gridless, 1 square, 2-5 hexagonal). */
export function gridKind(gridType) {
  const t = Number(gridType);
  if ( t === 1 ) return "square";
  if ( t >= 2 ) return "hex";
  return "gridless";
}

/**
 * What a layout does when the trap goes off.
 * @returns {"region"|"opener"|"openerAround"|"custom"|"attack"}
 */
export function layoutRule(id) {
  if ( ["opener", "openerAround", "custom", "attack"].includes(id) ) return id;   // « attack »: core/trap-attack-area.mjs (TRP-157)
  return "region";
}

/**
 * The layouts offered for a carrier on a grid, in display order.
 * @param {"zone"|"token"|"trapToken"|"hazard"|"container"|"door"} carrier
 * @param {number} gridType  `scene.grid.type`
 * @param {"trigger"|"effect"} [part]  a trap token's (`trapToken`, TRP-156) only: the others have layouts for their effect area
 * @returns {{ id: string, rotates: boolean, length: {min: number, max: number, default: number}|null, rule: string }[]}
 */
export function layoutsFor(carrier, gridType, part="effect") {
  if ( carrier === "trapToken" ) return trapTokenLayouts(gridType, part);
  const opener = OPENER_CARRIERS.has(carrier);
  let ids = opener ? OPENER_LAYOUTS.slice() : ZONE_LAYOUTS.slice();
  if ( carrier === "door" ) ids.splice(ids.indexOf("around3"), 0, "sides");
  const kind = gridKind(gridType);
  if ( kind === "hex" ) ids = ids.filter(id => HEX_LAYOUTS.has(id));
  else if ( kind === "gridless" ) ids = ids.filter(id => (id === "custom") || (id === "opener"));
  return ids.map(id => ({ id, rotates: ROTATING.has(id), length: LAYOUT_LENGTHS[id] ?? null, rule: layoutRule(id) }));
}

/** A length brought inside the layout's bounds; its default when missing. Null for a layout without a length. */
export function clampLength(id, value) {
  const bounds = LAYOUT_LENGTHS[id];
  if ( !bounds ) return null;
  const n = Math.round(Number(value));
  if ( !Number.isFinite(n) ) return bounds.default;
  return Math.min(bounds.max, Math.max(bounds.min, n));
}

/** A quarter-turn count brought to 0-3. */
export function normalizeRotation(rotation) {
  const r = Math.round(Number(rotation)) || 0;
  return ((r % 4) + 4) % 4;
}

/** Turns a relative offset a quarter turn clockwise on screen, `turns` times (east → south → west → north). */
function turn([di, dj], turns) {
  let a = di, b = dj;
  for ( let k = 0; k < turns; k++ ) [a, b] = [b, -a];
  return [a + 0, b + 0];
}

/**
 * A layout's footprint: the square its layout grows from (`i`, `j`: its top-left) and its size in squares. A 2 × 2 trigger, a Large
 * trap token or a 2 × 1 chest has a footprint of that size, so « around » grows from all of it (review of lot 4b, point 2).
 * @param {{ i?: number, j?: number, rows?: number, cols?: number }} [anchor]
 */
export function footprintOf(anchor={}) {
  const size = v => Math.max(1, Math.round(Number(v) || 1));
  // The square a corner stands in (floor, not round: a Tiny token at 2.5 squares sits in column 2); a hair of slack for float noise.
  const at = v => Math.floor((Number(v) || 0) + 1e-6);
  return { i: at(anchor.i), j: at(anchor.j), rows: size(anchor.rows), cols: size(anchor.cols) };
}

/**
 * Turns a square of a layout's own frame a quarter turn clockwise, `turns` times, about the footprint. The frame is the footprint
 * facing east (`h` rows × `w` columns, top-left at 0,0); after a turn the footprint is `w` × `h`, still with its top-left at 0,0.
 */
function turnIn([a, b], h, w, turns) {
  for ( let k = 0; k < turns; k++ ) [a, b, h, w] = [b, h - 1 - a, w, h];
  return [a + 0, b + 0];
}

/** The same turn for a point (`[y, x]` in squares, not a square): the cone's tip. */
function turnPointIn([y, x], h, w, turns) {
  for ( let k = 0; k < turns; k++ ) [y, x, h, w] = [x, h - y, w, h];
  return [y + 0, x + 0];
}

/** Squares of a block, `rows` × `cols` from `[i, j]`. */
function rect(i, j, rows, cols) {
  const out = [];
  for ( let a = 0; a < rows; a++ ) for ( let b = 0; b < cols; b++ ) out.push([i + a, j + b]);
  return out;
}

/** The footprint (`h` × `w` at 0,0) grown by `r` squares on every side, the footprint included or not. */
function grown(h, w, r, withInside=true) {
  return rect(-r, -r, h + (2 * r), w + (2 * r)).filter(([a, b]) => withInside || (a < 0) || (b < 0) || (a >= h) || (b >= w));
}

/**
 * Squares hit by a cone of `n` squares pointing east, the tip on the middle of the origin's east edge (TRP-81): distance `d` along the
 * axis, offset `y` across. A square is hit when its centre is inside the cone.
 * @param {number} n
 * @param {number} [angle]
 * @param {number} [h=1]  the origin's height in squares: with an even height the tip sits on a grid line
 * @returns {[number, number][]}  `[y, d]` pairs, i.e. `[di, dj]` relative to the origin's top row and east edge (d ≥ 1)
 */
export function coneCells(n, angle=CONE_ANGLE, h=1) {
  const tan = Math.tan(((Number(angle) || CONE_ANGLE) / 2) * Math.PI / 180);
  const out = [];
  for ( let d = 1; d <= n; d++ ) {
    const x = d - 0.5;
    for ( let y = -n; y <= n + h; y++ ) {
      const dy = (y + 0.5) - (h / 2);
      if ( (Math.abs(dy) <= (x * tan) + 1e-9) && (Math.hypot(x, dy) <= n + 1e-9) ) out.push([y, d]);
    }
  }
  return out;
}

/** The row a line or the opener starts from, in the east-facing frame: the footprint's middle one (its upper middle when even). */
const midRow = h => Math.floor((h - 1) / 2);

/** Squares of a zone layout in its east-facing frame: the footprint (`h` × `w`) is the trigger. */
function zoneBase(id, n, angle, h, w) {
  const m = midRow(h);
  switch ( id ) {
    case "single": return rect(0, 0, h, w);
    case "area3": return grown(h, w, 1);
    case "area5": return grown(h, w, 2);
    case "cross": return [...rect(0, 0, h, w), ...rect(-1, 0, 1, w), ...rect(h, 0, 1, w), ...rect(0, -1, h, 1), ...rect(0, w, h, 1)];
    case "ring": return grown(h, w, 1, false);
    case "pit": return rect(0, 0, Math.max(h, 2), Math.max(w, 2));
    // From the trigger's edge square, that square counted: a line keeps its length whatever the trigger's size.
    case "line": return Array.from({ length: n }, (_, k) => [m, w - 1 + k]);
    case "corridor": return Array.from({ length: w + (2 * n) }, (_, k) => [m, k - n]);
    case "cone": return coneCells(n, angle, h).map(([y, d]) => [y, w - 1 + d]);
    default: return null;
  }
}

/** Squares of an opener layout in its east-facing frame: the footprint is the object, the opener stands next to its east side. */
function openerBase(id, n, angle, h, w) {
  const m = midRow(h);
  const inside = ([a, b]) => (a >= 0) && (b >= 0) && (a < h) && (b < w);
  switch ( id ) {
    case "opener": return [[m, w]];
    case "openerAround": return rect(m - 1, w - 1, 3, 3).filter(c => !inside(c));
    case "front": return Array.from({ length: n }, (_, k) => [m, w + k]);
    case "frontCone": return coneCells(n, angle, h).map(([y, d]) => [y, w - 1 + d]);
    case "sides": return [[m, w], [m, -1]];
    case "around3": return grown(h, w, 1, false);
    case "around5": return grown(h, w, 2, false);
    default: return null;
  }
}

/** Whether a carrier's area starts from the opener. */
export const isOpenerCarrier = carrier => OPENER_CARRIERS.has(carrier);

/** Quarter turns from the east-facing frame: an opener layout faces south (the opener below the object) before « Rotate ». */
function turnsOf(id, opener, rotation) {
  return (opener ? 1 : 0) + (ROTATING.has(id) ? normalizeRotation(rotation) : 0);
}

/**
 * The squares of a layout (thumbnails and shapes both use them).
 * @param {string} id
 * @param {{ carrier?: string, rotation?: number, length?: number, angle?: number }} [options]
 * @param {{ i: number, j: number, rows?: number, cols?: number }} [anchor]  the footprint of the trigger, or of the container or the
 *   door (footprintOf); 1 × 1 when no size is given
 * @returns {{ hit: {i: number, j: number}[], trigger: object[]|null, object: object[]|null, opener: object|null }|null}
 *   null for "custom" (the advanced view draws it); `trigger` / `object`: the footprint's squares
 */
export function layoutCells(id, { carrier="zone", rotation=0, length, angle }={}, anchor={ i: 0, j: 0 }) {
  const opener = OPENER_CARRIERS.has(carrier);
  const f = footprintOf(anchor);
  if ( id === "tile" ) {
    const around = squaresAround(f), k = Math.round(Number(rotation)) || 0;
    const own = rect(f.i, f.j, f.rows, f.cols).map(([i, j]) => ({ i, j }));
    return { hit: [around[((k % around.length) + around.length) % around.length]], trigger: own, object: null, opener: null };
  }
  const turns = turnsOf(id, opener, rotation);
  // The footprint as the east-facing frame sees it: a quarter turn swaps its rows and columns.
  const [h, w] = (turns % 2) ? [f.cols, f.rows] : [f.rows, f.cols];
  const n = clampLength(id, length) ?? 0;
  const base = opener ? openerBase(id, n, angle, h, w) : zoneBase(id, n, angle, h, w);
  if ( !base ) return null;
  const at = c => { const [a, b] = turnIn(c, h, w, turns); return { i: f.i + a, j: f.j + b }; };
  const own = rect(0, 0, h, w).map(at);
  return {
    hit: base.map(at),
    trigger: opener ? null : own,
    object: opener ? own : null,
    opener: opener ? at([midRow(h), w]) : null
  };
}

/**
 * Squares covered by as few axis-aligned rectangles as a greedy sweep finds: runs along each row, a run grown downwards
 * while the next row holds the same run. A line is one rectangle, a ring four, a cross three.
 * @returns {{ i: number, j: number, rows: number, cols: number }[]}
 */
export function cellsToRects(cells) {
  const left = new Set(cells.map(c => `${c.i},${c.j}`));
  const has = (i, j) => left.has(`${i},${j}`);
  const sorted = [...left].map(k => k.split(",").map(Number)).sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  const rects = [];
  for ( const [i, j] of sorted ) {
    if ( !has(i, j) ) continue;
    let cols = 1;
    while ( has(i, j + cols) ) cols++;
    let rows = 1;
    const rowFull = r => Array.from({ length: cols }, (_, k) => has(r, j + k)).every(Boolean);
    while ( rowFull(i + rows) ) rows++;
    for ( let r = 0; r < rows; r++ ) for ( let k = 0; k < cols; k++ ) left.delete(`${i + r},${j + k}`);
    rects.push({ i, j, rows, cols });
  }
  return rects;
}

/** A core rectangle shape over a block of squares, in pixels. */
function rectangleShape({ i, j, rows, cols }, size) {
  return {
    type: "rectangle", hole: false, x: j * size, y: i * size, width: cols * size, height: rows * size,
    anchorX: 0, anchorY: 0, rotation: 0, gridBased: false
  };
}

/** The core cone shape of a cone layout: tip on the middle of the footprint's edge facing the cone (TRP-81). */
function coneShape(f, turns, n, size, angle) {
  const [h, w] = (turns % 2) ? [f.cols, f.rows] : [f.rows, f.cols];
  const [y, x] = turnPointIn([h / 2, w], h, w, turns);
  const round = v => Math.round(v * 1000) / 1000;
  return {
    type: "cone", hole: false, x: round((f.j + x) * size), y: round((f.i + y) * size),
    radius: n * size, angle: Number(angle) || CONE_ANGLE, rotation: (turns % 4) * 90, curvature: "round", gridBased: false
  };
}

/**
 * The core region shapes of a layout.
 * @param {string} id
 * @param {{ carrier?: string, rotation?: number, length?: number }} [options]
 * @param {object} grid
 * @param {{ i: number, j: number, rows?: number, cols?: number }} grid.anchor  the footprint (footprintOf)
 * @param {number} grid.size                       `scene.grid.size`, in pixels
 * @param {number} [grid.gridType=1]               `scene.grid.type`
 * @param {number} [grid.angle]                    the cone angle (`CONFIG.MeasuredTemplate.defaults.angle`)
 * @param {{ offsetToCube: Function, cubeToOffset: Function }} [grid.hex]  the scene grid's converters, on a hex grid
 * @returns {object[]|null}  shapes to write; [] for "opener" / "openerAround" (no region); null for "custom" or a
 *   layout this grid does not offer
 */
export function layoutShapes(id, { carrier="zone", rotation=0, length }={}, { anchor, size, gridType=1, angle, hex }={}) {
  if ( !["effect", "trigger"].some(part => layoutsFor(carrier, gridType, part).some(l => l.id === id)) ) return null;
  const rule = layoutRule(id);
  if ( rule === "custom" ) return null;
  if ( rule !== "region" ) return [];
  if ( gridKind(gridType) === "hex" ) return hexShapes(id, carrier, anchor, hex);
  if ( (id === "cone") || (id === "frontCone") ) {
    return [coneShape(footprintOf(anchor), turnsOf(id, OPENER_CARRIERS.has(carrier), rotation), clampLength(id, length), size, angle)];
  }
  const cells = layoutCells(id, { carrier, rotation, length, angle }, anchor);
  return cellsToRects(cells.hit).map(r => rectangleShape(r, size));
}

/** Cube coordinates within `r` steps of the origin cube, its centre included or not. */
export function hexRing(r, withCentre=true) {
  const out = [];
  for ( let q = -r; q <= r; q++ ) {
    for ( let s = Math.max(-r, -q - r); s <= Math.min(r, -q + r); s++ ) {
      const c = { q, r: -q - s, s };
      if ( withCentre || q || s ) out.push(c);
    }
  }
  return out;
}

/** A hex layout as one core grid shape: the offsets of every hex hit, through the scene grid's converters. */
function hexShapes(id, carrier, anchor, hex) {
  if ( !hex?.offsetToCube || !hex?.cubeToOffset ) return null;
  const radius = { single: 0, area3: 1, area5: 2, around3: 1, around5: 2 }[id];
  const centre = hex.offsetToCube(anchor);
  const cubes = hexRing(radius, !OPENER_CARRIERS.has(carrier));
  const offsets = cubes.map(c => {
    const o = hex.cubeToOffset({ q: centre.q + c.q, r: centre.r + c.r, s: centre.s + c.s });
    return { i: o.i, j: o.j };
  });
  return [{ type: "grid", hole: false, offsets, origin: null }];
}

/**
 * « The opener and their neighbours » (TRP-82): who is hit when the trap goes off. The opener, and every creature standing on one of
 * the squares around the opener's squares — its box overlaps the opener's box grown by one square on each side. A Large opener has
 * twelve squares around it; a Large creature next to the opener is hit even though its centre is on a grid corner.
 * @param {{ id: string, x: number, y: number, width: number, height: number }} opener  box in pixels
 * @param {{ id: string, x: number, y: number, width: number, height: number }[]} others  boxes of the other creatures (same level)
 * @param {number} size  grid size in pixels
 * @returns {string[]} ids hit, the opener first
 */
export function aroundOpener(opener, others, size) {
  const eps = 0.5;
  const grown = { x: opener.x - size, y: opener.y - size, width: opener.width + (2 * size), height: opener.height + (2 * size) };
  const overlaps = b => (b.x < grown.x + grown.width - eps) && (grown.x < b.x + b.width - eps)
    && (b.y < grown.y + grown.height - eps) && (grown.y < b.y + b.height - eps);
  return [opener.id, ...others.filter(b => (b.id !== opener.id) && overlaps(b)).map(b => b.id)];
}

/* -------------------------------------------- */
/*  The window's thumbnails and a door's sides  */
/* -------------------------------------------- */

/**
 * A layout drawn as a small grid for its thumbnail (at least 3 × 3, centred): each square's class — `on` hit, `trig` the trigger,
 * `obj` the container or door, `opener` the opener, combined (`on trig`: the trigger is hit too), "" nothing.
 * @param {object} [anchor]  the footprint's size; « a single tile » keeps the token in the middle whatever side it is on
 * @returns {{ cols: number, cells: string[] }|null}  null for "custom"
 */
export function layoutThumb(id, options={}, anchor) {
  const c = layoutCells(id, options, anchor);
  if ( !c ) return null;
  const marks = new Map();
  const add = (cell, cls) => { if ( cell ) marks.set(`${cell.i},${cell.j}`, [...(marks.get(`${cell.i},${cell.j}`) ?? []), cls]); };
  for ( const cell of c.hit ) add(cell, "on");
  for ( const cell of c.trigger ?? [] ) add(cell, "trig");
  for ( const cell of c.object ?? [] ) add(cell, "obj");
  add(c.opener, "opener");
  const all = (id === "tile") ? squaresAround(footprintOf(anchor ?? {})).map(a => [a.i, a.j]) : [...marks.keys()].map(k => k.split(",").map(Number));
  let [i0, i1, j0, j1] = [Math.min(...all.map(a => a[0])), Math.max(...all.map(a => a[0])), Math.min(...all.map(a => a[1])), Math.max(...all.map(a => a[1]))];
  while ( (i1 - i0) < 2 ) { if ( (i1 - i0) % 2 ) i1++; else i0--; }
  while ( (j1 - j0) < 2 ) { if ( (j1 - j0) % 2 ) j1++; else j0--; }
  const cells = [];
  for ( let i = i0; i <= i1; i++ ) for ( let j = j0; j <= j1; j++ ) cells.push((marks.get(`${i},${j}`) ?? []).join(" "));
  return { cols: j1 - j0 + 1, cells };
}

/**
 * The rotations that make sense for a door (TRP-79): across the wall only — a horizontal door faces south or north (0, 2), a vertical
 * one east or west (1, 3 — west first, as « Rotate » turns clockwise from south).
 * @param {number[]} c  the wall's `[x0, y0, x1, y1]`
 */
export function doorRotations(c) {
  const [x0, y0, x1, y1] = c;
  return (Math.abs(x1 - x0) >= Math.abs(y1 - y0)) ? [0, 2] : [1, 3];
}

/**
 * A point inside the square a door's layout starts from, the « object » square: on the side of the wall away from the opener, a
 * quarter of a square from the wall's middle (rotation 0 = the opener stands south of the door).
 * @param {number[]} c       the wall's `[x0, y0, x1, y1]`
 * @param {number} rotation  quarter turns
 * @param {number} size      grid size in pixels
 */
export function doorAnchorPoint(c, rotation, size) {
  const [x0, y0, x1, y1] = c;
  const [di, dj] = turn([1, 0], normalizeRotation(rotation));
  return { x: ((x0 + x1) / 2) - (dj * size / 4), y: ((y0 + y1) / 2) - (di * size / 4) };
}

/**
 * Whether a region's shapes are what a layout writes (the layout it was made with still holds: its thumbnail shows as chosen).
 * Compares the written keys only, to the pixel.
 */
export function sameShapes(a=[], b=[]) {
  if ( a.length !== b.length ) return false;
  const keys = ["type", "x", "y", "width", "height", "radius", "angle", "rotation", "hole"];
  const norm = s => keys.map(k => (typeof s[k] === "number") ? Math.round(s[k]) : (s[k] ?? null)).join("|")
    + (s.offsets ? JSON.stringify(s.offsets.map(o => [o.i, o.j])) : "");
  return a.every((s, k) => norm(s) === norm(b[k]));
}

/**
 * Whether a region is shared, so the window must not reshape it (review of lot 4b, point 3): more than one trap uses it, or a behavior of
 * this module other than the trap's own sits on it or names it (a container, a mechanism, another trap). Core and third-party behaviors
 * do not count: a hazard with a « Modify Movement Cost » behavior is still the hazard's alone.
 * @param {{ traps?: number, behaviors?: object[], users?: object[] }} uses  traps using it; behaviors on it; behaviors naming it
 * @param {object|null} own       the trap's own behavior
 * @param {string} moduleId
 */
export function regionShared({ traps=0, behaviors=[], users=[] }={}, own=null, moduleId="darsh-loot") {
  const ours = b => !!b && (b !== own) && String(b.type ?? "").startsWith(`${moduleId}.`);
  return (traps > 1) || behaviors.some(ours) || users.some(ours);
}
