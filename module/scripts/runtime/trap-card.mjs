/**
 * TRP-171: on a player's client, the chat card of a trap is reduced (adapter/trap-card.mjs). Registered at « init »: the chat log is drawn
 * before « ready ». A card made before this version has no mark: it stays as it was.
 */
import { route } from "./router.mjs";
import { trapCardOf, reduceTrapCard } from "../adapter/trap-card.mjs";

function onRenderMessage(message, html) {
  if ( game.user.isGM ) return;
  const card = trapCardOf(message);
  if ( card ) reduceTrapCard(html, card);
}

export function registerTrapCardInit() {
  route("dnd5e.renderChatMessage", "trap: the players' card", onRenderMessage);
}
