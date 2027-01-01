/**
 * « Search for traps » (TRP-114): the entry of every container and door in the Core's right-click menus, for the character in hand,
 * trapped or not, in combat too. The search itself is « Search the surroundings » narrowed to that object (runtime/hidden.mjs): one try per
 * character and trap for both, and nothing found is said the same way whatever the reason.
 */
import { loc, sceneSetting } from "../shared.mjs";
import { route } from "./router.mjs";
import { requestSearch } from "./hidden.mjs";
import { aimable, aimDistance } from "./search-aim.mjs";
import { canApproach, approachSource } from "./approach.mjs";
import { containerSource } from "../adapter/sources.mjs";
import { DOOR_MENU_HOOK } from "../adapter/engine.mjs";
import { trapMenuEntry } from "../core/trap-menu-entry.mjs";

/** A door as something to walk to: its distance and its box, in squares. */
function doorSource(wall) {
  const size = wall.parent.grid.size;
  const [ax, ay, bx, by] = wall.c;
  const box = { col: Math.min(ax, bx) / size, row: Math.min(ay, by) / size, w: Math.abs(bx - ax) / size, h: Math.abs(by - ay) / size };
  return { box: () => box, distance: token => aimDistance(wall, token) };
}

/** Walk there when out of reach (out of combat), then search this one object. */
export async function searchForTraps(doc, token) {
  const source = (doc.documentName === "Wall") ? doorSource(doc) : containerSource(doc);
  if ( source.distance(token) > sceneSetting("reach", token.parent) ) {
    if ( !canApproach() || !(await approachSource(source, token)) ) { ui.notifications.warn(loc("Refus.Loin")); return null; }
  }
  return requestSearch(token, { aim: doc });
}

/** The entry for this container or door, for the token in hand (none without one, nor where a search makes no sense). */
export function aimedSearchEntries(doc, token) {
  const searcher = token?.document ?? token;
  if ( !searcher?.actor || !aimable(doc) ) return [];
  return [trapMenuEntry({ icon: "fa-solid fa-magnifying-glass", label: loc("Hidden.SearchTraps"), run: () => searchForTraps(doc, searcher) })];
}

export function registerAimedSearch() {
  route(DOOR_MENU_HOOK, "menu: search a door for traps", (entries, { token, wall }={}) => entries.push(...aimedSearchEntries(wall?.document ?? wall, token)));
}
