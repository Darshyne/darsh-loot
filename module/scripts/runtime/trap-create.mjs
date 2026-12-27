/**
 * Lot 3c (TRP-07, TRP-11, TRP-13, TRP-124): create a trap with its three elements, in one gesture, at the GM's. The gestures that call it
 * (drag a trap actor, a button, the right-click menu) are lot 5: here it is a ready function, exposed as `api.createTrap`.
 *
 * On a grid space:
 * - the **trigger**: a region of that one space;
 * - the **effect area**: that space and `n` spaces around it (world setting `trapArea`, or `area`), a region carrying the
 *   « DAS · Trap » behavior (the 0.17 format, unchanged: the behavior's region is the effect area, `triggerRegion` names the
 *   trigger). With n = 0 there is one region for both, trigger and effect area at once (no relay);
 * - the **origin**: a region of that one space too (`flags.darsh-loot.trapSource`), named as the behavior's `source.uuid`, and its
 *   image: a tile (the trap actor's image, else the core's trap icon) linked to that region (`flags.darsh-loot.tile`), which goes
 *   with it but may be moved alone (runtime/follow.mjs). The tile is born hidden, with the module's own memo of its first state
 *   (`concealedTile`, runtime/concealed-regions.mjs `syncTrapParts`): it shows once the origin is spotted. Never a token (TRP-13).
 * TRP-137: a **hazard** (`hazard: true`) is made as one from the start, in one write: one region — its area, the same spaces — with the
 * settings of core/hazards.mjs `toHazard` (seen by everyone, struck on entry and at turn start), no trigger, no origin and no image.
 * Everything goes to the given level (the viewed one by default); the tile stands on that level's floor. The trap is born hidden
 * (the schema's `hidden.enabled` starts true) and locked (no `linked` field written: absent reads as locked, lot 3b).
 * A trapped container or door (`carrier`) gets no effect area and no tile: it hits only whoever opens it (TRP-07).
 * Nothing already placed is touched (TRP-50, TRP-51, TRP-57).
 */
import { MODULE_ID, loc, setting } from "../shared.mjs";
import { operation } from "../adapter/ledger.mjs";
import { TRAP_ZONE } from "../adapter/trap-behavior.mjs";
import { CONTAINER_TYPE } from "../adapter/container-behavior.mjs";
import { isDoorWall } from "../adapter/trapped.mjs";
import { isPileRegion } from "../adapter/drop.mjs";
import { newTrapRefusal, carrierTrapFields, CARRIER_TRAP_MARKS } from "../core/trap-carrier.mjs";
import { levelBase } from "../adapter/sight.mjs";
import { pieceCss } from "../core/trap-draw.mjs";
import { toHazard } from "../core/hazards.mjs";
import { areaReach, squareArea, hexCubes, gridArea } from "../core/trap-shapes.mjs";

/** The origin's image when the trap has no actor, or an actor without its own image (a core icon). */
export const TRAP_ICON = "icons/svg/trap.svg";

/** What the undo of a failed creation deletes with: no trap-delete confirmation, no follow, nothing in the layer's undo history. */
const UNDO = () => ({ dloTrapDelete: true, dloNoFollow: true, isUndo: true });

/**
 * The creations stay out of the layer's undo history (`isUndo`, core client/documents/scene.mjs): a Ctrl+Z on the tiles layer would
 * delete the origin alone and leave the trap naming a missing tile. The whole trap is deleted through its own entry (lot 3a).
 * A new object each call: the core writes into the options it is given (`parent`), a frozen one throws.
 */
const CREATE = () => ({ keepId: true, isUndo: true });

/**
 * The trap actor (a document or a UUID), or null. Read with `fromUuid`: an actor of a compendium that is not loaded yet (lot 5 drags
 * one from the DMG) is only an index entry for `fromUuidSync`.
 */
async function actorOf(actor) {
  const doc = (typeof actor === "string") ? await fromUuid(actor) : actor;
  if ( actor && (doc?.documentName !== "Actor") ) throw new Error(loc("TrapCreate.NoActor"));
  return doc ?? null;
}

/**
 * The data of a trap's source region (TRP-124; also the conversion at « Save », runtime/trap-source-region.mjs): one space, purple, its
 * image linked. Seen by the GM on the regions layer only, like the other regions made here.
 */
export function sourceRegionData({ id, name, levels, shape, tile, hidden=false, elevation=null }) {
  return { _id: id, name: loc("TrapCreate.SourceName", { name }), color: pieceCss("origin"), levels, shapes: [shape], behaviors: [],
    ...(elevation ? { elevation } : {}), visibility: CONST.REGION_VISIBILITY.LAYER, hidden,
    flags: { [MODULE_ID]: { createdTrap: true, trapSource: true, tile } } };
}

