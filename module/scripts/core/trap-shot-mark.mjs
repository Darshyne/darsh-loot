/**
 * TRP-183, TRP-185, TRP-186: the two marks of a trap's shot on the GM's screen — the arrow that tells its direction, and where the name
 * of its area is written. Pure: points and sizes in scene pixels, angles in degrees on screen (0 = east, clockwise).
 */

/** The arrow's parts, in fractions of its unit: a short shaft, then a head clearly longer than wide. */
const SHAFT = { length: 0.22, half: 0.055 }, HEAD = { length: 0.4, half: 0.14 };
/** Left free between the arrow (its dark casing included) and what it stands clear of. */
const GAP = 0.09;
/** The chip at its tail while a creature stands on the trap. */
const CHIP = 0.17;

/** An arrow is never shorter than this on the screen (px), whatever the zoom; nor ever this many times its size. */
const SHORTEST = 30, LARGEST = 2.5;

const centreOf = b => ({ x: b.x + (b.width / 2), y: b.y + (b.height / 2) });
export const overlap = (a, b) => (a.x < b.x + b.width) && (b.x < a.x + a.width) && (a.y < b.y + b.height) && (b.y < a.y + a.height);

/** The size everything is drawn from: a square for a one-square token, less than its own size for a larger one. */
const unitOf = box => Math.sqrt(Math.min(box.width, box.height) * (box.width / (box.cols || 1)));

/** How much larger the arrow is drawn at this zoom, by steps of a tenth, so that it still reads zoomed out. */
export function arrowScale(box, zoom) {
  const shown = (SHAFT.length + HEAD.length) * unitOf(box) * zoom;
  return Math.min(LARGEST, Math.max(1, Math.ceil(10 * SHORTEST / shown) / 10));
}

/** What a rectangle takes of a strip leaving `from` in the direction (cos, sin), `half` wide on each side: `[near, far]`, or null. */
function takenBy(rect, from, cos, sin, half) {
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => {
    const x = rect.x + (i * rect.width) - from.x, y = rect.y + (j * rect.height) - from.y;
    return { along: (x * cos) + (y * sin), across: (y * cos) - (x * sin) };
  });
  const found = corners.filter(c => Math.abs(c.across) <= half).map(c => c.along);
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4];
    for ( const edge of [-half, half] ) {
      if ( (a.across - edge) * (b.across - edge) < 0 ) found.push(a.along + ((b.along - a.along) * (edge - a.across) / (b.across - a.across)));
    }
  });
  return found.length ? [Math.min(...found), Math.max(...found)] : null;
}

/**
 * The arrow telling the GM where the shot of a trap leaves: wholly outside the token's squares, at any angle, and past each rectangle of
 * `avoid` it would cover (the name written under a token).
 * @param {object} box          the token's squares (adapter/trap-attack-area.mjs `tokenBox`)
 * @param {number} direction
 * @param {{ scale?: number, chip?: boolean, avoid?: object[] }} [options]   `chip`: room for a round chip at its tail
 * @returns {{ points: number[], tip: {x: number, y: number}, chip: {x: number, y: number, radius: number}|null, unit: number }}
 */
export function shotArrow(box, direction, { scale=1, chip=false, avoid=[] }={}) {
  const a = direction * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), c = centreOf(box), unit = unitOf(box) * scale;
  const tail = chip ? 2 * CHIP : 0, neck = tail + SHAFT.length, end = neck + HEAD.length;
  const parts = [...(chip ? [{ from: 0, to: tail, half: CHIP }] : []), { from: tail, to: neck, half: SHAFT.half }, { from: neck, to: end, half: HEAD.half }];
  let start = 0, moved = true;
  for ( let turn = 0; moved && (turn < 20); turn++ ) {
    moved = false;
    for ( const rect of [box, ...avoid] ) for ( const { from, to, half } of parts ) {
      const taken = takenBy(rect, c, cos, sin, (half + GAP / 2) * unit);
      const near = start + (from * unit), far = start + (to * unit), gap = GAP * unit;
      if ( !taken || (taken[1] + gap <= near + 0.01) || (taken[0] >= far + gap) ) continue;
      start = taken[1] + gap - (from * unit);
      moved = true;
    }
  }
  const at = (along, across) => [c.x + (cos * (start + (along * unit))) - (sin * across * unit), c.y + (sin * (start + (along * unit))) + (cos * across * unit)];
  const [x, y] = at(end, 0), [cx, cy] = at(CHIP, 0);
  return { unit, tip: { x, y }, chip: chip ? { x: cx, y: cy, radius: CHIP * unit } : null,
    points: [...at(tail, -SHAFT.half), ...at(neck, -SHAFT.half), ...at(neck, -HEAD.half), x, y, ...at(neck, HEAD.half), ...at(neck, SHAFT.half), ...at(tail, SHAFT.half)] };
}

