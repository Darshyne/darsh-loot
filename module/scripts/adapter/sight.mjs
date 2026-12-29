/**
 * What this client sees of the map (0.17.0): a point within the field of view of its tokens — walls and fog included,
 * the core's test (client/canvas/groups/visibility.mjs:843, the one the core does for the mouse, board.mjs:1254) — and not
 * under a roof it sees. Without which a player found the chests by moving the mouse around: the search cursor showed up
 * through the fog, the walls and the roofs.
 *
 * The GM sees everything.
 */
import { MODULE_ID } from "../shared.mjs";

/**
 * The floor elevation of a V14 level (`elevation.base`, client/documents/level.mjs:62-68), or null when the scene has no such
 * level.
 */
export function levelBase(scene, levelId) {
  const base = levelId ? scene?.levels?.get?.(levelId)?.elevation?.base : undefined;
  return Number.isFinite(base) ? base : null;
}

/**
 * The floor elevation of a region: its bottom when it has one; otherwise the elevation of the tile it is bound to (a pile, a
 * placed container); otherwise the floor of its level (the viewed level when it belongs to it, else its first level; the viewed
 * level when it has none); 0 without levels. Before 2026-11-25 an open region was always at 0, so on an upper floor every pile,
 * lever or trap stood under the floor above and no player could ever see it (Discord, Gack, levels).
 */
export function regionFloor(region) {
  const bottom = region?.elevation?.bottom;
  if ( Number.isFinite(bottom) ) return bottom;
  const scene = region?.parent;
  const flags = region?.flags?.[MODULE_ID];
  const tileId = flags?.pile?.tile ?? flags?.tile;
  const tileElevation = tileId ? scene?.tiles?.get?.(tileId)?.elevation : undefined;
  if ( Number.isFinite(tileElevation) ) return tileElevation;
  const view = globalThis.canvas?.level ?? null;
  const levels = region?.levels;
  let levelId = view?.id ?? null;
  if ( levels?.size && !(levelId && levels.has(levelId)) ) levelId = levels.first?.() ?? [...levels][0];
  return levelBase(scene, levelId) ?? 0;
}

/**
 * Does a tile above this point hide it? A roof (tile higher than the object, displayed on this client, not faded
 * because a token is under it) whose image is opaque at that spot.
 */
export function roofOver(point, elevation=0) {
  for ( const tile of canvas.tiles?.placeables ?? [] ) {
    const mesh = tile.mesh;
    if ( !mesh || mesh.destroyed || !mesh.visible || tile.occluded ) continue;
    if ( !(tile.document.elevation > elevation) ) continue;
    if ( mesh.containsCanvasPoint(point) ) return true;
  }
  return false;
}

/**
 * Is this point (at this elevation) seen by this client? The core's test only counts if the scene has token vision: without
 * it no vision source is active and the core answers `game.user.isGM` (visibility.mjs:846), so "no" to every player
 * (issue #30). The roof counts in both cases.
 */
export function pointSeen(point, elevation=0) {
  if ( game.user.isGM ) return true;
  if ( canvas.visibility?.tokenVision
    && !canvas.visibility.testVisibility({ x: point.x, y: point.y, elevation }, { tolerance: 0 }) ) return false;
  return !roofOver(point, elevation);
}

/** Is at least one square of this region seen by this client? (square centres, at most 400 tries) */
export function regionSeen(region) {
  if ( game.user.isGM ) return true;
  const bounds = region?.object?.bounds ?? region?.bounds;
  const tree = region?.polygonTree;
  if ( !bounds || !tree ) return false;
  const step = canvas.grid.size;
  const elevation = regionFloor(region);
  let tries = 0;
  for ( let y = bounds.y + (step / 2); y < bounds.bottom; y += step ) {
    for ( let x = bounds.x + (step / 2); x < bounds.right; x += step ) {
      if ( ++tries > 400 ) return false;
      const point = { x, y };
      if ( tree.testPoint(point) && pointSeen(point, elevation) ) return true;
    }
  }
  // A region smaller than a square: its centre.
  const center = { x: bounds.x + (bounds.width / 2), y: bounds.y + (bounds.height / 2) };
  return tree.testPoint(center) && pointSeen(center, elevation);
}

/**
 * Is a trap spot (region, tile, token) seen by this client? A token: its core visibility; a tile: its
 * centre or one of its corners (drawn in a little); a region: `regionSeen`.
 */
export function placeSeen(doc) {
  if ( game.user.isGM ) return true;
  if ( doc.documentName === "Token" ) return !!doc.object?.visible;
  if ( doc.documentName === "Tile" ) {
    const b = doc.object?.bounds;
    if ( !doc.object?.visible || !b ) return false;
    const ix = Math.min(b.width / 4, canvas.grid.size / 4), iy = Math.min(b.height / 4, canvas.grid.size / 4);
    const points = [{ x: b.x + (b.width / 2), y: b.y + (b.height / 2) }, { x: b.x + ix, y: b.y + iy }, { x: b.right - ix, y: b.y + iy },
      { x: b.x + ix, y: b.bottom - iy }, { x: b.right - ix, y: b.bottom - iy }];
    return points.some(p => pointSeen(p, doc.elevation ?? 0));
  }
  return regionSeen(doc);
}

/** Is a door seen by this client? The test of its icon in the core (door-control.mjs:111). */
export function doorSeen(wall) {
  if ( game.user.isGM ) return true;
  const control = wall.object?.doorControl;
  return control ? !!control.isVisible : false;
}