/** The shape of the one space under this point. */
export const spaceAt = (scene, point) => areaShape(scene, placeOf(scene, { point }), 0);

/** The trigger's space: its offset and the centre of what the trap is drawn on (the space's centre; on a gridless map, the point). */
function placeOf(scene, { point, cell }) {
  const grid = scene.grid;
  if ( !point && !cell ) throw new Error(loc("TrapCreate.NoPlace"));
  const offset = cell ? { i: cell.i, j: cell.j } : grid.getOffset(point);
  const center = (grid.isGridless && point) ? { x: Math.round(point.x), y: Math.round(point.y) } : grid.getCenterPoint(offset);
  return { offset, center };
}

/** The shape of `n` spaces around the trigger's space: a square (square grid, gridless) or the hexes within `n` steps. */
function areaShape(scene, { offset, center }, n) {
  const grid = scene.grid;
  if ( grid.isHexagonal ) return gridArea(hexCubes(grid.getCube(offset), n).map(cube => grid.cubeToOffset(cube)));
  return squareArea(center, n, grid.size);
}

/**
 * The level to create on: the given one (it must be the scene's), else the viewed one when the scene is viewed, else the scene's only
 * level. A scene with several levels and none of these is refused: a square does not say which floor it is on.
 */
function levelOf(scene, level) {
  const levels = scene.levels;
  let id = level || ((scene === canvas?.scene) ? (canvas.level?.id ?? null) : null);
  if ( !id && (levels?.size === 1) ) id = [...levels.keys()][0];
  if ( id && levels?.get && !levels.get(id) ) throw new Error(loc("TrapCreate.NoLevel"));
  if ( !id && (levels?.size > 1) ) throw new Error(loc("TrapCreate.WhichLevel"));
  return id || null;
}

/**
 * The documents to create, with their ids chosen here so that the behavior can name its trigger and its origin in the same write.
 * @returns {{ tile: object, regions: object[], ids: { tile: string, trigger: string, effect: string, source: string } }}
 */
export function trapPlan(scene, { place, n, level, name, img, actor, system=null, outOfPlay=false }) {
  const ids = { tile: foundry.utils.randomID(), trigger: foundry.utils.randomID(), source: foundry.utils.randomID() };
  ids.effect = n ? foundry.utils.randomID() : ids.trigger;
  const uuid = (kind, id) => `${scene.uuid}.${kind}.${id}`;
  const levels = level ? [level] : [];
  const grid = scene.grid;
  const tile = {
    _id: ids.tile, texture: { src: img, anchorX: 0.5, anchorY: 0.5 }, x: Math.round(place.center.x), y: Math.round(place.center.y),
    width: grid.sizeX ?? grid.size, height: grid.sizeY ?? grid.size, elevation: levelBase(scene, level) ?? 0, levels,
    // Hidden until the origin is spotted, with the memo `syncTrapParts` restores from (its first state: shown). `trapOrigin`: made
    // here, so it never shows while its origin is unspotted, nor once it is no longer an origin (adapter/trap-origin.mjs).
    hidden: true, flags: { [MODULE_ID]: { concealedTile: false, trapOrigin: true } }
  };
  // Lot 5: `system` adds settings (a prototype token's, core/trap-draft.mjs `prototypeSystem`); the trap's own links always win.
  const own = { label: name, actor: actor?.uuid ?? null, triggerRegion: n ? uuid("Region", ids.trigger) : null, source: { uuid: uuid("Region", ids.source) } };
  const extra = foundry.utils.deepClone(system ?? {});
  // TRP-136: a new trap's origin is found with its trigger, unless the settings given say how it is found.
  const likeTrigger = extra.source?.likeTrigger ?? !extra.source?.hidden;
  const behavior = { name, type: TRAP_ZONE, system: { ...extra, ...own, source: { ...(extra.source ?? {}), ...own.source, likeTrigger } } };
  const region = (id, regionName, color, shape, behaviors) => ({ _id: id, name: regionName, color, levels, shapes: [shape], behaviors,
    // Seen by the GM on the regions layer only: players see the red outline once spotted (runtime/highlight.mjs).
    visibility: CONST.REGION_VISIBILITY.LAYER,
    // Lot 5 (TRP-42): a gesture's trap is born out of play (its regions hidden, adapter/trapped.mjs `trapMasked`) until « Save ».
    hidden: outOfPlay === true,
    // Made here: hides no tile anchored on its square (adapter/trap-origin.mjs `regionOwnTiles`).
    flags: { [MODULE_ID]: { createdTrap: true } } });
  const trigger = region(ids.trigger, loc("TrapCreate.TriggerName", { name }), pieceCss("trigger"), areaShape(scene, place, 0), n ? [] : [behavior]);
  const regions = n ? [trigger, region(ids.effect, loc("TrapCreate.EffectName", { name }), pieceCss("area"), areaShape(scene, place, n), [behavior])] : [trigger];
  regions.push(sourceRegionData({ id: ids.source, name, levels, shape: areaShape(scene, place, 0), tile: ids.tile, hidden: outOfPlay === true }));
  return { tile, regions, ids };
}

