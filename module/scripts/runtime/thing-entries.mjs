/**
 * The right-click entries of one thing on the map: a container or a pile, a lever or a mechanism. Read by the menu of its square
 * (runtime/pointer.mjs, runtime/place-menu.mjs) and by its portrait under a token (runtime/point-targets.mjs, OBJ-54), so that both
 * offer the same. `token`: the character in hand, or null for the GM with no token in hand (the GM's own entries alone).
 */
import { setting, sceneSetting, loc } from "../shared.mjs";
import { visitSource } from "./open.mjs";
import { requestDisarm, gmTrapEntries } from "./traps.mjs";
import { canApproach, approachSource } from "./approach.mjs";
import { aimedSearchEntries } from "./aimed-search.mjs";
import { gmContainerEntries } from "./container-menu.mjs";
import { actuate, mechanismsOn, actuatedName, gmMechanismEntries } from "./mechanisms.mjs";
import { containerSource, leverSource } from "../adapter/sources.mjs";
import { trapHandle, disarmOffered, clickTrapsOn } from "../adapter/trapped.mjs";
import { behaviorConcealed } from "../adapter/hidden.mjs";
import { regionUnder } from "../adapter/under.mjs";
import { lootableInCombat } from "../core/combat-loot.mjs";
import { trapMenuEntry } from "../core/trap-menu-entry.mjs";

/** 0.25.0: during a combat, only the kinds `combatLoot` opens (corpses, containers); none when it is off. */
export const closedInCombat = kind => (game.combat?.started === true) && !lootableInCombat(setting("combatLoot"), kind);

/** Walks there first when out of reach. False: it did not get there. */
async function withinReach(source, looter) {
  return !canApproach() || (source.distance(looter) <= sceneSetting("reach", looter.parent)) || !!(await approachSource(source, looter));
}

/** A container's or a pile's entries: its spotted trap, « Search », « Search for traps », then the GM's own. */
export function containerEntries(behavior, token) {
  const trap = trapHandle(behavior);
  const gmEntries = gmContainerEntries(behavior);
  if ( !token?.actor ) return [...(trap ? gmTrapEntries(trap) : []), ...gmEntries];
  const looter = token.document ?? token;
  const aimed = aimedSearchEntries(behavior, token);   // TRP-114, in combat too, trapped or not
  if ( closedInCombat("container") ) return [...aimed, ...gmEntries];
  const entries = [];
  // 0.16.0: a chest whose trap is spotted is disarmed from here (one walks there first); not one the GM put out of play.
  if ( trap && disarmOffered(trap) ) entries.push(trapMenuEntry({ icon: "fa-solid fa-screwdriver-wrench", label: loc("TrappedTrap.Disarm"),
    run: async () => { await withinReach(containerSource(behavior), looter); await requestDisarm(trap, looter); } }));
  if ( trap ) entries.push(...gmTrapEntries(trap));   // 0.17.0
  // For the Core's unfolded stack (its setting `stackUnfold`, experimental): `primary` — what a left click on the chest's
  // or the pile's chip of the Core's unfolded stack does at once (its hook `pointTargets`); ignored everywhere else.
  entries.push({ group: "container", icon: "fa-solid fa-box-open", label: loc("Window.SearchContainer"), primary: true,
    run: () => visitSource(containerSource(behavior), token) });
  return [...entries, ...aimed, ...gmEntries];
}

/** A lever's or a mechanism's entries: « Use » for the character in hand, reset and settings for the GM; none when this user does not see it. */
export function mechanismEntries(region, token, point) {
  if ( (region.hidden && !game.user.isGM) || !regionUnder(region, point) ) return [];
  const gmEntries = gmMechanismEntries(region);
  const usable = mechanismsOn(region, "click").some(b => game.user.isGM || !behaviorConcealed(b)) || (clickTrapsOn(region).length > 0);
  if ( !usable || !token?.actor ) return gmEntries;
  const looter = token.document ?? token;
  return [{ icon: "fa-solid fa-hand", label: loc("Mechanism.Use", { name: actuatedName(region) }),
    run: async () => { if ( await withinReach(leverSource(region), looter) ) await actuate(region, looter); } }, ...gmEntries];
}
