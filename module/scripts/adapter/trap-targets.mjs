/**
 * Lot 4b (TRP-82): the targets of a container's or door's trap without an effect area — the opener alone (today's rule), or, with
 * `effectMode: "openerAround"`, the opener and every creature on the squares around them, worked out when the trap goes off, on the
 * opener's level. No region is placed in advance. Also the targets of every trap (moved out of runtime/traps.mjs): the creatures in its
 * effect area, or, without one, the opener's rule above.
 */
import { aroundOpener } from "../core/trap-layouts.mjs";
import { isTrapToken } from "./trapped.mjs";
import { engineObjectToken } from "./engine.mjs";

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

/**
 * Who a trap hits when it goes off: the creatures in its effect area (adapter/trapped.mjs `effectRegion`), or, without one, who set
 * it off (and their neighbours, as the trap says).
 * @param {object} h                     the trap's handle
 * @param {TokenDocument|null} triggerer
 * @returns {TokenDocument[]}
 */
export function trapTargets(h, triggerer) {
  const region = h.effectRegion ?? null;
  if ( region ) return tokensIn(region);
  return triggerer ? openerTargets(h, triggerer) : [];
}
