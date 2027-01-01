/**
 * Outline of an image (« tuile → zone » tool, SPEC §3.12): alpha mask → largest blob → outline → simplified
 * polygon. Taken from `coc7-dialogues` (scripts/tile-to-region.js, same author, MIT); here without anything from the canvas:
 * adapter/tile-outline.mjs reads the pixels and projects the result onto the scene.
 */

/**
 * Binary mask of an RGBA image, bordered with an empty pixel (the tracer never leaves the mask).
 * @param {Uint8ClampedArray|number[]} rgba  RGBA pixels, `w × h × 4`.
 * @returns {{ mask: Uint8Array, W: number, H: number, count: number }}
 */
export function alphaMask(rgba, w, h, threshold=48) {
  const W = w + 2, H = h + 2;
  const mask = new Uint8Array(W * H);
  let count = 0;
  for ( let y = 0; y < h; y++ ) {
    for ( let x = 0; x < w; x++ ) {
      if ( rgba[((y * w) + x) * 4 + 3] > threshold ) { mask[((y + 1) * W) + x + 1] = 1; count++; }
    }
  }
  return { mask, W, H, count };
}

/**
 * Outer outline (Moore neighbourhood) of the largest 4-connected blob of the mask.
 * @returns {number[][]|null}  Points `[x, y]` of the mask, in outline order.
 */
export function largestContour(mask, W, H) {
  const label = new Int32Array(W * H);
  let best = 0, bestSize = 0, next = 1;
  const stack = [];
  for ( let i = 0; i < mask.length; i++ ) {
    if ( !mask[i] || label[i] ) continue;
    let size = 0;
    stack.push(i);
    label[i] = next;
    while ( stack.length ) {
      const p = stack.pop();
      size++;
      const x = p % W, y = (p / W) | 0;
      for ( const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] ) {
        const nx = x + dx, ny = y + dy;
        if ( (nx < 0) || (ny < 0) || (nx >= W) || (ny >= H) ) continue;
        const q = (ny * W) + nx;
        if ( mask[q] && !label[q] ) { label[q] = next; stack.push(q); }
      }
    }
    if ( size > bestSize ) { bestSize = size; best = next; }
    next++;
  }
  if ( !best ) return null;
  largestContour.lastSize = bestSize;
  const inside = (x, y) => (x >= 0) && (y >= 0) && (x < W) && (y < H) && (label[(y * W) + x] === best);

  // Start: the topmost then leftmost pixel of the blob (scan order).
  let sx = -1, sy = -1;
  for ( let i = 0; i < label.length; i++ ) if ( label[i] === best ) { sx = i % W; sy = (i / W) | 0; break; }

  // Moore neighbourhood, clockwise from the west.
  const N = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
  const contour = [[sx, sy]];
  let cx = sx, cy = sy, back = 0;
  const maxSteps = (bestSize * 4) + 8;
  for ( let steps = 0; steps < maxSteps; steps++ ) {
    let found = false;
    for ( let k = 0; k < 8; k++ ) {
      const dir = (back + k) % 8;
      const nx = cx + N[dir][0], ny = cy + N[dir][1];
      if ( inside(nx, ny) ) {
        back = (dir + 6) % 8;
        cx = nx; cy = ny;
        found = true;
        break;
      }
    }
    if ( !found ) break;                          // isolated pixel
    if ( (cx === sx) && (cy === sy) ) break;      // closed loop
    contour.push([cx, cy]);
  }
  return contour;
}

/**
 * Convex hull (Andrew's monotone chain) of the visible pixels of the mask, pixel corners included: the shape of an
 * image made of separate pieces (a lever: handle and base), of which the biggest alone would say nothing.
 * @returns {number[][]|null}
 */
