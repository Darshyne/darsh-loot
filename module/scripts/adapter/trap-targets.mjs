/**
 * Lot 4b (TRP-82): the targets of a container's or door's trap without an effect area — the opener alone (today's rule), or, with
 * `effectMode: "openerAround"`, the opener and every creature on the squares around them, worked out when the trap goes off, on the
 * opener's level. No region is placed in advance.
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
 * Who a trap without an effect area hits.
 * @param {object} h  the trap's handle (adapter/trapped.mjs)
 * @param {TokenDocument} opener
 * @returns {TokenDocument[]}
 */
export function openerTargets(h, opener) {
  if ( h.trap?.effectMode !== "openerAround" ) return [opener];
  const scene = opener.parent;
  const size = scene.grid.size;
  const level = opener._source.level ?? null;
  const others = scene.tokens.filter(t => (t !== opener) && !isTrapToken(t) && !engineObjectToken(t) && ((t._source.level ?? null) === level));
  const ids = aroundOpener(box(opener, size), others.map(t => box(t, size)), size);
  return ids.map(id => scene.tokens.get(id)).filter(Boolean);
}
