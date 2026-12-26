/**
 * The connector's test functions (`api.mcp`), without shipping their code to every client at world start (wave C, 2026-12-08,
 * on the model of the Core's runtime/test-loader.mjs).
 *
 * `runtime/testing.mjs` and the end-to-end pass it imports (`runtime/selftest.mjs`, ~1 840 lines together) are test code: only
 * the connector's `call-module-api` calls them, on the GM client. The entry point no longer imports them; `api.mcp` holds one
 * small stand-in per test function, and the first call loads the test code with a dynamic `import()`, once per client. The
 * connector awaits the result, so a stand-in that answers with a promise is transparent to it. Once loaded, a stand-in calls the
 * real function directly and returns what it returns (a synchronous value stays synchronous for in-page callers).
 *
 * The connector reads `Object.keys(api.mcp)` before any call, so the names are listed here without loading the code;
 * `tests/test-loader.test.mjs` keeps this list equal to `testApi` of `runtime/testing.mjs`.
 */

/** The keys of `testApi` (runtime/testing.mjs), in its order. */
export const TEST_NAMES = Object.freeze(["visualsState", "objectLooks", "theftMenu", "theftState", "theftNpc", "theftOpen", "trappedState",
  "trappedSet", "trappedSpring", "trappedDisarm", "doorSet", "status", "shopState", "shopQuote", "shopRestock", "shopMemorize",
  "shopConvert", "shopOpen", "shopClose", "shopConvertAll", "shopList", "removeTestActors", "zoneShape", "zoneFromTile", "zoneState",
  "zoneUse", "removeTestZones", "hiddenState", "hiddenSearch", "hiddenPassive", "hiddenSet", "highlightState", "trapState", "trapFire",
  "trapDisarm", "trapSet", "trapRecheck", "hazardSet", "groundDrop", "selftest"]);

let loaded = null;
let loading = null;

/**
 * Loads the test code once in this client (dynamic import of runtime/testing.mjs) → its `testApi`. A failed load is not kept:
 * the next call tries again.
 * @returns {Promise<object>}
 */
export function loadTestApi() {
  if ( loaded ) return Promise.resolve(loaded);
  loading ??= import("./testing.mjs").then(module => (loaded = module.testApi), err => { loading = null; throw err; });
  return loading;
}

/** Whether the test code is already loaded in this client. */
export const testApiLoaded = () => loaded !== null;

/** The stand-in of one test function: loads the test code on first use, then calls the real function. */
const standIn = name => (...args) => (loaded ? loaded[name](...args) : loadTestApi().then(api => api[name](...args)));

/** `api.mcp`: one stand-in per test function. */
export const lazyTestApi = Object.freeze(Object.fromEntries(TEST_NAMES.map(name => [name, standIn(name)])));
