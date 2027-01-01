/**
 * Lot 5b (TRP-48): the GM's own entries in the Core's menu of a square (`groundMenu`) and of a door (`doorMenu`), with or
 * without a token in hand (Core #470: with no token in hand the Core sends `token: null`; an empty menu opens nothing).
 * - With no token in hand, what runtime/pointer.mjs gives only with one: the GM's entries of each trap with an element under the point
 *   (« Settings » reopens its window) and of the container there.
 * - With or without a token: on a container or a door that carries no trap, « Trap this chest / door » (TRP-110); never on a ground pile
 *   (OBJ-50). No entry creates anything on an empty square (TRP-164).
 * A second listener on these hooks (the router takes several): pointer.mjs does not grow. Players see nothing new.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { route } from "./router.mjs";
import { GROUND_MENU_HOOK, DOOR_MENU_HOOK } from "../adapter/engine.mjs";
import { trapsUnder, containerUnder } from "../adapter/trap-place.mjs";
import { isDoorWall } from "../adapter/trapped.mjs";
import { carriesTrap, newTrapRefusal } from "../core/trap-carrier.mjs";
import { trapMenuEntry } from "../core/trap-menu-entry.mjs";
import { isPileRegion } from "../adapter/drop.mjs";
import { gmTrapEntries } from "./traps.mjs";
import { containerEntries } from "./thing-entries.mjs";
import { createAndOpen } from "./trap-gesture.mjs";
import { orphanEntries } from "./trap-copies.mjs";

/** « Trap this chest », for the GM, on a container that carries no trap (never a ground pile). */
export function trapChestEntries(chest) {
  if ( !game.user.isGM || newTrapRefusal({ trap: chest._source.system?.trap, pile: isPileRegion(chest.region) }) ) return [];
  return [trapMenuEntry({ icon: "fa-solid fa-burst", label: loc("PlaceMenu.TrapChest"), run: () => createAndOpen({ carrier: chest }) })];
}

/** `groundMenu`: the GM's entries of the square. With a token in hand, runtime/pointer.mjs already gives the traps' and container's. */
function onPlaceMenu(entries, { token, point }={}) {
  if ( !game.user.isGM || !point || !canvas.scene ) return;
  const chest = containerUnder(point);
  if ( !token ) {
    for ( const h of trapsUnder(point) ) entries.push(...gmTrapEntries(h));
    if ( chest ) entries.push(...containerEntries(chest, null));
  }
  entries.push(...orphanEntries(canvas.scene, point));   // lot 5d: the copy of a trap token whose converted trap was deleted
  if ( chest ) entries.push(...trapChestEntries(chest));
}

/** `doorMenu`: « Trap this door » when it carries no trap (one that does shows its trap's entries, runtime/traps.mjs). */
function onDoorPlaceMenu(entries, { wall }={}) {
  const door = wall?.document ?? wall;
  if ( !game.user.isGM || !isDoorWall(door) || carriesTrap(door.getFlag(MODULE_ID, "trap")) ) return;
  entries.push(trapMenuEntry({ icon: "fa-solid fa-burst", label: loc("PlaceMenu.TrapDoor"), run: () => createAndOpen({ carrier: door }) }));
}

export function registerPlaceMenu() {
  route(GROUND_MENU_HOOK, "menu: the GM's square (trap, reopen)", onPlaceMenu);
  route(DOOR_MENU_HOOK, "menu: trap this door", onDoorPlaceMenu);
}
