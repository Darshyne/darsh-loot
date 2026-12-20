/**
 * Where the ambience image of an object lives (lot 2): `flags.darsh-loot.handout` `{ src, caption }` on the document that carries the
 * object — the region behavior of a container, a pile or a trap zone, the wall of a door, the token of a trap. One place to read for
 * every kind; never the picture of the tile, the token or the actor.
 */
import { MODULE_ID } from "../shared.mjs";
import { handoutMessage } from "../core/handout.mjs";
import { CONTAINER_TYPE } from "./container-behavior.mjs";
import { TRAP_ZONE, sceneTraps } from "./trap-behavior.mjs";
import { trapHandle } from "./trapped.mjs";

/** The form names of the two fields (apps/handout-fields.mjs). */
export const HANDOUT_PATH = `flags.${MODULE_ID}.handout`;

/** The ambience image of this document, or null when it has none. */
export const handoutOf = doc => handoutMessage(doc?.getFlag?.(MODULE_ID, "handout"));

/** The GM's name for an object, to tell two images of one cell apart (never sent to players). */
export const handoutOwnerName = doc => doc?.system?.displayName || doc?.name || doc?.region?.name || "";

/** Is this point of the scene on this region, tile or token? Regions: only those of the viewed level. */
const onPlace = (place, point) => ((place.documentName === "Region") ? !!(place.viewed && place.polygonTree?.testPoint(point))
  : !!place.object?.bounds?.contains(point.x, point.y));

/**
 * The containers, piles and trap zones under this point that have an ambience image. A trap zone answers from its area, its trigger
 * and its source, like the GM's other trap entries (runtime/pointer.mjs).
 * @returns {RegionBehavior[]}
 */
export function handoutsAt(scene, point) {
  const found = new Set();
  for ( const region of scene?.regions ?? [] ) {
    const behaviors = region.behaviors.filter(b => !b.disabled && [CONTAINER_TYPE, TRAP_ZONE].includes(b.type) && handoutOf(b));
    if ( behaviors.length && onPlace(region, point) ) behaviors.forEach(b => found.add(b));
  }
  for ( const behavior of sceneTraps(scene) ) {
    if ( found.has(behavior) || !handoutOf(behavior) ) continue;
    const h = trapHandle(behavior);
    if ( h && [h.triggerRegion, h.source.doc, h.effectRegion].some(place => place && onPlace(place, point)) ) found.add(behavior);
  }
  return [...found];
}
