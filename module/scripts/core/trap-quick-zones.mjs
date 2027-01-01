/**
 * Quick zones (TRP-228 to TRP-236): the squares of a trap's trigger and effect area while the GM clicks them, pure. What a click does,
 * which squares a region's shapes are, and what « Confirm » has to write.
 *
 * A zone is `{ cells, solid }`: `cells`, the keys of its whole squares; `solid`, the shapes that are not made of whole squares (a circle,
 * a cone, a free polygon, a zone with a hole): kept as they are, squares can be added to them. A key is `"i,j"` (row, column) on a square
 * or hexagonal grid, `"x,y"` (the top-left corner in pixels) without a grid.
 */
import { cellsToRects } from "./trap-layouts.mjs";

/** The parts each button of the banner works on. */
export const QUICK_CHOICES = Object.freeze({ trigger: Object.freeze(["trigger"]), effect: Object.freeze(["effect"]), both: Object.freeze(["trigger", "effect"]) });

/** @typedef {{ cells: Set<string>, solid: object[] }} Zone */
/** @typedef {{ kind: "square"|"hex"|"gridless", size: number }} Frame  core/trap-layouts.mjs `gridKind`, the grid size in pixels */

/** @returns {Zone} */
export const emptyZone = () => ({ cells: new Set(), solid: [] });
export const isEmpty = zone => !zone.cells.size && !zone.solid.length;

const key = (a, b) => `${a},${b}`;
const pair = k => k.split(",").map(Number);
const tidy = v => Math.round(v * 1000) / 1000;
/** The whole number a length is, to a hundredth of a square; null when it is none. */
const whole = v => ((Math.abs(v - Math.round(v)) < 0.01) ? Math.round(v) : null);

/** The box of a core rectangle shape turned by quarter turns around its anchor, as a grouped zone is with its token; null for another angle. */
function rectangleBox({ x, y, width, height, anchorX=0, anchorY=0, rotation=0 }) {
  const turns = whole((rotation ?? 0) / 90);
  if ( turns === null ) return null;
  let [left, top, w, h] = [-anchorX * width, -anchorY * height, width, height];
  for ( let t = ((turns % 4) + 4) % 4; t > 0; t-- ) [left, top, w, h] = [-top - h, left, h, w];
  return { x: x + left, y: y + top, width: w, height: h };
}

/** The squares of a rectangle, or null when it does not cover whole ones. Without a grid, they are counted from its own corner. */
function rectangleCells(shape, { kind, size }) {
  const box = rectangleBox(shape);
  if ( !box ) return null;
  const cols = whole(box.width / size), rows = whole(box.height / size);
  if ( !cols || !rows ) return null;
  const free = kind === "gridless", i0 = free ? 0 : whole(box.y / size), j0 = free ? 0 : whole(box.x / size);
  if ( (i0 === null) || (j0 === null) ) return null;
  const out = [];
  for ( let i = 0; i < rows; i++ ) for ( let j = 0; j < cols; j++ ) {
    out.push(free ? key(tidy(box.x + (j * size)), tidy(box.y + (i * size))) : key(i0 + i, j0 + j));
  }
  return out;
}

/**
 * The squares a region's shapes are.
 * @param {object[]} shapes   `region.toObject().shapes`
 * @param {Frame} frame
 * @returns {Zone}
 */
export function zoneOf(shapes, frame) {
  const zone = emptyZone();
  if ( shapes.some(s => s.hole) ) return { ...zone, solid: [...shapes] };
  for ( const shape of shapes ) {
    let cells = null;
    if ( (shape.type === "grid") && (frame.kind !== "gridless") ) cells = (shape.offsets ?? []).map(({ i, j }) => key(i, j));
    else if ( (shape.type === "rectangle") && (frame.kind !== "hex") ) cells = rectangleCells(shape, frame);
    if ( cells ) for ( const k of cells ) zone.cells.add(k);
    else zone.solid.push(shape);
  }
  return zone;
}

const rectangle = (x, y, width, height) => ({ type: "rectangle", hole: false, x, y, width, height, anchorX: 0, anchorY: 0, rotation: 0, gridBased: false });

/** The core shapes of a zone: the solid ones first, as they were, then its squares in as few shapes as possible. */
export function shapesOf({ cells, solid }, { kind, size }) {
  const all = [...cells].map(pair);
  if ( !all.length ) return [...solid];
  if ( kind === "gridless" ) return [...solid, ...all.map(([x, y]) => rectangle(x, y, size, size))];
  const offsets = all.map(([i, j]) => ({ i, j }));
  if ( kind === "hex" ) return [...solid, { type: "grid", hole: false, offsets, origin: null }];
  return [...solid, ...cellsToRects(offsets).map(r => rectangle(r.j * size, r.i * size, r.cols * size, r.rows * size))];
}

/** Without a grid: the square already placed under this point, else one of a grid size centred on it. */
export function freeCellAt({ x, y }, zones, size) {
  for ( const { cells } of zones ) for ( const k of cells ) {
    const [left, top] = pair(k);
    if ( (x >= left) && (x < left + size) && (y >= top) && (y < top + size) ) return k;
  }
  return key(Math.round(x - (size / 2)), Math.round(y - (size / 2)));
}