/** Is this point in the area? A hole counts out. */
function inside(polygons, x, y) {
  let odd = false;
  for ( const p of polygons ) for ( let i = 0, j = p.length - 2; i < p.length; j = i, i += 2 ) {
    if ( ((p[i + 1] > y) !== (p[j + 1] > y)) && (x < p[i] + ((p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]))) ) odd = !odd;
  }
  return odd;
}

/** The sizes the name may take, the first that fits; and how finely its place is looked for. */
const NAME_SCALES = [1, 0.85, 0.7], STEPS = 28;

/**
 * Where the name of an area is written: inside what the screen shows of it, clear of `avoid` (tokens, names, the arrow), the nearest to
 * the middle of that visible part. A name that fits nowhere takes the place where it leaves the area the least,
 * as small as it may be.
 * @param {number[][]} polygons   flat lists of points
 * @param {{ x, y, width, height }} view   what the screen shows of the scene
 * @param {object[]} avoid        rectangles
 * @param {{ width: number, height: number }} size
 * @returns {{ x: number, y: number, scale: number }|null}   its top left corner; null: nothing of the area is on the screen
 */
export function nameSpot(polygons, view, avoid, size) {
  const flat = polygons.flat(), xs = flat.filter((_, i) => !(i % 2)), ys = flat.filter((_, i) => i % 2);
  const x0 = Math.max(view.x, Math.min(...xs)), x1 = Math.min(view.x + view.width, Math.max(...xs));
  const y0 = Math.max(view.y, Math.min(...ys)), y1 = Math.min(view.y + view.height, Math.max(...ys));
  const spots = [];
  if ( (x1 > x0) && (y1 > y0) ) for ( let i = 0; i < STEPS; i++ ) for ( let j = 0; j < STEPS; j++ ) {
    const x = x0 + ((x1 - x0) * (i + 0.5) / STEPS), y = y0 + ((y1 - y0) * (j + 0.5) / STEPS);
    if ( inside(polygons, x, y) ) spots.push({ x, y });
  }
  if ( !spots.length ) return null;
  const middle = { x: spots.reduce((n, s) => n + s.x, 0) / spots.length, y: spots.reduce((n, s) => n + s.y, 0) / spots.length };
  spots.sort((a, b) => Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y));
  let best = null;
  for ( const scale of NAME_SCALES ) {
    const width = size.width * scale, height = size.height * scale;
    for ( const s of spots ) {
      const box = { x: s.x - (width / 2), y: s.y - (height / 2), width, height };
      let out = avoid.some(r => overlap(r, box)) ? 20 : 0;
      for ( let i = 0; i <= 4; i++ ) for ( let j = 0; j <= 2; j++ ) {
        const x = box.x + (width * i / 4), y = box.y + (height * j / 2);
        if ( !inside(polygons, x, y) || (x < view.x) || (x > view.x + view.width) || (y < view.y) || (y > view.y + view.height) ) out++;
      }
      if ( !best || (out < best.out) || ((out === best.out) && (scale < best.scale)) ) best = { x: box.x, y: box.y, scale, out };
      if ( !out ) return { x: box.x, y: box.y, scale };
    }
  }
  return { x: best.x, y: best.y, scale: best.scale };
}
