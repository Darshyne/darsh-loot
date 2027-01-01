/**
 * Core#327 "One Search" (world setting `searchMerge`, on by default; off, nothing here acts):
 * - once the engine's Search action is used, before its roll (hook `dnd5e-combat.beforeSearch`, on the searcher's client), Loot announces
 *   the search and runs its bar (nothing to wait for in combat): the character moves, no roll at all;
 * - after that roll (hook `dnd5e-combat.searched`), Loot judges at once the hidden objects, traps and secret doors within reach with
 *   the same Perception total. No second Perception roll; the action is not spent again (runtime/hidden.mjs
 *   `requestSearch` with `perception`). The engine is told whether something was found: it then does not say « finds nothing »;
 * - the delay between two searches out of combat becomes one of the engine's forceable refusals (hook `dnd5e-combat.useIssues`);
 * - Loot's own entries (token HUD, token menu, `api.search`) use the engine's Search item (runtime/hidden.mjs `requestSearch`).
 * An engine older than 0.308.0 has no `beforeSearch`: it rolls first, then comes the bar; moving away then keeps the misses as tries.
 */
import { MODULE_ID, loc, log, setting } from "../shared.mjs";
import { route } from "./router.mjs";
import { requestSearch, waitForSearchBar } from "./hidden.mjs";
import { noteAim, takeAim } from "./search-aim.mjs";
import { searchWait } from "../core/hidden.mjs";
import { mergedCooldownMinutes, judgesAfterSearch } from "../core/search-merged.mjs";
import { BEFORE_SEARCH_HOOK, SEARCHED_HOOK, USE_ISSUES_HOOK, isEngineSearch } from "../adapter/engine.mjs";

const enabled = () => setting("searchMerge") === true;

/** A Search is used, on this client: what it is aimed at (TRP-114, « Search for traps »), carried by the use itself. */
function onPostUse(activity, usageConfig) {
  if ( activity?.actor && isEngineSearch(activity) ) noteAim(activity.actor, usageConfig?.[MODULE_ID]?.aim);
}

/** The searches whose bar went to its end on this client, the engine's roll on its way: actor → what it is aimed at (UUID or null). */
const waited = new Map();

/** The Search action is used, the engine is about to roll: hold the roll until the end of the bar. */
function onBeforeSearch({ actor, token, waits }={}) {
  if ( !enabled() || !actor?.isOwner || !token?.parent || !Array.isArray(waits) ) return;
  waits.push(runBar(actor, token));
}

async function runBar(actor, token) {
  waited.delete(actor.uuid);
  await null;   // the engine may hear of the use before `onPostUse` does: both are done after this
  const aimed = takeAim(actor);
  const aim = aimed ? fromUuidSync(aimed, { strict: false }) : null;
  if ( !(await waitForSearchBar(token, aim)) ) return false;
  waited.set(actor.uuid, aimed);
  return true;
}

/**
 * The engine's Search was rolled on this client: judge the surroundings with its total. `alsoFound` (engines before it have none): whether
 * something was found, nothing more (`die`, OBJ-60: what the player added to the search, for the other rolls): something missed and nothing there are the same answer.
 */
function onSearched({ actor, token, total, alsoFound, die=null }={}) {
  const barDone = waited.has(actor?.uuid);
  const aimed = barDone ? waited.get(actor.uuid) : actor ? takeAim(actor) : null;
  waited.delete(actor?.uuid);
  if ( !judgesAfterSearch({ enabled: enabled(), total, hasToken: !!token?.parent, isOwner: !!actor?.isOwner }) ) return;
  log.info(`one search: ${token.name} judges the surroundings with the engine's roll`);
  const aim = aimed ? fromUuidSync(aimed, { strict: false }) : null;
  if ( aimed && !aim ) { ui.notifications.warn(loc("Refus.Introuvable")); return; }   // gone meanwhile: not a search of everything around
  const search = requestSearch(token, { perception: total, aim, waited: barDone, die });
  if ( Array.isArray(alsoFound) ) alsoFound.push(search.then(result => result?.found > 0));
  return search;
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
  route(BEFORE_SEARCH_HOOK, "one search: bar before the roll", onBeforeSearch);
  route(SEARCHED_HOOK, "one search: surroundings", onSearched);
  route("dnd5e.postUseActivity", "one search: what it is aimed at", onPostUse);
  route(USE_ISSUES_HOOK, "one search: delay between searches", onUseIssues);
}
