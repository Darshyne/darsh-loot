/**
 * Core#327 "One Search" (world setting `searchMerge`, off by default): the engine's Search action and Loot's "Search the
 * surroundings" become one. Pure decisions of runtime/search-merged.mjs.
 */

/**
 * The minutes still to wait that refuse this use (forceable through the engine's legality window), or null: only the engine's
 * Search, out of combat, setting on, while the delay between two searches (`searchWait`, seconds) still runs.
 * @param {{enabled: boolean, basicAction: string|null, inCombat: boolean, wait: number}} use
 * @returns {number|null}
 */
export function mergedCooldownMinutes({ enabled, basicAction, inCombat, wait }) {
  if ( !enabled || (basicAction !== "search") || inCombat ) return null;
  return (Number(wait) > 0) ? Math.ceil(Number(wait) / 60) : null;
}

/**
 * Should Loot judge the surroundings after the engine's Search? Setting on, a finite Perception total, a token on a scene,
 * on the searcher's own client (the owner who rolled).
 * @param {{enabled: boolean, total: number, hasToken: boolean, isOwner: boolean}} searched
 */
export function judgesAfterSearch({ enabled, total, hasToken, isOwner }) {
  return !!enabled && Number.isFinite(total) && !!hasToken && !!isOwner;
}
