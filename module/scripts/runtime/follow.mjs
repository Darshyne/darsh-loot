/**
 * The follow planner (lot 1a step 4, OBJ-13, OBJ-46): an image and the zone linked to it go together, both ways.
 * - Image → zone: moved, raised or sent to another level, the zone does the same; turned or resized, the zone turns or scales
 *   with it if it still fits its image — a zone the GM reshaped by hand only follows the move, and the GM is told.
 * - Zone → image: moved as a whole, raised or sent to another level, the image does the same. Turning or resizing a zone does not
 *   touch the image (a zone has no such gesture in V14).
 * The shift is noted in `preUpdate*` on the client that moves (it alone knows where the document was), carried by the update's
 * options to every client, and applied by the active GM only (several GMs: one write). Every write made to follow carries
 * `dloNoFollow`, so the other side does not answer it: no loop. No active GM: nothing follows.
 * Last section: a trap's token takes its zones along, a zone moves alone (lot 2 of 2027-01-01); a trap of zones only moves as one block (lot 3b).
 * TRP-125: the image of a trap's source region goes with its region, never the other way: moved by itself, it moves alone.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { fitsTile, shiftElevation, sameLevels } from "../core/tile-link.mjs";
import { tileBounds, tileTransform, transformShapes, shapesShift, elevationShift, floorShift, noteFollow, notedFollow } from "../core/shape-follow.mjs";
import { addEdge, trapEdges, groupFollow, alsoMoved, cutNames } from "../core/trap-group.mjs";
import { sceneTrapGroups } from "../adapter/trap-group.mjs";
import { isTrapToken, createdSource } from "../adapter/trapped.mjs";
import { CONTAINER_TYPE } from "../adapter/container-behavior.mjs";

/**
 * Options of a write made to follow: the hooks on the other side leave it alone (`dloNoFollow`), and it stays out of the layer's undo
 * history (`isUndo`: the core records an update of the current user unless it carries it, client/documents/scene.mjs
 * `_preUpdateDescendantDocuments`). Ctrl+Z then undoes the GM's own move, and that undo makes the rest follow back; a follow write in
 * the history would have been undone alone and noted as a new move (review of lot 3b, 2026-12-21).
 */
export const NO_FOLLOW = Object.freeze({ dloNoFollow: true, isUndo: true });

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

/** TRP-125: a source region's image, and nothing else's: what the GM does to it concerns it alone. */
function freeImage(tile) {
  const regions = linkedRegions(tile);
  return (regions.length > 0) && regions.every(createdSource);
}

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
  const levels = changedLevels(src, changes);
  if ( !TILE_KEYS.some(k => (k in changes) && (changes[k] !== src[k])) && !levels ) return;
  if ( freeImage(tile) ) {
    // Noted as a move of nothing: dragged with another trap's image, it is of the batch and is not moved a second time.
    noteFollow(options, FOLLOW_GROUP, tile.id, { uuid: tile.uuid, dx: 0, dy: 0, dz: 0, levels: null });
    return;
  }
  const before = tileState(src);
  if ( linkedRegions(tile).length ) noteFollow(options, FOLLOW_TILE, tile.id, before);
  const tr = tileTransform(before, tileState({ ...src, ...changes, texture: src.texture }));
  // Turned or resized: its anchor (the centre) moves without the image being moved — the rest of the trap stays (lot 3b review).
  const move = tr.reshaped ? { dx: 0, dy: 0 } : { dx: tr.dx, dy: tr.dy };
  noteGroup(tile, { ...move, dz: (changes.elevation ?? src.elevation ?? 0) - (src.elevation ?? 0), levels }, options);
}

/**
 * TRP-123 (owner, 2026-12-26): an ungrouped trap's elements move one by one — its origin too when that origin is the image its
 * trigger zone was made with (a trap made by the creation tool and not converted yet, TRP-130). The tile must be the origin of every trap it shares with the
 * region, all of them ungrouped. An image that is only a zone's picture (a slab's drawing) still goes with its zone, and a trapped
 * container is left alone: its zone and its image are the chest itself.
 */
