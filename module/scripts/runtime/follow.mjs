/**
 * The follow planner (lot 1a step 4, OBJ-13, OBJ-46): an image and the zone linked to it go together, both ways.
 * - Image → zone: moved, raised or sent to another level, the zone does the same; turned or resized, the zone turns or scales
 *   with it if it still fits its image — a zone the GM reshaped by hand only follows the move, and the GM is told.
 * - Zone → image: moved as a whole, raised or sent to another level, the image does the same. Turning or resizing a zone does not
 *   touch the image (a zone has no such gesture in V14).
 * The shift is noted in `preUpdate*` on the client that moves (it alone knows where the document was), carried by the update's
 * options to every client, and applied by the active GM only (several GMs: one write). Every write made to follow carries
 * `dloNoFollow`, so the other side does not answer it: no loop. No active GM: nothing follows.
 * Lot 3b (trap lock) is meant to extend this same planner rather than add a second one.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { fitsTile, shiftElevation, sameLevels } from "../core/tile-link.mjs";
import { tileBounds, tileTransform, transformShapes, shapesShift, elevationShift, noteFollow, notedFollow } from "../core/shape-follow.mjs";

/** Options of a write made to follow: the hooks on the other side leave it alone. */
export const NO_FOLLOW = Object.freeze({ dloNoFollow: true });

/**
 * Where the noted state travels, inside the update's options, keyed by document id: the core hands the same options object to
 * every document of one batch update (client/data/client-backend.mjs `#preUpdateDocumentArray`), so two images dragged together
 * must not overwrite each other's note (pilot review of lot 1a, 2026-12-21).
 */
const FOLLOW_TILE = `${MODULE_ID}FollowTile`;
const FOLLOW_REGION = `${MODULE_ID}FollowRegion`;

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/** The id of the tile linked to a region: a ground pile's (§3.8), a placed chest's, or the tile the zone was made from. */
export const linkedTileId = region => region.getFlag(MODULE_ID, "pile")?.tile ?? region.getFlag(MODULE_ID, "tile") ?? null;

/** The regions linked to a tile. */
export const linkedRegions = tile => tile.parent?.regions.filter(r => linkedTileId(r) === tile.id) ?? [];

/** The tile linked to a region, or null. */
export function linkedTile(region) {
  const id = linkedTileId(region);
  return id ? (region.parent?.tiles.get(id) ?? null) : null;
}

/**
 * A region's shapes moved by `dx`, `dy` through the core's own shapes (`move`), so that every type follows: grid cells,
 * an emanation's base, a polygon's origin.
 */
export function movedShapes(region, dx, dy) {
  return region.shapes.map(shape => {
    const copy = shape.clone();
    const { x, y } = copy.origin;
    copy.move({ x: x + dx, y: y + dy });
    return copy.toObject();
  });
}

/** What the planner needs of a tile: its frame and its elevation. */
const tileState = src => ({
  x: src.x, y: src.y, width: src.width, height: src.height, rotation: src.rotation ?? 0, elevation: src.elevation ?? 0,
  anchorX: src.texture?.anchorX ?? 0.5, anchorY: src.texture?.anchorY ?? 0.5
});

const TILE_KEYS = ["x", "y", "elevation", "width", "height", "rotation"];

/* -------------------------------------------- */
/*  Image → zone                                */
/* -------------------------------------------- */

/** `preUpdateTile`, on the client that moves the tile: note where it was. */
export function noteTileChange(tile, changes, options) {
  if ( options?.dloNoFollow ) return;
  const src = tile._source;
  if ( !TILE_KEYS.some(k => (k in changes) && (changes[k] !== src[k])) ) return;
  if ( !linkedRegions(tile).length ) return;
  noteFollow(options, FOLLOW_TILE, tile.id, tileState(src));
}