/** The layout a new hazard's area has, by its reach (core/trap-layouts.mjs): the trap window then knows the square it started from. */
const HAZARD_LAYOUTS = ["single", "area3", "area5"];

/**
 * TRP-137: the one region of a hazard, its behavior with it. `disarmable` and the other settings may come with `system`.
 * @returns {object}
 */
export function hazardPlan(scene, { place, n, level, name, actor, system=null, outOfPlay=false }) {
  const extra = foundry.utils.deepClone(system ?? {});
  const settings = { ...extra, label: name, actor: actor?.uuid ?? null };
  const { changes } = toHazard({}, { disarmable: extra.disarmable === true });
  for ( const [path, value] of Object.entries(changes) ) foundry.utils.setProperty(settings, path, value);
  const layout = { id: HAZARD_LAYOUTS[n], rotation: 0, length: null, anchor: { ...place.offset, rows: 1, cols: 1 } };
  return { _id: foundry.utils.randomID(), name, color: pieceCss("area"), levels: level ? [level] : [], shapes: [areaShape(scene, place, n)],
    behaviors: [{ name, type: TRAP_ZONE, system: settings }], visibility: CONST.REGION_VISIBILITY.LAYER, hidden: outOfPlay === true,
    flags: { [MODULE_ID]: { createdTrap: true, ...(scene.grid.isGridless ? {} : { layout }) } } };
}

/** Create a hazard: `createTrap`'s answer, its one region as both trigger and effect area. */
async function createHazard(scene, options) {
  const data = hazardPlan(scene, options);
  return operation({ label: loc("TrapCreate.LabelHazard", { name: options.name }), journal: false, secret: true }, async () => {
    const [region] = await scene.createEmbeddedDocuments("Region", [data], CREATE());
    return { kind: "zone", behavior: region.behaviors.find(b => b.type === TRAP_ZONE) ?? null, trigger: region, effect: region,
      origin: null, image: null };
  });
}

/**
 * A trapped container or door (core/trap-carrier.mjs): a new trap, born armed, hidden and locked with a clean state, and no effect area
 * (it hits whoever opens it). An object that already carries a trap, in any state, is refused (TRP-110): nothing already placed is overwritten. So is a ground pile (OBJ-50).
 */
async function trapCarrier(given, actor, outOfPlay=false) {
  const carrier = given?.document ?? given;   // a Wall placeable or its document
  const container = (carrier?.documentName === "RegionBehavior") && (carrier.type === CONTAINER_TYPE);
  if ( !container && !isDoorWall(carrier) ) throw new Error(loc("TrapCreate.NoCarrier"));
  const present = container ? carrier.system.trap : carrier.getFlag(MODULE_ID, "trap");
  const refusal = newTrapRefusal({ trap: present, pile: container && isPileRegion(carrier.region) });
  if ( refusal ) throw new Error(loc((refusal === "pile") ? "TrapCreate.Pile" : "TrapCreate.AlreadyTrapped"));
  const prefix = container ? "system.trap" : `flags.${MODULE_ID}.trap`;
  const marks = Object.fromEntries(CARRIER_TRAP_MARKS.map(k => [`flags.${MODULE_ID}.-=${k}`, null]));
  const before = carrierBefore(carrier, container);
  await carrier.update({ ...foundry.utils.flattenObject({ [prefix]: { ...carrierTrapFields(actor?.uuid ?? null, actor?.prototypeToken?.flags?.[MODULE_ID]?.trap),
    masked: outOfPlay === true } }), ...marks });
  return { kind: container ? "container" : "door", carrier, behavior: container ? carrier : null,
    trigger: container ? carrier.region : null, effect: null, origin: null, image: null, before };
}

