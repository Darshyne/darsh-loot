/**
 * « Mark as trap (DAS) » / « Remove the trap mark » in the GM's right-click menu of the sidebars.
 * - An item (lot 5a, TRP-45): dropped on the canvas by the GM, it makes a trap (runtime/trap-drop.mjs), carried by an actor made once
 *   (adapter/trap-actor.mjs).
 * - An NPC (TRP-168): the « Trap » box of its prototype token; dropped by the GM, it places a trap token. An actor that is a trap by
 *   itself (creature type « Trap ») has nothing to mark; its mark is offered back only if its box was unticked. Tokens already placed
 *   do not change.
 * V14 core hooks `getItemContextOptions` / `getActorContextOptions` (client/applications/sidebar/document-directory.mjs:224): called
 * once, when the sidebar first renders — before `ready`, so they are routed at `init` (as runtime/shop.mjs does).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { isTrapActor } from "../adapter/trapped.mjs";
import { isTrapCreatureType } from "../core/traps.mjs";

const BOX = `prototypeToken.flags.${MODULE_ID}.trap.enabled`;

const ITEM = {
  documentName: "Item", of: id => game.items.get(id),
  markable: item => item.getFlag(MODULE_ID, "trap") !== true,
  unmarkable: item => item.getFlag(MODULE_ID, "trap") === true,
  write: (item, value) => (value ? item.setFlag(MODULE_ID, "trap", true) : item.unsetFlag(MODULE_ID, "trap")),
  unmarked: "TrapActor.Unmarked"
};

const ACTOR = {
  documentName: "Actor", of: id => game.actors.get(id),
  markable: actor => (actor.type === "npc") && !isTrapActor(actor),
  unmarkable: actor => (actor.type === "npc") && isTrapActor(actor) && !isTrapCreatureType(actor.system.details?.type),
  write: (actor, value) => actor.update({ [BOX]: value }),
  unmarked: "TrapActor.UnmarkedActor"
};

/** The two entries of one sidebar. */
export const markMenu = kind => (app, options) => {
  if ( app?.documentName && (app.documentName !== kind.documentName) ) return;
  const docOf = li => kind.of(li.closest("[data-entry-id]")?.dataset.entryId);
  const offered = test => li => { const doc = docOf(li); return game.user.isGM && !!doc && test(doc); };
  const mark = async (li, value) => {
    const doc = docOf(li);
    if ( !doc?.canUserModify(game.user, "update") ) return;
    await kind.write(doc, value);
    log.info(`trap mark: ${doc.uuid} ${value ? "marked" : "unmarked"}`);
    ui.notifications.info(loc(value ? "TrapActor.Marked" : kind.unmarked, { name: foundry.utils.escapeHTML(doc.name) }));
  };
  options.push({
    label: "DLO.TrapActor.Mark", icon: "<i class=\"fa-solid fa-burst\"></i>",
    visible: offered(kind.markable), onClick: (event, li) => mark(li, true)
  }, {
    label: "DLO.TrapActor.Unmark", icon: "<i class=\"fa-solid fa-burst\"></i>",
    visible: offered(kind.unmarkable), onClick: (event, li) => mark(li, false)
  });
};

export const MARKS = Object.freeze({ item: ITEM, actor: ACTOR });

export function registerTrapMark() {
  route("getItemContextOptions", "sidebar: mark an item as a trap", markMenu(ITEM));
  route("getActorContextOptions", "sidebar: mark an NPC as a trap", markMenu(ACTOR));
}
