/**
 * Lot 4b (TRP-82): the targets of a container's or door's trap without an effect area — the opener alone (today's rule), or, with
 * `effectMode: "openerAround"`, the opener and every creature on the squares around them, worked out when the trap goes off, on the
 * opener's level. No region is placed in advance. Also the targets of every trap (moved out of runtime/traps.mjs): the creatures in its
 * effect area, or, without one, the opener's rule above.
 *
 * Set off from afar (owner 2026-12-21, « Autour du coffre »): with « the opener and their neighbours », a lever, a distant trigger or the
 * GM's « Fire » — nobody standing next to the object — hits the creatures around the OBJECT instead: its squares and the squares around
 * them, counted by the squares a creature stands on (the same rule as neighbours). Nobody there: the trap goes off on nobody.
 */
import { aroundOpener } from "../core/trap-layouts.mjs";
import { isTrapToken } from "./trapped.mjs";
import { engineObjectToken } from "./engine.mjs";
import { layAttackArea } from "./trap-attack-area.mjs";

/** A token's box in pixels, from its source (its size in squares). */
function box(token, size) {
  const s = token._source;
  return { id: token.id, x: s.x, y: s.y, width: s.width * size, height: s.height * size };
}

/**
 * On a hex grid a box is too wide (a hex's box overlaps the next row's): a neighbour has a hex that is one of the opener's, or next to
 * one of them, by the grid's own adjacency (review of lot 4b, point 7).
 */
function hexNeighbours(opener, others, grid) {
  // Flat offsets: the core gives 3D ones (`k`, the height); squares ignore height today, so hexes do too (second review, D).
  const flat = t => t.getOccupiedGridSpaceOffsets().map(({ i, j }) => ({ i, j }));
  const mine = flat(opener);
  const touches = o => mine.some(m => ((m.i === o.i) && (m.j === o.j)) || grid.testAdjacency(m, o));
  return [opener, ...others.filter(t => flat(t).some(touches))];
}

/**
 * Who a trap without an effect area hits.
 * @param {object} h  the trap's handle (adapter/trapped.mjs)
 * @param {TokenDocument} opener
 * @returns {TokenDocument[]}
 */
export function openerTargets(h, opener) {
  if ( h.trap?.effectMode !== "openerAround" ) return [opener];
  const scene = opener.parent;
  const grid = scene.grid;
  const level = opener._source.level ?? null;
  const others = scene.tokens.filter(t => (t !== opener) && !isTrapToken(t) && !engineObjectToken(t) && ((t._source.level ?? null) === level));
  if ( grid.isHexagonal ) return hexNeighbours(opener, others, grid);
  const ids = aroundOpener(box(opener, grid.size), others.map(t => box(t, grid.size)), grid.size);
  return ids.map(id => scene.tokens.get(id)).filter(Boolean);
}

/** The creatures in an effect area: centre inside one of its polygons, on a level it covers; not an object (the trap token itself, a
 * spiritual weapon). */
function tokensIn(region) {
  const size = region.parent.grid.size;
  return region.parent.tokens.filter(t => {
    if ( isTrapToken(t) || engineObjectToken(t) ) return false;
    const c = { x: t._source.x + (t._source.width * size / 2), y: t._source.y + (t._source.height * size / 2) };
    if ( t._source.level && (typeof region.includedInLevel === "function") && !region.includedInLevel(t._source.level) ) return false;
    return region.polygonTree.testPoint(c);
  });
}

/** The object's box in pixels: a container's region, or a door's wall (no thickness: « around » takes both its sides). */
function objectBox(h) {
  if ( h.wall ) {
    const [x0, y0, x1, y1] = h.wall.c;
    return { id: null, x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
  }
  const b = h.region?.object?.bounds ?? h.region?.bounds;
  return b ? { id: null, x: b.x, y: b.y, width: b.width, height: b.height } : null;
}

/** The object's levels (a door's, a container region's); none means every level. */
const objectLevels = h => [...((h.wall ?? h.region)?._source?.levels ?? [])];

/** The creatures around the object (« Autour du coffre »), on its levels. */
export function aroundObject(h) {
  const scene = h.scene ?? h.wall?.parent ?? h.region?.parent;
  const boxOf = objectBox(h);
  if ( !scene || !boxOf ) return [];
  const size = scene.grid.size;
  const levels = objectLevels(h);
  const others = scene.tokens.filter(t => !isTrapToken(t) && !engineObjectToken(t)
    && (!levels.length || !t._source.level || levels.includes(t._source.level)));
  const ids = aroundOpener(boxOf, others.map(t => box(t, size)), size).slice(1);
  return ids.map(id => scene.tokens.get(id)).filter(Boolean);
}

/** Whether who set the trap off stands next to the object (one of the creatures around it). */
const nextToObject = (h, token) => aroundObject(h).includes(token);

/**
 * Who a trap hits when it goes off: the creatures in its effect area (adapter/trapped.mjs `effectRegion`), or, without one, who set
 * it off (and their neighbours, as the trap says).
 * @param {object} h                     the trap's handle
 * @param {TokenDocument|null} triggerer
 * @param {object} [options]
 * @param {boolean} [options.entered]  the triggerer stepped on the trigger. When the effect is that same area, it is struck even if the centre
 *   of its square lies outside (a circle covering less than half of the square, TRP-199). An effect area elsewhere keeps its own rule.
 * @returns {TokenDocument[]}
 */
export function trapTargets(h, triggerer, { entered=false }={}) {
  const region = h.effectRegion ?? null;
  if ( region ) {
    const inside = tokensIn(region);
    return (entered && triggerer && (region === h.triggerRegion) && !inside.includes(triggerer)) ? [triggerer, ...inside] : inside;
  }
  const attack = layAttackArea(h, triggerer);   // TRP-157
  if ( attack ) return attack.targets;
  if ( (h.trap?.effectMode === "openerAround") && (!triggerer || !nextToObject(h, triggerer)) ) return aroundObject(h);
  // « Only the opener » keeps today's rule even from a lever: the puller, wherever they stand.
  return triggerer ? openerTargets(h, triggerer) : [];
}
