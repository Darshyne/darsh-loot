/**
 * Lien d'une zone DAS à la tuile qui la montre (0.15.5) : une région faite d'une tuile (outil « tuile → zone », §3.12) épouse son
 * image ; supprimer l'une supprime l'autre. Règles pures ; l'image et la zone qui se suivent : core/shape-follow.mjs.
 */

/**
 * Une région faite d'une tuile avant le lien (avant la 0.15.5) ? Son contour est tracé dans l'image : il tient dans le rectangle
 * de la tuile, à `tolerance` px près, et en couvre au moins la moitié dans chaque sens — une région dessinée à la main autour
 * d'une tuile décorative est plus grande, une petite région posée sur une grande image plus petite.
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
