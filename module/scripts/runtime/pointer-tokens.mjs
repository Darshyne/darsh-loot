/**
 * Mouse on the map (runtime/pointer.mjs): the tokens under the mouse, and whose click it is among them.
 *
 * A token is under the mouse when its own shape holds the point — the hexagon of a hex grid, as Foundry's hover reads it —, not its
 * rectangle, which reaches into the neighbouring hexes. Whose click: the Core answers for the point (`api.ui.clickAttackAt`, its §813)
 * with the token its click attack strikes there, so that both modules read one stack the same way.
 */
import { searchableCorpse } from "../adapter/dnd5e.mjs";
import { engineClickAttackAt } from "../adapter/engine.mjs";
import { merchantToken } from "../adapter/shop.mjs";
import { closedInCombat } from "./thing-entries.mjs";

/** Whose left press Foundry always keeps (OBJ-52): a player's own token, the one a GM has in hand. */
export const inHand = t => game.user.isGM ? !!t.controlled : t.document.isOwner;

/** Does this token's shape hold that point of the scene? `hitArea` is in the token's own coordinates; a token not drawn yet has none. */
export const holds = (t, point) => (t.hitArea ? t.hitArea.contains(point.x - t.x, point.y - t.y) : t.bounds.contains(point.x, point.y));

/** Every visible token under this point of the scene. */
export function tokensAt(point) {
  return (canvas.tokens?.placeables ?? []).filter(t => t.visible && holds(t, point));
}

/**
 * The visible token under this point of the scene: one's own first (a character standing on a corpse is dragged and selected as anywhere
 * else), then a corpse. The point is tested rather than `canvas.tokens.hover`, which can stay on a token already left.
 */
export function tokenAt(point, under=tokensAt(point)) {
  return under.find(inHand) ?? under.find(t => searchableCorpse(t.document)) ?? under[0] ?? null;
}

/**
 * What is under the mouse: the point of the scene, the tokens there, and whose click it is when the Core's click attack strikes one of
 * them. `enemy`: a living creature (owner, 2026-12-23) — the click and the cursor are that attack's, and what lies under it stays
 * within reach of the context menu and of its portraits. `stall`: a merchant whose shop can be visited — never attacked at its own
 * stall, whatever its disposition and whatever is drawn above or under it (pilot, same day): that click is kept from the Core. While
 * shops are closed (a combat), a merchant the Core strikes is an enemy like any other.
 */
export function underMouse(event) {
  const point = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
  const struck = engineClickAttackAt(point);
  const stall = !!struck && merchantToken(struck) && !closedInCombat("merchant");
  return { point, tokens: tokensAt(point), enemy: !!struck && !stall, stall };
}
