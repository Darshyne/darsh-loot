/**
 * TRP-201, TRP-202: the zones a trap actor carries, beside its other settings (`prototypeToken.flags.darsh-loot.trap.zones`). Pure.
 *
 * `{ version: 1, pieces: [{ role, layout: { id, rotation, length } } | { role, shapes, elevation? }] }`. A piece is a template of the trap
 * window, or the shapes of a zone drawn by hand, in squares from the token's top-left corner: never a region, a scene or a pixel, so
 * the same actor fits any scene. `role`: "trigger", "effect", or "both" for one zone that is the two. `elevation`: above the token's own.
 * No piece for a part: the token's squares, or whoever sets it off (TRP-144).
 */
import { layoutsFor, layoutShapes, clampLength, cellsToRects, gridKind, rotationsFor } from "./trap-layouts.mjs";

export const ZONES_VERSION = 1;

/** The parts of the trap each role is. */
const PARTS = Object.freeze({ trigger: ["trigger"], effect: ["effect"], both: ["trigger", "effect"] });

/** The numbers of each core shape that can be carried: places (from the token's corner), sizes, and what has no unit. */
const SHAPES = Object.freeze({
  rectangle: { at: true, sizes: ["width", "height"], plain: ["anchorX", "anchorY", "rotation"] },
  circle: { at: true, sizes: ["radius"], plain: [] },
  ellipse: { at: true, sizes: ["radiusX", "radiusY"], plain: ["rotation"] },
  cone: { at: true, sizes: ["radius"], plain: ["angle", "rotation"], words: { curvature: ["flat", "round", "semicircle"] } },
  ring: { at: true, sizes: ["radius", "innerWidth", "outerWidth"], plain: [] },
  line: { at: true, sizes: ["length", "width"], plain: ["rotation"] },
  polygon: { at: false, sizes: [], plain: [] }
});

const round = (v, digits) => Number(Number(v).toFixed(digits)) + 0;
const finite = v => (typeof v === "number") && Number.isFinite(v);

/** One shape with its places moved and its lengths scaled, or null when it is not one that can be carried. */
function convert(shape, place, length) {
  const known = (shape && Object.hasOwn(SHAPES, shape.type) && !shape.hole) ? SHAPES[shape.type] : null;
  if ( !known ) return null;
  const out = { type: shape.type };
  if ( known.at ) [out.x, out.y] = [place(shape.x, 0), place(shape.y, 1)];
  else {
    const points = Array.isArray(shape.points) ? shape.points : [];
    if ( (points.length < 6) || (points.length % 2) || !points.every(finite) ) return null;
    out.points = points.map((v, k) => place(v, k % 2));
  }
  for ( const key of known.sizes ) out[key] = length(shape[key]);
  for ( const key of known.plain ) out[key] = shape[key] ?? 0;
  for ( const [key, allowed] of Object.entries(known.words ?? {}) ) if ( allowed.includes(shape[key]) ) out[key] = shape[key];
  if ( shape.gridBased === true ) out.gridBased = true;
  const numbers = known.at ? ["x", "y", ...known.sizes, ...known.plain] : [];
  return numbers.every(key => finite(out[key])) ? out : null;
}

/** A template as the actor may carry it for these parts, or null. */
function readLayout(layout, parts) {
  const fits = part => layoutsFor("trapToken", 1, part).some(l => (l.id === layout?.id) && (l.rule === "region"));
  if ( !parts.every(fits) || !Number.isInteger(layout.rotation) || (layout.rotation < 0) ) return null;
  return { id: layout.id, rotation: layout.rotation, length: clampLength(layout.id, layout.length) };
}

function readPiece(piece) {
  const parts = Object.hasOwn(PARTS, piece?.role ?? "") ? PARTS[piece.role] : null;
  if ( !parts ) return null;
  if ( piece.layout ) {
    const layout = readLayout(piece.layout, parts);
    return layout && { role: piece.role, layout };
  }
  const shapes = Array.isArray(piece.shapes) ? piece.shapes.map(s => convert(s, v => v, v => v)) : [];
  if ( !shapes.length || shapes.includes(null) ) return null;
  const { bottom, top } = piece.elevation ?? {};
  return { role: piece.role, shapes, ...((finite(bottom) || finite(top)) ? { elevation: { bottom: finite(bottom) ? bottom : null, top: finite(top) ? top : null } } : {}) };
}

/**
 * The zones an actor carries, as they can be used: what is not understood is left out, one piece at most for each part.
 * @param {object|null|undefined} raw  the prototype token's trap settings
 * @returns {{ pieces: object[], unknown: boolean }}  `unknown`: written by a later version, nothing is read
 */
export function carriedZones(raw) {
  const zones = raw?.zones;
  if ( !zones || (typeof zones !== "object") ) return { pieces: [], unknown: false };
  if ( zones.version !== ZONES_VERSION ) return { pieces: [], unknown: true };
  const pieces = [], taken = new Set();
  for ( const piece of (Array.isArray(zones.pieces) ? zones.pieces : []).map(readPiece) ) {
    if ( !piece || PARTS[piece.role].some(p => taken.has(p)) ) continue;
    for ( const part of PARTS[piece.role] ) taken.add(part);
    pieces.push(piece);
  }
  return { pieces, unknown: false };
}

/** Does this actor carry zones this version cannot read, all or some: written by a later one, they are kept as they are. */
export function zonesUnread(raw) {
  const { pieces, unknown } = carriedZones(raw);
  return unknown || (pieces.length < (Array.isArray(raw?.zones?.pieces) ? raw.zones.pieces.length : 0));
}

