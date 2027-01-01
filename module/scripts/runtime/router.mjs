/**
 * Hook router: a single Foundry listener per hook, the features register on it in
 * the order of their registration. An error in one does not prevent the following ones.
 */
import { log } from "../shared.mjs";

const routes = new Map();

/**
 * Calls a registrant. The `try/catch` only sees what fails right away: an asynchronous registrant returns a promise, whose
 * failure (a creation refused by the server, a cascading deletion) went off unlabelled, as an unhandled rejection.
 */
function run(hook, r, args) {
  const result = r.fn(...args);
  if ( result instanceof Promise ) result.catch(err => log.error(`${hook} → ${r.name}`, err));
  return result;
}

/**
 * @param {string} hook     Name of the Foundry hook.
 * @param {string} name     Name of the feature (logs, inspection).
 * @param {Function} fn
 */
export function route(hook, name, fn) {
  let list = routes.get(hook);
  if ( !list ) {
    list = [];
    routes.set(hook, list);
    Hooks.on(hook, (...args) => {
      for ( const r of list ) {
        try { run(hook, r, args); }
        catch(err) { log.error(`${hook} → ${r.name}`, err); }
      }
    });
  }
  list.push({ name, fn });
}

const claims = new Map();

/**
 * A hook called by `Hooks.call`, that can be cancelled: the listener answers `false` if one of the registrants answers `false`
 * (all are consulted). Used to claim a click from the combat engine (`dnd5e-combat.claimClick`, its SPEC §39.3).
 */
export function routeClaim(hook, name, fn) {
  let list = claims.get(hook);
  if ( !list ) {
    list = [];
    claims.set(hook, list);
    Hooks.on(hook, (...args) => {
      let veto = false;
      for ( const r of list ) {
        try { if ( run(hook, r, args) === false ) veto = true; }
        catch(err) { log.error(`${hook} → ${r.name}`, err); }
      }
      return veto ? false : undefined;
    });
  }
  list.push({ name, fn });
}

/** Who listens to what, in order. */
export function listRoutes() {
  return Object.fromEntries([...routes, ...claims].map(([hook, list]) => [hook, list.map(r => r.name)]));
}