export function opaqueHull(mask, W, H) {
  const pts = [];
  for ( let y = 0; y < H; y++ ) {
    let first = -1, last = -1;
    for ( let x = 0; x < W; x++ ) if ( mask[(y * W) + x] ) { if ( first < 0 ) first = x; last = x; }
    // The ends of each row are enough for the hull.
    if ( first >= 0 ) pts.push([first, y], [last + 1, y], [first, y + 1], [last + 1, y + 1]);
  }
  if ( pts.length < 3 ) return null;
  pts.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  const cross = (o, a, b) => ((a[0] - o[0]) * (b[1] - o[1])) - ((a[1] - o[1]) * (b[0] - o[0]));
  const lower = [], upper = [];
  for ( const p of pts ) {
    while ( (lower.length >= 2) && (cross(lower.at(-2), lower.at(-1), p) <= 0) ) lower.pop();
    lower.push(p);
  }
  for ( const p of pts.toReversed() ) {
    while ( (upper.length >= 2) && (cross(upper.at(-2), upper.at(-1), p) <= 0) ) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Area of the bounding box of pixel points `[x, y]` (bounds included). */
function boxArea(points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1);
}

/**
 * The polygon of an image: the outline of its largest blob if it **is** the image — at least `share` of the visible pixels
 * **and** of the extent (bounding box) of the image —, otherwise the convex hull of all its visible pixels.
 * Seen on 2026-10-06: the lever icon (`icons/svg/lever.svg`) only gave the arc of its base, 63 × 28 px of a
 * 140 tile, the detached handle being smaller in pixels but not in extent.
 * @returns {number[][]|null}  Mask points (bordered with one pixel).
 */
export function outlinePolygon(mask, W, H, count, { share=0.8, eps=1.25 }={}) {
  const contour = largestContour(mask, W, H);
  const opaque = [];
  for ( let i = 0; i < mask.length; i++ ) if ( mask[i] ) opaque.push([i % W, (i / W) | 0]);
  const whole = contour && (contour.length >= 3) && (largestContour.lastSize >= share * count)
    && (boxArea(contour) >= share * boxArea(opaque));
  if ( whole ) {
    const points = simplify(contour, eps);
    if ( points.length >= 3 ) return points;
  }
  return opaqueHull(mask, W, H);
}

/** Douglas-Peucker on an open chain (the closed polygon starts from its first point). */
export function simplify(points, eps=1.25) {
  if ( points.length <= 3 ) return points;
  const sq = eps * eps;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while ( stack.length ) {
    const [a, b] = stack.pop();
    let maxD = 0, idx = -1;
    const [ax, ay] = points[a], [bx, by] = points[b];
    const dx = bx - ax, dy = by - ay, len2 = (dx * dx) + (dy * dy) || 1;
    for ( let i = a + 1; i < b; i++ ) {
      const [px, py] = points[i];
      const t = Math.max(0, Math.min(1, (((px - ax) * dx) + ((py - ay) * dy)) / len2));
      const ex = ax + (t * dx) - px, ey = ay + (t * dy) - py;
      const d = (ex * ex) + (ey * ey);
      if ( d > maxD ) { maxD = d; idx = i; }
    }
    if ( (maxD > sq) && (idx > 0) ) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * A tile's rectangle, flat absolute polygon `[x, y, …]`. In V14, a tile's `x/y` are its **anchor point**
 * (`texture.anchorX/Y`), not its corner; rotation is around that point.
 */
export function footprint({ x, y, width: w, height: h, rotation=0, anchorX=0, anchorY=0 }) {
  const left = x - (anchorX * w), top = y - (anchorY * h);
  const corners = [[left, top], [left + w, top], [left + w, top + h], [left, top + h]];
  if ( !rotation ) return corners.flat().map(v => Math.round(v));
  const rad = rotation * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  return corners.flatMap(([px, py]) => {
    const dx = px - x, dy = py - y;
    return [Math.round(x + (dx * cos) - (dy * sin)), Math.round(y + (dx * sin) + (dy * cos))];
  });
}

/** A readable name drawn from an image's file name (« chest_open-02.webp » → « Chest Open 02 »). */
export function prettyName(src) {
  if ( !src ) return "";
  let base = String(src).split("/").pop() ?? "";
  try { base = decodeURIComponent(base); } catch(err) { /* name left as is */ }
  base = base.replace(/\.[a-z0-9]+$/i, "");
  return base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/(^|\s)\S/g, c => c.toUpperCase());
}