/** The middle of a square without a grid. */
export const freeCellCentre = (k, size) => { const [x, y] = pair(k); return { x: x + (size / 2), y: y + (size / 2) }; };
export const offsetKey = ({ i, j }) => key(i, j);
export const keyOffset = k => { const [i, j] = pair(k); return { i, j }; };

/**
 * One click. The square gets the parts of the choice it has not; when it has them all, they are taken away.
 * @param {{ trigger: Zone, effect: Zone }} zones
 * @param {"trigger"|"effect"|"both"} choice
 * @param {string} k
 * @param {{ trigger?: boolean, effect?: boolean }} [covered]  the square's middle is inside a solid shape of that part
 * @returns {{ zones: { trigger: Zone, effect: Zone } }|{ solid: "trigger"|"effect" }}  `solid`: refused, that part cannot lose this square
 */
export function clickSquare(zones, choice, k, covered={}) {
  const parts = QUICK_CHOICES[choice], has = part => zones[part].cells.has(k) || !!covered[part];
  const next = { ...zones }, lacking = parts.filter(part => !has(part));
  if ( !lacking.length ) {
    const stuck = parts.find(part => covered[part]);
    if ( stuck ) return { solid: stuck };
  }
  for ( const part of (lacking.length ? lacking : parts) ) {
    const cells = new Set(zones[part].cells);
    if ( lacking.length ) cells.add(k);
    else cells.delete(k);
    next[part] = { cells, solid: zones[part].solid };
  }
  return { zones: next };
}

/** Do two zones cover the same squares, with the same shapes beside them? */
export const sameZone = (a, b) => (a.cells.size === b.cells.size) && [...a.cells].every(k => b.cells.has(k)) && (JSON.stringify(a.solid) === JSON.stringify(b.solid));

/** The squares by what they are, for the drawing: trigger alone, effect alone, both. Empty groups are left out. */
export function squareGroups({ trigger, effect }) {
  const solid = zone => zone.solid.map(s => JSON.stringify(s)), inT = solid(trigger), inE = solid(effect);
  return [
    { parts: QUICK_CHOICES.trigger, cells: new Set([...trigger.cells].filter(k => !effect.cells.has(k))), solid: trigger.solid.filter((s, n) => !inE.includes(inT[n])) },
    { parts: QUICK_CHOICES.effect, cells: new Set([...effect.cells].filter(k => !trigger.cells.has(k))), solid: effect.solid.filter((s, n) => !inT.includes(inE[n])) },
    { parts: QUICK_CHOICES.both, cells: new Set([...trigger.cells].filter(k => effect.cells.has(k))), solid: trigger.solid.filter((s, n) => inE.includes(inT[n])) }
  ].filter(group => !isEmpty(group));
}

/**
 * What « Confirm » has to write (TRP-231).
 * @param {object} input
 * @param {{ trigger: Zone, effect: Zone }} input.before   as the banner opened
 * @param {{ trigger: Zone, effect: Zone }} input.after
 * @param {{ trigger: string|null, effect: string|null }} input.regions   the region each part has of its own (the same one: « both »)
 * @param {Zone|null} [input.own]   the token's own squares; null for a chest or a door, which are their own trigger
 * @returns {null|{ refused: "trigger" }|{ reshape: { region: string, part: string }[], create: string[][], drop: string|null, hits: "zone"|"cells"|"opener"|null }}
 *   null: nothing changed. `create`: one region per list of parts. `drop`: the region the effect no longer has. `hits`: what the effect becomes,
 *   null when it stays what it was
 */
export function planZones({ before, after, regions, own=null }) {
  const changed = part => !sameZone(before[part], after[part]);
  const t = !!own && changed("trigger"), e = changed("effect");
  if ( !t && !e ) return null;
  if ( own && isEmpty(after.trigger) ) return { refused: "trigger" };
  const plan = { reshape: [], create: [], drop: null, hits: null };
  const same = !!own && sameZone(after.trigger, after.effect), shared = !!own && !!regions.trigger && (regions.trigger === regions.effect);
  if ( t && regions.trigger ) plan.reshape.push({ region: regions.trigger, part: "trigger" });
  else if ( t ) plan.create.push(["trigger"]);
  if ( shared ? same : !e ) return plan;   // one region for both, and it still is; or an effect nobody touched
  const region = shared ? null : regions.effect;   // a region that was both stays the trigger's
  if ( isEmpty(after.effect) ) return { ...plan, drop: region, hits: "opener" };
  if ( region ) return { ...plan, reshape: [...plan.reshape, { region, part: "effect" }] };
  if ( own && sameZone(after.effect, own) ) return { ...plan, hits: "cells" };
  if ( same && plan.create.length ) return { ...plan, create: [["trigger", "effect"]], hits: "zone" };
  return { ...plan, create: [...plan.create, ["effect"]], hits: "zone" };
}