/** One linked region's update after its tile changed; `kept`: the zone was reshaped by hand and did not turn or scale. */
function regionUpdate(region, before, tile, tr) {
  const src = region._source;
  const update = { _id: region.id };
  let kept = false;
  if ( tr ) {
    let shapes = null;
    if ( tr.reshaped ) {
      // Judged on the old image, before anything moved: a zone that no longer fits it only follows the move.
      shapes = fitsTile(region.bounds, tileBounds(before)) ? transformShapes(src.shapes.map(s => ({ ...s })), tr) : null;
      kept = !shapes;
    }
    if ( !shapes && (tr.dx || tr.dy) ) shapes = movedShapes(region, tr.dx, tr.dy);
    if ( shapes ) update.shapes = shapes;
    const dz = (tile._source.elevation ?? 0) - (before.elevation ?? 0);
    if ( dz && (Number.isFinite(src.elevation?.bottom) || Number.isFinite(src.elevation?.top)) ) {
      update.elevation = shiftElevation(src.elevation, dz);
    }
  }
  return { update, kept };
}

/** `updateTile`, active GM: the linked zones follow their image. */
export async function followTile(tile, changes, options) {
  if ( !isActiveGM() || options?.dloNoFollow ) return;
  const before = notedFollow(options, FOLLOW_TILE, tile.id);
  const levelsChanged = "levels" in changes;
  if ( !before && !levelsChanged ) return;
  const tr = before ? tileTransform(before, tileState(tile._source)) : null;
  const tileLevels = [...(tile._source.levels ?? [])];
  const updates = [], kept = [];
  for ( const region of linkedRegions(tile) ) {
    const { update, kept: handMade } = regionUpdate(region, before, tile, tr);
    if ( handMade ) kept.push(region.name);
    if ( levelsChanged && !sameLevels(region._source.levels, tileLevels) ) update.levels = tileLevels;
    if ( Object.keys(update).length > 1 ) updates.push(update);
  }
  if ( updates.length ) await tile.parent.updateEmbeddedDocuments("Region", updates, { ...NO_FOLLOW });
  if ( kept.length ) {
    log.info(`zones reshaped by hand follow the move only: ${kept.join(", ")}`);
    ui.notifications.info(loc("TileFollow.HandEdited", { names: kept.join(", ") }));
  }
}

/* -------------------------------------------- */
/*  Zone → image                                */
/* -------------------------------------------- */

/** `preUpdateRegion`, on the client that moves the zone: a move as a whole (shapes or elevation range) is noted. */
export function noteRegionChange(region, changes, options) {
  if ( options?.dloNoFollow || !linkedTileId(region) ) return;
  const src = region._source;
  const shift = ("shapes" in changes) ? shapesShift(src.shapes, changes.shapes) : null;
  const dz = ("elevation" in changes) ? elevationShift(src.elevation, { ...src.elevation, ...changes.elevation }) : null;
  if ( shift || dz ) noteFollow(options, FOLLOW_REGION, region.id, { dx: shift?.dx ?? 0, dy: shift?.dy ?? 0, dz: dz ?? 0 });
}

/** `updateRegion`, active GM: the image follows its zone (move, elevation, levels). */
export async function followRegion(region, changes, options) {
  if ( !isActiveGM() || options?.dloNoFollow ) return;
  const tile = linkedTile(region);
  if ( !tile ) return;
  const shift = notedFollow(options, FOLLOW_REGION, region.id);
  const src = tile._source;
  const update = { _id: tile.id };
  if ( shift?.dx || shift?.dy ) Object.assign(update, { x: Math.round(src.x + shift.dx), y: Math.round(src.y + shift.dy) });
  if ( shift?.dz ) update.elevation = (src.elevation ?? 0) + shift.dz;
  const levels = [...(region._source.levels ?? [])];
  if ( ("levels" in changes) && !sameLevels(src.levels, levels) ) update.levels = levels;
  if ( Object.keys(update).length > 1 ) await region.parent.updateEmbeddedDocuments("Tile", [update], { ...NO_FOLLOW });
}