/**
 * Lot 5 (TRP-42): what a container's or a door's trap fields were before `createTrap` wrote a new trap, as the updates that write
 * them back — cancelling the creation puts the object back as it was. A door's flag is first removed, then written whole (an update
 * would merge the old flag into the new one).
 * @returns {object[]}  updates to apply in order
 */
function carrierBefore(carrier, container) {
  const flags = carrier._source.flags?.[MODULE_ID] ?? {};
  const marks = Object.fromEntries(CARRIER_TRAP_MARKS.map(k => ((k in flags)
    ? [`flags.${MODULE_ID}.${k}`, foundry.utils.deepClone(flags[k])] : [`flags.${MODULE_ID}.-=${k}`, null])));
  if ( container ) return [{ "system.trap": foundry.utils.deepClone(carrier._source.system.trap), ...marks }];
  const updates = [{ [`flags.${MODULE_ID}.-=trap`]: null, ...marks }];
  if ( flags.trap ) updates.push({ [`flags.${MODULE_ID}.trap`]: foundry.utils.deepClone(flags.trap) });
  return updates;
}

/**
 * GM: create a trap. `point` (a canvas point in the trigger's space) or `cell` ({ i, j }: row, column; on a gridless scene the core's
 * offset is a pixel, so give a `point` there) places it; `carrier` (a container's behavior, a door's wall) traps that object instead.
 * A refusal (not the GM, no place, a scene of several levels with no level, an object already trapped…) is an Error with its reason.
 * @param {{ scene?: Scene, point?: {x: number, y: number}, cell?: {i: number, j: number}, level?: string|null,
 *   actor?: Actor|string|null, area?: "cell"|"one"|"two"|0|1|2, name?: string, img?: string,
 *   carrier?: RegionBehavior|WallDocument, system?: object, outOfPlay?: boolean, hazard?: boolean }} [options]  `hazard` (TRP-137): a
 *   hazard instead, one region alone (never on a `carrier`);  `system` (lot 5): settings added to a
 *   new zone's behavior; `outOfPlay` (lot 5, TRP-42): the trap is born out of play (zone: its regions hidden; door, container:
 *   `trap.masked`) — the GM's gestures make it so until the window's first « Save »
 * @returns {Promise<{ kind: "zone"|"container"|"door", behavior: RegionBehavior|null, trigger: RegionDocument|null,
 *   effect: RegionDocument|null, origin: RegionDocument|null, image: TileDocument|null, before?: object[] }>}  `origin`: the source
 *   region, `image`: its tile (TRP-124); `before` (container, door): the updates that
 *   put the object's former trap back (lot 5, TRP-42)
 */
export async function createTrap({ scene, point, cell, level, actor=null, area, name, img, carrier, system=null, outOfPlay=false, hazard=false }={}) {
  if ( !game.user.isGM ) throw new Error(loc("TrapCreate.GmOnly"));
  const actorDoc = await actorOf(actor);
  if ( carrier ) return trapCarrier(carrier, actorDoc, outOfPlay);
  scene ??= canvas?.scene;
  if ( !scene ) throw new Error(loc("TrapCreate.NoPlace"));
  const n = areaReach(area ?? setting("trapArea"));
  name ||= actorDoc?.name || loc(hazard ? "TrapCreate.DefaultHazard" : "TrapCreate.DefaultName");
  const where = { place: placeOf(scene, { point, cell }), n, level: levelOf(scene, level), name, actor: actorDoc, system, outOfPlay };
  if ( hazard ) return createHazard(scene, where);
  const own = actorDoc?.img && (actorDoc.img !== CONST.DEFAULT_TOKEN) ? actorDoc.img : null;
  const plan = trapPlan(scene, { ...where, img: img || own || TRAP_ICON });
  return operation({ label: loc("TrapCreate.Label", { name }), journal: false, secret: true }, async op => {
    const [tile] = await scene.createEmbeddedDocuments("Tile", [plan.tile], CREATE());
    op.did(loc("TrapCreate.DidOrigin"), () => scene.deleteEmbeddedDocuments("Tile", [tile.id], UNDO()));
    const regions = await scene.createEmbeddedDocuments("Region", plan.regions, CREATE());
    op.did(loc("TrapCreate.DidRegions"), () => scene.deleteEmbeddedDocuments("Region", regions.map(r => r.id), UNDO()));
    const effect = scene.regions.get(plan.ids.effect);
    return { kind: "zone", behavior: effect?.behaviors.find(b => b.type === TRAP_ZONE) ?? null,
      trigger: scene.regions.get(plan.ids.trigger) ?? null, effect: effect ?? null,
      origin: scene.regions.get(plan.ids.source) ?? null, image: tile };
  });
}
