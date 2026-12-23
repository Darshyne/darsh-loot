/**
 * Lot 5 (TRP-47, TRP-48, TRP-99): what stands on a square of the viewed scene, at its viewed level — the traps one of whose elements
 * (token, trigger, origin, effect area) is under a point, and the container there. Read by the GM's cell menu (reopen a trap, « Create a
 * trap here » only on an empty square) and by the creation gestures (a square already holding something asks first).
 * The viewed scene only: a region's `viewed` and a tile's levels are read against `canvas.level`.
 */
import { allTraps } from "./trapped.mjs";
import { sceneContainers } from "./container-behavior.mjs";
import { tokenHolds, regionUnder } from "./under.mjs";

/** Is this tile or token on the viewed level? A V14 token stands on one level (`level`, an id); a tile on a set (`levels`, none: every one). */
function onViewedLevel(doc) {
  if ( !canvas.level ) return true;
  if ( doc.documentName === "Token" ) return !doc.level || (doc.level === canvas.level.id);
  return !doc.levels?.size || doc.levels.has(canvas.level.id);
}

/** Is the point inside this element of the viewed scene (a region of the viewed level, a tile or a token drawn there: a token by its shape)? */
export function elementUnder(place, point) {
  if ( !place ) return false;
  if ( place.documentName === "Token" ) return onViewedLevel(place) && !!place.object && tokenHolds(place.object, point);
  if ( place.documentName === "Tile" ) return onViewedLevel(place) && !!place.object?.bounds?.contains(point.x, point.y);
  return regionUnder(place, point, { sight: false });
}

/**
 * The traps of the viewed scene with an element under this point (doors and containers apart: their object is their place).
 * @param {{x: number, y: number}} point
 * @returns {object[]}  trap handles (adapter/trapped.mjs `trapHandle`)
 */
export function trapsUnder(point) {
  const out = [];
  for ( const h of allTraps(canvas.scene) ) {
    if ( (h.kind === "door") || (h.kind === "container") ) continue;
    const places = [h.token, h.triggerRegion, h.source?.doc, h.effectRegion];
    if ( places.some(place => elementUnder(place, point)) ) out.push(h);
  }
  return out;
}

/** The container (« DAS · Container » behavior) under this point of the viewed scene, on the viewed level, or null. */
export function containerUnder(point) {
  const under = sceneContainers(canvas.scene).filter(b => regionUnder(b.region, point, { sight: false }));
  return under.sort((a, b) => area(a.region) - area(b.region))[0] ?? null;
}

const area = region => region.bounds.width * region.bounds.height;

/**
 * Why a new trap should not go on this square, or null when it is free: a trap element or a container stands there (TRP-99).
 * @returns {{ reason: "trap"|"container", name: string }|null}
 */
export function occupiedAt(point) {
  const trap = trapsUnder(point)[0];
  if ( trap ) return { reason: "trap", name: trap.doc?.name || trap.trap?.label || "" };
  const chest = containerUnder(point);
  if ( chest ) return { reason: "container", name: chest.region?.name || "" };
  return null;
}
