/**
 * Lot 1b (OBJ-20, OBJ-23): the GM's two switches on one object, in the tile HUD beside « tile → zone »: its outline off or on
 * (« blends into the map »: the hover cursor and the highlight key still show it), and its shape — the rounded card or the image's
 * own outline. Stored on the tile (`flags.darsh-loot.outline: false`, `flags.darsh-loot.outlineShape`); absent = the default, so
 * nothing placed before lot 1b needs a migration.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { tileObject, tileSwitches } from "../adapter/object-look.mjs";
import { SHAPES } from "../core/object-look.mjs";
import { lookOf } from "./object-look.mjs";

function hudButton({ icon, tooltip, active, onClick }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `control-icon ${MODULE_ID}-look${active ? " active" : ""}`;
  button.dataset.tooltip = tooltip;
  button.setAttribute("aria-label", tooltip);
  button.innerHTML = `<i class="${icon}" inert></i>`;
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    onClick().catch(err => log.warn("object switch:", err.message));
  });
  return button;
}

/** Flip the outline of one object on or off. */
async function toggleOutline(tile) {
  const { outlineOff } = tileSwitches(tile);
  await tile.update(outlineOff ? { [`flags.${MODULE_ID}.-=outline`]: null } : { [`flags.${MODULE_ID}.outline`]: false });
}

/** Switch the shape of one object between the rounded card and the image's own outline. */
async function toggleShape(tile) {
  const current = lookOf(tile)?.shape;
  const next = (current === SHAPES.card) ? SHAPES.follow : SHAPES.card;
  await tile.update({ [`flags.${MODULE_ID}.outlineShape`]: next });
}

/** The two buttons of the tile HUD (GM, one of our objects). In V14, `html` is an HTMLElement. */
function onRenderTileHUD(hud, html) {
  if ( !game.user.isGM ) return;
  const tile = hud.document;
  if ( !tileObject(tile) ) return;
  const column = html.querySelector(".col.right");
  if ( !column || column.querySelector(`.${MODULE_ID}-look`) ) return;
  const { outlineOff } = tileSwitches(tile);
  const card = lookOf(tile)?.shape === SHAPES.card;
  column.append(
    hudButton({ icon: "fa-solid fa-border-none", active: outlineOff,
      tooltip: loc(outlineOff ? "ObjectLook.OutlineOn" : "ObjectLook.OutlineOff"),
      onClick: async () => { await toggleOutline(tile); hud.render(); } }),
    hudButton({ icon: card ? "fa-solid fa-vector-square" : "fa-solid fa-square", active: false,
      tooltip: loc(card ? "ObjectLook.ShapeFollow" : "ObjectLook.ShapeCard"),
      onClick: async () => { await toggleShape(tile); hud.render(); } })
  );
}

export function registerObjectSwitches() {
  route("renderTileHUD", "object look switches", onRenderTileHUD);
}
