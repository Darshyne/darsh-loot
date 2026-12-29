/**
 * Mark of stolen objects on dnd5e sheets (SPEC §3.3): a mask next to the name, « Volé à … » on hover.
 * The inventory lines of dnd5e 6 carry `data-item-id` (templates/inventory/inventory.hbs:88). The hook
 * `renderActorSheetV2` is fired for every V2 actor sheet (hooks of the ApplicationV2 class chain).
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { route } from "./router.mjs";

function markStolen(sheet, html) {
  const actor = sheet.document;
  if ( !actor?.items ) return;
  for ( const item of actor.items ) {
    const stolen = item.getFlag(MODULE_ID, "stolen");
    if ( !stolen ) continue;
    const name = html.querySelector(`li.item[data-item-id="${item.id}"] .item-name`);
    if ( !name || name.querySelector(".dlo-stolen-mark") ) continue;
    const mark = document.createElement("i");
    mark.className = "fa-solid fa-mask dlo-stolen-mark";
    mark.dataset.tooltip = loc("Steal.StolenFrom", { name: foundry.utils.escapeHTML(stolen.from ?? "?") });
    name.append(mark);
  }
}

export function registerStolenMark() {
  route("renderActorSheetV2", "stolen item mark", markStolen);
}
