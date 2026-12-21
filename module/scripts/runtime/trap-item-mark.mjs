/**
 * Lot 5a (TRP-45, decision 4): « Mark as trap (DAS) » / « Remove the trap mark » in the GM's right-click menu of an item in the items
 * sidebar. A marked item dropped on the canvas by the GM makes an image trap (runtime/trap-drop.mjs), carried by an actor made once
 * (adapter/trap-actor.mjs). V14 core hook `getItemContextOptions` (client/applications/sidebar/document-directory.mjs:224): called
 * once, when the sidebar first renders — before `ready`, so it is routed at `init` (as runtime/shop.mjs does for actors).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";

function itemMenu(app, options) {
  if ( app?.documentName && (app.documentName !== "Item") ) return;
  const itemOf = li => game.items.get(li.closest("[data-entry-id]")?.dataset.entryId);
  const marked = li => itemOf(li)?.getFlag(MODULE_ID, "trap") === true;
  const mark = async (li, value) => {
    const item = itemOf(li);
    if ( !item?.canUserModify(game.user, "update") ) return;
    await (value ? item.setFlag(MODULE_ID, "trap", true) : item.unsetFlag(MODULE_ID, "trap"));
    log.info(`trap mark: ${item.uuid} ${value ? "marked" : "unmarked"}`);
    ui.notifications.info(loc(value ? "TrapActor.Marked" : "TrapActor.Unmarked", { name: foundry.utils.escapeHTML(item.name) }));
  };
  options.push({
    label: "DLO.TrapActor.Mark", icon: "<i class=\"fa-solid fa-burst\"></i>",
    visible: li => game.user.isGM && !!itemOf(li) && !marked(li),
    onClick: (event, li) => mark(li, true)
  }, {
    label: "DLO.TrapActor.Unmark", icon: "<i class=\"fa-solid fa-burst\"></i>",
    visible: li => game.user.isGM && marked(li),
    onClick: (event, li) => mark(li, false)
  });
}

export function registerTrapItemMark() {
  route("getItemContextOptions", "sidebar: mark an item as a trap", itemMenu);
}
