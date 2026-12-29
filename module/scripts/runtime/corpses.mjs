/**
 * Corpses (SPEC §3.1): opening and « Fouiller » button of the token HUD for the GM. Hover and click: runtime/pointer.mjs.
 */
import { route } from "./router.mjs";
import { openSource } from "./open.mjs";
import { searchableCorpse, actingToken } from "../adapter/dnd5e.mjs";
import { corpseSource } from "../adapter/sources.mjs";

/** Opens this corpse's search window for the acting token. */
export function openLoot(corpse, looter=actingToken()) {
  if ( !searchableCorpse(corpse) ) return null;
  return openSource(corpseSource(corpse), looter);
}

function onRenderTokenHUD(hud, html) {
  const tokenDoc = hud.document;
  if ( !game.user.isGM || !searchableCorpse(tokenDoc) ) return;
  const column = html.querySelector(".col.left");
  if ( !column || column.querySelector(".dlo-hud") ) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-icon dlo-hud";
  button.dataset.tooltip = game.i18n.localize("DLO.Hud.Search");
  button.innerHTML = `<i class="fa-solid fa-sack"></i>`;
  button.addEventListener("click", () => openLoot(tokenDoc));
  column.append(button);
}

export function registerCorpses() {
  route("renderTokenHUD", "Search button", onRenderTokenHUD);
}
