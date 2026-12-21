/**
 * Lot 3c (TRP-07, TRP-11, TRP-13): create a trap with its three elements, in one gesture, at the GM's. The gestures that call it
 * (drag a trap actor, a button, the right-click menu) are lot 5: here it is a ready function, exposed as `api.createTrap`.
 *
 * On a grid space:
 * - the **trigger**: a region of that one space;
 * - the **effect area**: that space and `n` spaces around it (world setting `trapArea`, or `area`), a region carrying the
 *   « DAS · Trap » behavior (the 0.17 format, unchanged: the behavior's region is the effect area, `triggerRegion` names the
 *   trigger). With n = 0 there is one region only, trigger and effect area at once (no relay);
 * - the **origin**: a tile on that space (the trap actor's image, else the core's trap icon), named as the behavior's
 *   `source.uuid`. It is born hidden, with the module's own memo of its first state (`concealedTile`, runtime/hidden.mjs
 *   `syncTrapParts`): it shows once the origin is spotted. Never a token (TRP-13).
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
import { levelBase } from "../adapter/sight.mjs";
import { areaReach, squareArea, hexCubes, gridArea } from "../core/trap-shapes.mjs";

/** The origin's image when the trap has no actor, or an actor without its own image (a core icon). */
export const TRAP_ICON = "icons/svg/trap.svg";

/** What the undo of a failed creation deletes with: no trap-delete confirmation, no follow. */
const UNDO = Object.freeze({ dloTrapDelete: true, dloNoFollow: true });

/** The actor's UUID and the actor itself (a document or a UUID), or nulls. */
function actorOf(actor) {
  const doc = (typeof actor === "string") ? fromUuidSync(actor, { strict: false }) : actor;
  if ( actor && (doc?.documentName !== "Actor") ) throw new Error(loc("TrapCreate.NoActor"));
  return doc ?? null;
}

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

/** The level to create on: the given one (it must be the scene's), else the viewed one when the scene is viewed, else none. */
function levelOf(scene, level) {
  const id = (level !== undefined) ? level : ((scene === canvas?.scene) ? (canvas.level?.id ?? null) : null);
  if ( id && scene.levels?.get && !scene.levels.get(id) ) throw new Error(loc("TrapCreate.NoLevel"));
  return id || null;
}

/**
 * The documents to create, with their ids chosen here so that the behavior can name its trigger and its origin in the same write.
 * @returns {{ tile: object, regions: object[], ids: { tile: string, trigger: string, effect: string } }}
 */
export function trapPlan(scene, { place, n, level, name, img, actor }) {
  const ids = { tile: foundry.utils.randomID(), trigger: foundry.utils.randomID() };
  ids.effect = n ? foundry.utils.randomID() : ids.trigger;
  const uuid = (kind, id) => `${scene.uuid}.${kind}.${id}`;
  const levels = level ? [level] : [];
  const grid = scene.grid;
  const tile = {
    _id: ids.tile, texture: { src: img, anchorX: 0.5, anchorY: 0.5 }, x: Math.round(place.center.x), y: Math.round(place.center.y),
    width: grid.sizeX ?? grid.size, height: grid.sizeY ?? grid.size, elevation: levelBase(scene, level) ?? 0, levels,
    // Hidden until the origin is spotted, with the memo `syncTrapParts` restores from (its first state: shown).
    hidden: true, flags: { [MODULE_ID]: { concealedTile: false } }
  };
  const behavior = { name, type: TRAP_ZONE,
    system: { label: name, actor: actor?.uuid ?? null, triggerRegion: n ? uuid("Region", ids.trigger) : null, source: { uuid: uuid("Tile", ids.tile) } } };
  const region = (id, regionName, color, shape, behaviors) => ({ _id: id, name: regionName, color, levels, shapes: [shape], behaviors,
    // Seen by the GM on the regions layer only: players see the red outline once spotted (runtime/highlight.mjs).
    visibility: CONST.REGION_VISIBILITY.LAYER });
  const trigger = region(ids.trigger, loc("TrapCreate.TriggerName", { name }), "#e0312b", areaShape(scene, place, 0), n ? [] : [behavior]);
  const regions = n ? [trigger, region(ids.effect, loc("TrapCreate.EffectName", { name }), "#f08c2b", areaShape(scene, place, n), [behavior])] : [trigger];
  return { tile, regions, ids };
}