function pairUngrouped(region, tile) {
  const { traps, index } = sceneTrapGroups(region.parent);
  const ofTile = new Set((index.get(tile.uuid) ?? []).filter(e => e.roles.includes("origin")).map(e => e.trap));
  const shared = (index.get(region.uuid) ?? []).filter(e => ofTile.has(e.trap)).map(e => traps.find(t => t.uuid === e.trap));
  return (shared.length > 0) && shared.every(t => t && (t.kind !== "container") && (t.linked === false));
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
export async function followTile(tile, changes, options, userId) {
  await followGroup(tile, options, userId);
  if ( !isActiveGM() || options?.dloNoFollow || freeImage(tile) ) return;
  const before = notedFollow(options, FOLLOW_TILE, tile.id);
  const levelsChanged = "levels" in changes;
  if ( !before && !levelsChanged ) return;
  const tr = before ? tileTransform(before, tileState(tile._source)) : null;
  const tileLevels = [...(tile._source.levels ?? [])];
  const updates = [], kept = [];
  for ( const region of linkedRegions(tile) ) {
    const { update, kept: handMade } = regionUpdate(region, before, tile, pairUngrouped(region, tile) ? null : tr);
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
  if ( options?.dloNoFollow ) return;
  const src = region._source;
  const shift = ("shapes" in changes) ? shapesShift(src.shapes, changes.shapes) : null;
  const dz = ("elevation" in changes) ? elevationShift(src.elevation, { ...src.elevation, ...changes.elevation }) : null;
  const move = { dx: shift?.dx ?? 0, dy: shift?.dy ?? 0, dz: dz ?? 0 };
  const image = linkedTile(region);
  const lift = (createdSource(region) && ("elevation" in changes))
    ? floorShift(src.elevation, { ...src.elevation, ...changes.elevation }, image?._source.elevation ?? 0) : move.dz;
  if ( (shift || lift) && image ) noteFollow(options, FOLLOW_REGION, region.id, { ...move, dz: lift });
  noteGroup(region, { ...move, levels: changedLevels(src, changes) }, options);
}

/** `updateRegion`, active GM: the image follows its zone (move, elevation, levels). */
export async function followRegion(region, changes, options, userId) {
  await followGroup(region, options, userId);
  if ( !isActiveGM() || options?.dloNoFollow ) return;
  const tile = linkedTile(region);
  if ( !tile ) return;
  const shift = pairUngrouped(region, tile) ? null : notedFollow(options, FOLLOW_REGION, region.id);
  const src = tile._source;
  const update = { _id: tile.id };
  if ( shift?.dx || shift?.dy ) Object.assign(update, { x: Math.round(src.x + shift.dx), y: Math.round(src.y + shift.dy) });
  if ( shift?.dz ) update.elevation = (src.elevation ?? 0) + shift.dz;
  const levels = [...(region._source.levels ?? [])];
  if ( ("levels" in changes) && !sameLevels(src.levels, levels) ) update.levels = levels;
  if ( Object.keys(update).length > 1 ) await region.parent.updateEmbeddedDocuments("Tile", [update], { ...NO_FOLLOW });
}

/* -------------------------------------------- */
/*  A grouped trap: what follows its leader     */
/* -------------------------------------------- */

/*
 * TRP-216, TRP-219: moving the leader of a grouped trap (its token, a trapped container, a trapped door's source) moves its zones by the
 * same amount, and their images with them; a zone moved, raised or sent to another level goes alone. TRP-221: in a trap of zones only,
 * moving one element moves the others (TRP-08), and sending one to another level takes the whole trap there, grouped or not (TRP-12).
 * A trapped door never moves: walls are not in the graph (core/trap-group.mjs `trapEdges`). The image ↔ zone pair itself stays the
 * job of the two sections above (they turn and scale a zone with its image); this section moves what lies beyond it, in one write per
 * kind of document. A trap token's own region is moved by the token (runtime/trap-tokens.mjs), never here.
 *
 * The batch: documents dragged together are noted under one id; the first `update…` of the batch on the active GM plans for all of
 * them, the others find the id done. Every document of the batch is left out of the writes, so each moves once.
 */
const FOLLOW_GROUP = `${MODULE_ID}FollowGroup`;
const FOLLOW_BATCH = `${MODULE_ID}FollowBatch`;
const doneBatches = [];

/** The image ↔ zone partners of a document: the writes the two sections above make. */
function directPartners(doc) {
  if ( doc?.documentName === "Region" ) return [linkedTile(doc)].filter(Boolean);
  if ( doc?.documentName === "Tile" ) return freeImage(doc) ? [] : linkedRegions(doc);
  return [];
}

/** The follow graphs of a scene: traps (all of them, or the grouped ones) and every image ↔ zone link. */
function followEdges(scene, onlyLinked) {
  const edges = trapEdges(sceneTrapGroups(scene).traps, { onlyLinked });
  for ( const region of scene.regions ) addEdge(edges, region.uuid, linkedTile(region)?.uuid);
  return edges;
}

/** Is this document, or its image ↔ zone partner, an element of a trap? */
function inTrapGroup(doc) {
  const { index } = sceneTrapGroups(doc.parent);
  return index.has(doc.uuid) || directPartners(doc).some(d => index.has(d.uuid));
}

/** `preUpdate…`: note a document of a trap that moves or changes level, beside the batch's other documents. */
function noteGroup(doc, move, options) {
  if ( !(move.dx || move.dy || move.dz || move.levels) || !doc.parent || !inTrapGroup(doc) ) return;
  options[FOLLOW_BATCH] ??= foundry.utils.randomID();
  noteFollow(options, FOLLOW_GROUP, doc.id, { uuid: doc.uuid, dx: move.dx ?? 0, dy: move.dy ?? 0, dz: move.dz ?? 0,
    levels: move.levels ?? null });
}

/** The new list of levels in `changes`, or null. */
const changedLevels = (src, changes) => (("levels" in changes) && !sameLevels(src.levels, changes.levels) ? [...(changes.levels ?? [])] : null);

/** `preUpdateToken`, on the client that moves the token: a trap token moved, raised or sent to another level. */
export function noteTokenChange(token, changes, options) {
  // Every token move passes here: only a trap token can carry a trap group (cheap test before the scene's trap index).
  if ( options?.dloNoFollow || !isTrapToken(token) ) return;
  const src = token._source;
  const d = k => ((k in changes) ? (Number(changes[k]) || 0) - (Number(src[k]) || 0) : 0);
  const level = (("level" in changes) && (changes.level !== src.level)) ? (changes.level ? [changes.level] : []) : null;
  noteGroup(token, { dx: d("x"), dy: d("y"), dz: d("elevation"), levels: level }, options);
}

/** One document's update when it follows by `dx`, `dy`, `dz` and, if given, onto `levels`. */
function followUpdate(doc, { dx, dy, dz, levels }) {
  const src = doc._source;
  const update = { _id: doc.id };
  if ( doc.documentName === "Region" ) {
    if ( dx || dy ) update.shapes = movedShapes(doc, dx, dy);
    if ( dz && (Number.isFinite(src.elevation?.bottom) || Number.isFinite(src.elevation?.top)) ) update.elevation = shiftElevation(src.elevation, dz);
    if ( levels && !sameLevels(src.levels, levels) ) update.levels = levels;
  } else {
    if ( dx || dy ) Object.assign(update, { x: Math.round(src.x + dx), y: Math.round(src.y + dy) });
    if ( dz ) update.elevation = (src.elevation ?? 0) + dz;
    if ( (doc.documentName === "Tile") && levels && !sameLevels(src.levels, levels) ) update.levels = levels;
    // A token stands on one level: it follows a group sent onto a single one.
    if ( (doc.documentName === "Token") && (levels?.length === 1) && (src.level !== levels[0]) ) update.level = levels[0];
  }
  return update;
}

/** What the batch's moves make follow (`groupFollow`), and what the GM moved (`own`: the batch and its image ↔ zone partners). */
function batchPlan(scene, moves) {
  const partners = moves.flatMap(m => directPartners(fromUuidSync(m.uuid, { strict: false })).map(d => d.uuid));
  const skip = new Set(partners);
  for ( const region of scene.regions ) if ( region.getFlag(MODULE_ID, "trapToken") ) skip.add(region.uuid);
  const plan = groupFollow(moves, { moveEdges: followEdges(scene, true), levelEdges: followEdges(scene, false), skip });
  return { plan, own: [...moves.map(m => m.uuid), ...partners] };
}

/**
 * TRP-96: the GM who made the gesture is told what followed outside the moved trap — other traps through a shared element, a container
 * whose image is the trap's origin, unlocked traps taken to another level. TRP-222: a shared zone alone is said as such. Once per batch; nothing when only the trap's own
 * elements followed. An undo is a gesture too: when it brings another trap back, the GM is told again.
 */
function tellAlsoMoved(scene, own, plan) {
  const containers = scene.regions.filter(r => r.behaviors.some(b => (b.type === CONTAINER_TYPE) && !b.disabled))
    .map(r => ({ uuid: r.uuid, name: r.behaviors.find(b => b.type === CONTAINER_TYPE).system.displayName || r.name }));
  const { whole, zones } = alsoMoved({ own, targets: [...plan.keys()], traps: sceneTrapGroups(scene).traps, containers, fallback: loc("TrapZone.ThisTrap") });
  for ( const [key, names] of [["TrapFollow.AlsoMoved", whole], ["TrapFollow.SharedZone", zones]] ) {
    if ( !names.length ) continue;
    const { shown, rest } = cutNames([...new Set(names)]);
    const list = rest ? loc("TrapFollow.AndMore", { names: shown.join(", "), count: rest }) : shown.join(", ");
    ui.notifications.info(loc(key, { names: list }));
  }
}

/**
 * `update…`: on the active GM, the rest of the trap follows the batch; on the client of the GM who made the gesture (`userId`), the
 * notification of TRP-96. The plan only reads the trap graph, so both find the same one; each client plans a batch once.
 */
export async function followGroup(doc, options, userId) {
  const batch = options?.[FOLLOW_BATCH];
  if ( options?.dloNoFollow || !batch || doneBatches.includes(batch) ) return;
  const writer = isActiveGM();
  const mover = game.user.isGM && (userId === game.user.id);
  if ( !writer && !mover ) return;
  doneBatches.push(batch);
  if ( doneBatches.length > 50 ) doneBatches.shift();
  const scene = doc.parent;
  const { plan, own } = batchPlan(scene, Object.values(options[FOLLOW_GROUP] ?? {}));
  if ( mover ) tellAlsoMoved(scene, own, plan);
  if ( !writer ) return;
  const byKind = {};
  for ( const [uuid, move] of plan ) {
    const target = fromUuidSync(uuid, { strict: false });
    if ( !["Region", "Tile", "Token"].includes(target?.documentName) || (target.parent !== scene) ) continue;
    const update = followUpdate(target, move);
    if ( Object.keys(update).length > 1 ) (byKind[target.documentName] ??= []).push(update);
  }
  for ( const [kind, updates] of Object.entries(byKind) ) await scene.updateEmbeddedDocuments(kind, updates, { ...NO_FOLLOW });
}