/** What is stored for these pieces; null for none (the actor then drops as one that never had any). */
export const storedZones = pieces => (pieces.length ? { version: ZONES_VERSION, pieces } : null);

/** A piece as the next drop will read it back from the actor; null when it would be lost. */
export const readBack = piece => carriedZones({ zones: storedZones([piece]) }).pieces[0] ?? null;

/** The parts of the trap a piece is. */
export const partsOf = piece => PARTS[piece.role];

/** Do two lists of pieces lay the same zones, whatever their order? */
export function sameZones(a, b) {
  const key = list => JSON.stringify(carriedZones(storedZones(list) && { zones: storedZones(list) }).pieces.sort((x, y) => x.role.localeCompare(y.role)));
  return key(a) === key(b);
}

/**
 * The shapes of a zone on a scene, in squares from the token's corner.
 * @param {object[]} shapes   `region.toObject().shapes`
 * @param {{ x: number, y: number, size: number, gridType: number }} frame  the token's corner and the grid
 * @returns {{ shapes: object[] }|{ reason: "grid"|"hole"|"shape" }}  the reason it cannot be carried: a scene without squares, a hole, a
 *   shape that depends on something else (a token's own, an emanation)
 */
export function shapesInSquares(shapes, { x, y, size, gridType }) {
  if ( gridKind(gridType) !== "square" ) return { reason: "grid" };
  if ( shapes.some(s => s.hole) ) return { reason: "hole" };
  const place = (v, axis) => round((v - (axis ? y : x)) / size, 5), length = v => round(v / size, 5);
  const out = shapes.flatMap(s => ((s.type === "grid") ? cellsToRects(s.offsets ?? []).map(r => ({ type: "rectangle", x: r.j * size, y: r.i * size,
    width: r.cols * size, height: r.rows * size })) : [s])).map(s => convert(s, place, length));
  return (!out.length || out.includes(null)) ? { reason: "shape" } : { shapes: out };
}

/**
 * The core region shapes of a piece around a token on a scene, or null when this scene cannot have it (TRP-203).
 * @param {object} piece
 * @param {{ x: number, y: number, grid: object }} frame  the token's corner in pixels, and the grid of core/trap-layouts.mjs `layoutShapes`
 */
export function pieceShapes(piece, { x, y, grid }) {
  if ( piece.layout ) {
    const offered = PARTS[piece.role].every(part => layoutsFor("trapToken", grid.gridType, part).some(l => l.id === piece.layout.id));
    return offered ? layoutShapes(piece.layout.id, { carrier: "trapToken", ...piece.layout }, grid) : null;
  }
  if ( gridKind(grid.gridType) !== "square" ) return null;
  return piece.shapes.map(s => convert(s, (v, axis) => round((v * grid.size) + (axis ? y : x), 3), v => round(v * grid.size, 3)));
}

/* -------------------------------------------- */
/*  Turned before they are laid (TRP-204)       */
/* -------------------------------------------- */

/** One shape a quarter turn clockwise around a pivot, both in squares from the token's corner. A level rectangle stays one. */
function quarterTurn(shape, pivot) {
  const at = (x, y) => [round(pivot.x - (y - pivot.y), 5), round(pivot.y + (x - pivot.x), 5)];
  if ( shape.type === "polygon" ) return { ...shape, points: shape.points.flatMap((v, k, all) => ((k % 2) ? [] : at(v, all[k + 1]))) };
  if ( (shape.type === "rectangle") && !shape.rotation && !shape.anchorX && !shape.anchorY ) {
    const [x, y] = at(shape.x, shape.y + shape.height);
    return { ...shape, x, y, width: shape.height, height: shape.width };
  }
  const [x, y] = at(shape.x, shape.y);
  return { ...shape, x, y, ...(("rotation" in shape) ? { rotation: (shape.rotation + 90) % 360 } : {}) };
}

/**
 * The pieces after so many quarter turns clockwise around their token: always counted from the pieces as they are carried, so that four
 * turns give them back.
 * @param {object[]} pieces
 * @param {number} turns
 * @param {{ width: number, height: number }} size  the token's, in squares
 */
export function turnPieces(pieces, turns, { width, height }) {
  const quarters = ((turns % 4) + 4) % 4;
  // Around the middle of the token; half a square beside it when whole sizes (1 × 2) would put the turned zone astride the squares.
  const astride = Number.isInteger(width) && Number.isInteger(height) && (((width + height) % 2) === 1);
  const pivot = { x: width / 2, y: (height / 2) - (astride ? 0.5 : 0) };
  return pieces.map(piece => {
    if ( !quarters ) return piece;
    if ( !piece.layout ) {
      let shapes = piece.shapes;
      for ( let k = 0; k < quarters; k++ ) shapes = shapes.map(s => quarterTurn(s, pivot));
      return { ...piece, shapes };
    }
    if ( !layoutsFor("trapToken", 1).concat(layoutsFor("trapToken", 1, "trigger")).some(l => (l.id === piece.layout.id) && l.rotates) ) return piece;
    // « A single tile » has one rotation per square around the token, the others one per quarter turn.
    const count = rotationsFor(piece.layout.id, [0, 1, 2, 3], { i: 0, j: 0, rows: height, cols: width }).length;
    return { ...piece, layout: { ...piece.layout, rotation: (piece.layout.rotation + Math.round(count * quarters / 4)) % count } };
  });
}

/** Has one of these pieces a direction: does a quarter turn change what it covers? */
export function haveDirection(pieces, size) {
  const key = piece => JSON.stringify(piece.layout ?? piece.shapes.map(s => JSON.stringify(s)).sort());
  return turnPieces(pieces, 1, size).some((turned, k) => key(turned) !== key(pieces[k]));
}