/** A trapped container or door: its trap switched on with this actor, no effect area (it hits whoever opens it). */
async function trapCarrier(given, actor) {
  const carrier = given?.document ?? given;   // a Wall placeable or its document
  const fields = { enabled: true, actor: actor?.uuid ?? null, effectRegion: null };
  if ( (carrier?.documentName === "RegionBehavior") && (carrier.type === CONTAINER_TYPE) ) {
    await carrier.update(Object.fromEntries(Object.entries(fields).map(([k, v]) => [`system.trap.${k}`, v])));
    return { kind: "container", carrier, behavior: carrier, trigger: carrier.region, effect: null, origin: null };
  }
  if ( isDoorWall(carrier) ) {
    await carrier.update(Object.fromEntries(Object.entries(fields).map(([k, v]) => [`flags.${MODULE_ID}.trap.${k}`, v])));
    return { kind: "door", carrier, behavior: null, trigger: null, effect: null, origin: null };
  }
  throw new Error(loc("TrapCreate.NoCarrier"));
}

/**
 * GM: create a trap. `point` (a canvas point in the trigger's space) or `cell` ({ i, j }) places it; `carrier` (a container's
 * behavior, a door's wall) traps that object instead.
 * @param {{ scene?: Scene, point?: {x: number, y: number}, cell?: {i: number, j: number}, level?: string|null,
 *   actor?: Actor|string|null, area?: "cell"|"one"|"two"|0|1|2, name?: string, img?: string,
 *   carrier?: RegionBehavior|WallDocument }} [options]
 * @returns {Promise<{ kind: "zone"|"container"|"door", behavior: RegionBehavior|null, trigger: RegionDocument|null,
 *   effect: RegionDocument|null, origin: TileDocument|null }>}
 */
export async function createTrap({ scene, point, cell, level, actor=null, area, name, img, carrier }={}) {
  if ( !game.user.isGM ) throw new Error(loc("TrapCreate.GmOnly"));
  const actorDoc = actorOf(actor);
  if ( carrier ) return trapCarrier(carrier, actorDoc);
  scene ??= canvas?.scene;
  if ( !scene ) throw new Error(loc("TrapCreate.NoPlace"));
  const n = areaReach(area ?? setting("trapArea"));
  name ||= actorDoc?.name || loc("TrapCreate.DefaultName");
  const own = actorDoc?.img && (actorDoc.img !== CONST.DEFAULT_TOKEN) ? actorDoc.img : null;
  const plan = trapPlan(scene, { place: placeOf(scene, { point, cell }), n, level: levelOf(scene, level), name, img: img || own || TRAP_ICON,
    actor: actorDoc });
  return operation({ label: loc("TrapCreate.Label", { name }), journal: false }, async op => {
    const [tile] = await scene.createEmbeddedDocuments("Tile", [plan.tile], { keepId: true });
    op.did(loc("TrapCreate.DidOrigin"), () => scene.deleteEmbeddedDocuments("Tile", [tile.id], UNDO));
    const regions = await scene.createEmbeddedDocuments("Region", plan.regions, { keepId: true });
    op.did(loc("TrapCreate.DidRegions"), () => scene.deleteEmbeddedDocuments("Region", regions.map(r => r.id), UNDO));
    const effect = scene.regions.get(plan.ids.effect);
    return { kind: "zone", behavior: effect?.behaviors.find(b => b.type === TRAP_ZONE) ?? null,
      trigger: scene.regions.get(plan.ids.trigger) ?? null, effect: effect ?? null, origin: tile };
  });
}
