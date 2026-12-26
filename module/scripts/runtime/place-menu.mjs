/**
 * Lot 5b (TRP-47, TRP-48): the GM's own entries in the Core's menu of a square (`groundMenu`) and of a door (`doorMenu`), with or
 * without a token in hand (Core #470: with no token in hand the Core sends `token: null`; an empty menu opens nothing).
 * - With no token in hand, what runtime/pointer.mjs gives only with one: the GM's entries of each trap with an element under the point
 *   (« Settings » reopens its window) and of the container there.
 * - With or without a token: on an empty square (no trap element, no container, on the viewed level) « Create a trap here », « Create
 *   a hazard here » (TRP-137) and « Create a chest here »; on a container or a door that carries no trap, « Trap this chest / door » (TRP-110); never on a ground pile (OBJ-50).
 * « Create … here » carry the Core's reserved `group: "create"` (TRP-115): shown only while its « Create on canvas » button is on.
 * A second listener on these hooks (the router takes several): pointer.mjs does not grow. Players see nothing new.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { GROUND_MENU_HOOK, DOOR_MENU_HOOK } from "../adapter/engine.mjs";
import { trapsUnder, containerUnder, occupiedAt } from "../adapter/trap-place.mjs";
import { isDoorWall } from "../adapter/trapped.mjs";
import { carriesTrap, newTrapRefusal } from "../core/trap-carrier.mjs";
import { createPlacedContainer, isPileRegion } from "../adapter/drop.mjs";
import { levelBase } from "../adapter/sight.mjs";
import { gmTrapEntries } from "./traps.mjs";
import { containerEntries } from "./thing-entries.mjs";
import { createAndOpen } from "./trap-gesture.mjs";
import { orphanEntries } from "./trap-copies.mjs";

/** The core's chest icon (by its path only). */
const CHEST_ICON = "icons/svg/chest.svg";

/** « Create a chest here »: an empty placed container on the square's centre, on the viewed level; its window opens. */
async function createChest(point) {
  const scene = canvas.scene;
  const grid = scene.grid;
  const center = grid.isGridless ? point : grid.getCenterPoint(grid.getOffset(point));
  const level = canvas.level?.id ?? null;
  const name = loc("PlaceMenu.ChestName");
  const region = await createPlacedContainer(scene, center, { img: CHEST_ICON, name }, { level, elevation: levelBase(scene, level) ?? 0 });
  log.info("place menu: chest created", region.uuid);
  ui.notifications.info(loc("PlaceMenu.ChestCreated"));
  region.behaviors.contents[0]?.sheet?.render(true);
  return region;
}

/** « Trap this chest », for the GM, on a container that carries no trap (never a ground pile). */
export function trapChestEntries(chest) {
  if ( !game.user.isGM || newTrapRefusal({ trap: chest._source.system?.trap, pile: isPileRegion(chest.region) }) ) return [];
  return [{ group: "trap", icon: "fa-solid fa-burst", label: loc("PlaceMenu.TrapChest"), run: () => createAndOpen({ carrier: chest }) }];
}

/** The entries that make something on this square, or trap its container (with or without a token in hand). */
function createEntries(point, chest) {
  if ( chest ) return trapChestEntries(chest);
  if ( occupiedAt(point) ) return [];
  return [
    { group: "create", icon: "fa-solid fa-burst", label: loc("PlaceMenu.CreateTrap"), run: () => createAndOpen({ point, level: canvas.level?.id ?? null, force: true }) },
    { group: "create", icon: "fa-solid fa-biohazard", label: loc("PlaceMenu.CreateHazard"), run: () => createAndOpen({ point, level: canvas.level?.id ?? null, force: true, hazard: true }) },
    { group: "create", icon: "fa-solid fa-box", label: loc("PlaceMenu.CreateChest"), run: () => createChest(point) }
  ];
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
  entries.push(...createEntries(point, chest));
}

/** `doorMenu`: « Trap this door » when it carries no trap (one that does shows its trap's entries, runtime/traps.mjs). */
function onDoorPlaceMenu(entries, { wall }={}) {
  const door = wall?.document ?? wall;
  if ( !game.user.isGM || !isDoorWall(door) || carriesTrap(door.getFlag(MODULE_ID, "trap")) ) return;
  entries.push({ group: "trap", icon: "fa-solid fa-burst", label: loc("PlaceMenu.TrapDoor"), run: () => createAndOpen({ carrier: door }) });
}

export function registerPlaceMenu() {
  route(GROUND_MENU_HOOK, "menu: the GM's square (create, reopen)", onPlaceMenu);
  route(DOOR_MENU_HOOK, "menu: trap this door", onDoorPlaceMenu);
}
