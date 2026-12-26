/**
 * An image and its zone follow each other (OBJ-13, OBJ-46, lot 1a step 4). Pure rules, plain data in and out:
 * - the image is turned or resized: its zone turns or scales the same way, in the image's own frame;
 * - the zone is moved as a whole (every shape by the same amount): the image moves with it.
 * Region shapes are the V14 shape data (`common/data/data.mjs`): rectangle and ellipse turn around their anchor / centre, a
 * polygon is its list of points, a tile's `x`, `y` is its anchor point (the image's centre by default).
 */

/** Below this many pixels (or degrees) two values are the same. */
const EPS = 0.5;
const near = (a, b, eps=EPS) => Math.abs(a - b) <= eps;
const rad = deg => (deg * Math.PI) / 180;
const num = (v, fallback=0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

/** A tile's frame: anchor point, size, rotation and anchor (V14: `texture.anchorX/Y`, the image's centre by default). */
export function tileFrame(tile) {
  return {
    x: num(tile?.x), y: num(tile?.y), width: num(tile?.width), height: num(tile?.height), rotation: num(tile?.rotation),
    anchorX: num(tile?.anchorX ?? tile?.texture?.anchorX, 0.5), anchorY: num(tile?.anchorY ?? tile?.texture?.anchorY, 0.5)
  };
}

/**
 * The tile's axis-aligned bounds, its rotation included: the four corners of its rectangle turned around its anchor.
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function tileBounds(tile) {
  const f = tileFrame(tile);
  const cos = Math.cos(rad(f.rotation)), sin = Math.sin(rad(f.rotation));
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => {
    const lx = (u - f.anchorX) * f.width, ly = (v - f.anchorY) * f.height;
    return { x: f.x + (lx * cos) - (ly * sin), y: f.y + (lx * sin) + (ly * cos) };
  });
  const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * How a tile changed between `before` and `after`: `point(x, y)` takes a point drawn on the old image to the same spot of the new
 * one (into the old frame, scaled, out of the new frame). `reshaped`: turned or resized, not only moved.
 */
export function tileTransform(before, after) {
  const a = tileFrame(before), b = tileFrame(after);
  const sx = a.width ? b.width / a.width : 1, sy = a.height ? b.height / a.height : 1;
  const drot = b.rotation - a.rotation;
  const c0 = Math.cos(rad(-a.rotation)), s0 = Math.sin(rad(-a.rotation));
  const c1 = Math.cos(rad(b.rotation)), s1 = Math.sin(rad(b.rotation));
  const point = (x, y) => {
    const lx = x - a.x, ly = y - a.y;
    const ux = ((lx * c0) - (ly * s0)) * sx, uy = ((lx * s0) + (ly * c0)) * sy;
    return { x: b.x + (ux * c1) - (uy * s1), y: b.y + (ux * s1) + (uy * c1) };
  };
  const turn = ((drot % 360) + 360) % 360;
  const reshaped = !near(sx, 1, 1e-6) || !near(sy, 1, 1e-6) || !(near(turn, 0, 1e-6) || near(turn, 360, 1e-6));
  return { point, sx, sy, drot, rotation: a.rotation, reshaped, dx: b.x - a.x, dy: b.y - a.y };
}

/**
 * The two sizes of a rectangle or an ellipse scaled in the tile's frame. Only possible when the shape's axes lie along the tile's
 * (same rotation, or a quarter turn apart) or when the scale is the same both ways; otherwise null (it would become a slanted shape).
 */
function scaledAxes(rotation, w, h, tr) {
  if ( near(tr.sx, tr.sy, 1e-6) ) return [w * tr.sx, h * tr.sx];
  const turn = ((((rotation - tr.rotation) % 180) + 180) % 180);
  if ( near(turn, 0, 1e-3) || near(turn, 180, 1e-3) ) return [w * tr.sx, h * tr.sy];
  if ( near(turn, 90, 1e-3) ) return [w * tr.sy, h * tr.sx];
  return null;
}

/** One shape turned and scaled with its tile, or null when that shape type cannot follow (grid, emanation, cone, ring, line…). */
export function transformShape(shape, tr) {
  const out = { ...shape };
  switch ( shape?.type ) {
    case "polygon": {
      if ( !Array.isArray(shape.points) ) return null;
      const points = [];
      for ( let i = 0; i < shape.points.length; i += 2 ) {
        const p = tr.point(shape.points[i], shape.points[i + 1]);
        points.push(p.x, p.y);
      }
      out.points = points;
      if ( shape.origin ) out.origin = tr.point(shape.origin.x, shape.origin.y);
      return out;
    }
    case "rectangle":
    case "ellipse": {
      const [wKey, hKey] = (shape.type === "rectangle") ? ["width", "height"] : ["radiusX", "radiusY"];
      const axes = scaledAxes(num(shape.rotation), num(shape[wKey]), num(shape[hKey]), tr);
      if ( !axes ) return null;
      Object.assign(out, tr.point(shape.x, shape.y), { [wKey]: axes[0], [hKey]: axes[1], rotation: num(shape.rotation) + tr.drot });
      return out;
    }
    case "circle":
      Object.assign(out, tr.point(shape.x, shape.y), { radius: num(shape.radius) * (tr.sx + tr.sy) / 2 });
      return out;
    default: return null;
  }
}

/** Every shape of a zone turned and scaled with its tile; null as soon as one cannot follow. */
export function transformShapes(shapes, tr) {
  const out = [];
  for ( const shape of shapes ?? [] ) {
    const moved = transformShape(shape, tr);
    if ( !moved ) return null;
    out.push(moved);
  }
  return out;
}

/* -------------------------------------------- */
/*  The zone moved: does its image follow?      */
/* -------------------------------------------- */

function deepEqual(a, b) {
  if ( a === b ) return true;
  if ( (typeof a === "number") && (typeof b === "number") ) return near(a, b, 1e-6);
  if ( !a || !b || (typeof a !== "object") || (typeof b !== "object") ) return false;
  if ( Array.isArray(a) !== Array.isArray(b) ) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every(k => deepEqual(a[k], b[k]));
}

/** The two shapes equal, the listed keys left aside. */
function sameRest(a, b, skip) {
  const strip = s => Object.fromEntries(Object.entries(s).filter(([k]) => !skip.includes(k)));
  return deepEqual(strip(a), strip(b));
}

/** How far one shape moved, unchanged otherwise; null when it was reshaped (a vertex dragged, a size changed…). */
export function shapeDelta(a, b) {
  if ( !a || !b || (a.type !== b.type) ) return null;
  if ( a.type === "emanation" ) return sameRest(a, b, ["base"]) ? shapeDelta(a.base, b.base) : null;
  if ( a.type === "polygon" ) {
    const p = a.points ?? [], q = b.points ?? [];
    if ( (p.length !== q.length) || (p.length < 2) || !sameRest(a, b, ["points", "origin"]) ) return null;
    const d = { dx: q[0] - p[0], dy: q[1] - p[1] };
    if ( p.some((v, i) => !near(q[i] - v, (i % 2) ? d.dy : d.dx)) ) return null;
    if ( a.origin && b.origin && (!near(b.origin.x - a.origin.x, d.dx) || !near(b.origin.y - a.origin.y, d.dy)) ) return null;
    return d;
  }
  if ( a.type === "grid" ) {
    // The core moves a grid shape by whole cells and moves its origin; the origin is the only position it keeps.
    if ( !a.origin || !b.origin || ((a.offsets?.length ?? 0) !== (b.offsets?.length ?? 0)) ) return null;
    if ( !sameRest(a, b, ["origin", "offsets"]) ) return null;
    return { dx: b.origin.x - a.origin.x, dy: b.origin.y - a.origin.y };
  }
  if ( !Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(b.x) || !Number.isFinite(b.y) ) return null;
  return sameRest(a, b, ["x", "y"]) ? { dx: b.x - a.x, dy: b.y - a.y } : null;
}

/**
 * A zone's shapes before and after an update: moved as a whole (same number, same types, every one by the same amount)? Then
 * the move, else null (reshaped by hand, a shape added or removed, or not moved at all).
 * @returns {{ dx: number, dy: number }|null}
 */
export function shapesShift(before, after) {
  if ( !Array.isArray(before) || !Array.isArray(after) || !before.length || (before.length !== after.length) ) return null;
  let shift = null;
  for ( let i = 0; i < before.length; i++ ) {
    const d = shapeDelta(before[i], after[i]);
    if ( !d ) return null;
    if ( shift && (!near(d.dx, shift.dx) || !near(d.dy, shift.dy)) ) return null;
    shift ??= d;
  }
  return (near(shift.dx, 0) && near(shift.dy, 0)) ? null : { dx: Math.round(shift.dx), dy: Math.round(shift.dy) };
}

/**
 * A zone's elevation range moved as a whole (both bounds finite, both moved by the same amount): that amount, else null.
 * A range open on one side cannot say whether it moved or was stretched.
 */
export function elevationShift(before, after) {
  const fin = e => Number.isFinite(e?.bottom) && Number.isFinite(e?.top);
  if ( !fin(before) || !fin(after) ) return null;
  const dz = after.bottom - before.bottom;
  if ( !near(after.top - before.top, dz, 1e-6) || near(dz, 0, 1e-6) ) return null;
  return dz;
}

/**
 * TRP-125: how much a source region's image is raised with its region. A source region has no top, so its floor alone tells the move;
 * one with no floor yet starts from its image's own height. No floor any more: the image stays where it is.
 */
export function floorShift(before, after, imageElevation=0) {
  if ( !Number.isFinite(after?.bottom) ) return 0;
  return after.bottom - (Number.isFinite(before?.bottom) ? before.bottom : imageElevation);
}

/* -------------------------------------------- */
/*  The note carried by an update's options     */
/* -------------------------------------------- */

/** Note `value` for document `id` under `key` of an update's options, beside the notes of the other documents of the batch. */
export function noteFollow(options, key, id, value) {
  options[key] = { ...(options[key] ?? {}), [id]: value };
}

/** The note of document `id` under `key`, or null. */
export const notedFollow = (options, key, id) => options?.[key]?.[id] ?? null;
