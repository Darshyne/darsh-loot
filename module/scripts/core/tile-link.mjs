/**
 * Link between a DAS area and the tile that shows it (0.15.5): a region made from a tile (« tuile → zone » tool, §3.12) hugs its
 * image; deleting one deletes the other. Pure rules; the image and the area that follow each other: core/shape-follow.mjs.
 */

/**
 * A region made from a tile before the link (before 0.15.5)? Its outline is traced in the image: it fits in the
 * tile's rectangle, within `tolerance` px, and covers at least half of it in each direction — a region drawn by hand around
 * a decorative tile is bigger, a small region placed on a big image smaller.
 */
export function fitsTile(bounds, rect, tolerance=2) {
  const inside = (bounds.x >= rect.x - tolerance) && (bounds.y >= rect.y - tolerance)
    && (bounds.x + bounds.width <= rect.x + rect.width + tolerance)
    && (bounds.y + bounds.height <= rect.y + rect.height + tolerance);
  return inside && (bounds.width >= rect.width / 2) && (bounds.height >= rect.height / 2);
}

/** A region's elevation range moved by `dz`; a side without a limit (null) keeps none. */
export function shiftElevation(elevation, dz) {
  const side = v => (Number.isFinite(v) ? v + dz : (v ?? null));
  return { bottom: side(elevation?.bottom), top: side(elevation?.top) };
}

/** Do two lists of level ids name the same levels? */
export function sameLevels(a, b) {
  const x = [...(a ?? [])].sort(), y = [...(b ?? [])].sort();
  return (x.length === y.length) && x.every((id, i) => id === y[i]);
}
