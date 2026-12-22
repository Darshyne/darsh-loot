/**
 * Core#327 "One Search" (world setting `searchMerge`, on by default; off, nothing here acts):
 * - after the engine's Search action (hook `dnd5e-combat.searched`, on the searcher's client), Loot judges the hidden objects,
 *   traps and secret doors within reach with the Perception total of that same roll: out of combat after Loot's duration (the
 *   bar, interrupted by moving), in combat at once. No second Perception roll; the action is not spent again (runtime/hidden.mjs
 *   `requestSearch` with `perception`);
 * - the delay between two searches out of combat becomes one of the engine's forceable refusals (hook `dnd5e-combat.useIssues`);
 * - Loot's own entries (token HUD, token menu, `api.search`) use the engine's Search item (runtime/hidden.mjs `requestSearch`).
 * Accepted trade-off: the die is rolled at the start (by the engine), creatures are found at once, objects at the end of the bar.
 */
import { MODULE_ID, loc, log, setting } from "../shared.mjs";
import { route } from "./router.mjs";
import { requestSearch } from "./hidden.mjs";
import { noteAim, takeAim } from "./search-aim.mjs";
import { searchWait } from "../core/hidden.mjs";
import { mergedCooldownMinutes, judgesAfterSearch } from "../core/search-merged.mjs";
import { SEARCHED_HOOK, USE_ISSUES_HOOK, isEngineSearch } from "../adapter/engine.mjs";

const enabled = () => setting("searchMerge") === true;

/** A Search is used, on this client: what it is aimed at (TRP-114, « Search for traps »), carried by the use itself. */
function onPostUse(activity, usageConfig) {
  if ( activity?.actor && isEngineSearch(activity) ) noteAim(activity.actor, usageConfig?.[MODULE_ID]?.aim);
}

/** The engine's Search was rolled on this client: judge the surroundings with its total. */
function onSearched({ actor, token, total }={}) {
  const aimed = actor ? takeAim(actor) : null;
  if ( !judgesAfterSearch({ enabled: enabled(), total, hasToken: !!token?.parent, isOwner: !!actor?.isOwner }) ) return;
  log.info(`one search: ${token.name} judges the surroundings with Perception ${total}`);
  const aim = aimed ? fromUuidSync(aimed, { strict: false }) : null;
  if ( aimed && !aim ) { ui.notifications.warn(loc("Refus.Introuvable")); return; }   // gone meanwhile: not a search of everything around
  return requestSearch(token, { perception: total, aim });
}

/** The delay between two searches, out of combat, as a reason against the engine's Search (forceable, the GM told). */
function onUseIssues({ actor, basicAction, inCombat, reasons }={}) {
  if ( !actor || !Array.isArray(reasons) ) return;
  const wait = (enabled() && (basicAction === "search") && !inCombat)
    ? searchWait(actor.getFlag(MODULE_ID, "lastSearch"), { world: game.time.worldTime, real: Date.now() }, setting("searchCooldown")) : 0;
  const minutes = mergedCooldownMinutes({ enabled: enabled(), basicAction, inCombat: !!inCombat, wait });
  if ( minutes !== null ) reasons.push(loc("Hidden.Cooldown", { name: actor.name, minutes }));
}

export function registerSearchMerged() {
  route(SEARCHED_HOOK, "one search: surroundings", onSearched);
  route("dnd5e.postUseActivity", "one search: what it is aimed at", onPostUse);
  route(USE_ISSUES_HOOK, "one search: delay between searches", onUseIssues);
}
