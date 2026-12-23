/**
 * Mouse on the map (runtime/pointer.mjs): the tokens under the mouse, and whose click it is among them.
 *
 * A token is under the mouse when its own shape holds the point — the hexagon of a hex grid, as Foundry's hover reads it —, not its
 * rectangle, which reaches into the neighbouring hexes. Whose click: the Core answers for the point (`api.ui.clickAttackAt`, its §813)
 * with the token its click attack strikes there, so that both modules read one stack the same way.
 */
import { corpseToken, searchableCorpse } from "../adapter/dnd5e.mjs";
import { engineClickAttackAt } from "../adapter/engine.mjs";
import { merchantToken } from "../adapter/shop.mjs";
import { tokensAt, offered, seen } from "../adapter/under.mjs";
import { closedInCombat } from "./thing-entries.mjs";

/** Whose left press Foundry always keeps (OBJ-52): a player's own token, the one a GM has in hand. */
export const inHand = t => game.user.isGM ? !!t.controlled : t.document.isOwner;

/** A creature standing there: any token but a dead one lying on the ground (the Core's click never attacks the dead). */
export const standing = t => !corpseToken(t.document);

/**
 * The token of a merchant's double click, among the tokens under the mouse (adapter/under.mjs `tokensAt`, the top one first): one's own
 * first (a character standing on a corpse is dragged and selected as anywhere else), then a corpse, then the top one.
 */
export function tokenAt(under) {
  return under.find(inHand) ?? under.find(t => searchableCorpse(t.document)) ?? under[0] ?? null;
}

/**
 * What is under the mouse: the point of the scene, the tokens there, and whose click it is when the Core's click attack strikes one of
 * them. `enemy`: a living creature (owner, 2026-12-23) — the click and the cursor are that attack's, and what lies under it stays
 * within reach of the context menu and of its portraits. `stall`: a merchant whose shop can be visited — never attacked at its own
 * stall, whatever its disposition and whatever is drawn above or under it (pilot, same day): that click is kept from the Core. While
 * shops are closed (a combat), a merchant the Core strikes is an enemy like any other. `own` (OBJ-52): Foundry keeps the press — one
 * of the player's own tokens is there, any token for a GM. Asked of every token they see, before the filter of what they may point
 * at: with a tool that points at no token (the ruler) the press on one's own token is still Foundry's, not the chest's under it.
 */
export function underMouse(event) {
  const point = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
  const struck = engineClickAttackAt(point);
  const stall = !!struck && merchantToken(struck) && !closedInCombat("merchant");
  const there = tokensAt(point, seen);
  return { point, tokens: there.filter(offered), own: !!there.length && (game.user.isGM || there.some(inHand)), enemy: !!struck && !stall, stall };
}
