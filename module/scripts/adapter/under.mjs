/**
 * « What is under this point of the scene »: the one reader of tokens and the one test of a region that every reader of Loot shares
 * (coherence audit of 2026-12-23, defects 3, 4, 5 and 7) — the cursor, the click, the menu's portraits, an item dropped on a token and
 * the GM's tools read the same shapes, the same filter and the same order.
 */
import { merchantToken } from "./shop.mjs";
import { pointSeen, regionFloor } from "./sight.mjs";

/** Does this token's shape hold that point of the scene? `hitArea` is in the token's own coordinates; a token not drawn yet has none. */
export const tokenHolds = (t, point) => (t.hitArea ? t.hitArea.contains(point.x - t.x, point.y - t.y) : !!t.bounds?.contains(point.x, point.y));

/**
 * A token this user sees and may point at — the Core's own test for its menu, its aim and its click attack: visible, drawn, interactive,
 * not of « secret » disposition. Both modules agree on what stands there: a dead creature of secret disposition is an empty square for
 * a player. A merchant keeps its click whatever its disposition (owner, 2026-12-23).
 */
// Foundry calls a token of secret disposition not interactive (Token#isInteractable): the merchant exception asks the layer instead.
export const offered = t => !!t.visible && !!t.renderable
  && (t.document.isSecret ? (!!t.layer?.active && !!merchantToken(t.document)) : !!t.interactive);

/**
 * The tokens under this point, the one Foundry draws on top first: its layer's own order (elevation, sort, then the later one of the
 * layer), which is the order of the Core's portraits.
 * @param {{x: number, y: number}} point
 * @param {(t: Token) => boolean} [keep]  who counts; by default the tokens this user sees and may point at (`offered`). `seen`: every
 *   token they see, whatever the chosen tool lets them point at — with the ruler Foundry calls every token not interactive
 * @returns {Token[]}
 */
export const seen = t => !!t.visible;
export function tokensAt(point, keep=offered) {
  return (canvas.tokens?.placeables ?? []).filter(t => keep(t) && tokenHolds(t, point)).reverse();
}

/**
 * Is this region under this point, for this user? A region of the viewed level whose shape holds the point and — for a player — a
 * point they see (fog, walls, roofs: adapter/sight.mjs; the GM sees everything). `sight: false`: the shape alone, for the GM's tools.
 */
export function regionUnder(region, point, { sight=true }={}) {
  if ( !region?.viewed || !region.polygonTree?.testPoint(point) ) return false;
  return !sight || pointSeen(point, regionFloor(region));
}
