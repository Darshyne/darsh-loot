/**
 * TRP-174: what of a trap token's settings belongs to the KIND of trap — its actor, whose prototype token gives every new token its
 * settings — and what belongs to this one trap on this scene. Pure.
 */
import { PREFIX, fieldsFor } from "./trap-draft.mjs";

const { token: TOKEN, prototype: PROTOTYPE } = PREFIX;
/** The state of one trap: hidden or spotted. A prototype has these fields, never a kind's to decide. */
const STATE = new Set(["enabled", "hidden.enabled", "hidden.found", "source.hidden.enabled", "source.hidden.found"]);
/** The fields a premium trap's text gives (runtime/traps.mjs `applyTrapChecks`): one set by the GM, the five are. */
const CHECKS = ["hidden.skill", "hidden.dc", "disarmDc", "disarmCheck", "failure"];

/** The field a path belongs to (`hidden.dc` → `hidden`, `source.hidden.dc` → `source.hidden`). */
const fieldOf = path => (path.startsWith("source.hidden.") ? "source.hidden" : path.startsWith("source.") ? path : path.split(".")[0]);

/**
 * The changes of a token's « Save » that belong to its kind of trap: `{ path: value }`, paths without prefix.
 * @param {object} changes   core/trap-draft.mjs `draftChanges("token", …)`
 */
export function kindChanges(changes) {
  const shared = fieldsFor("prototype");
  return Object.fromEntries(Object.entries(changes).filter(([k]) => k.startsWith(TOKEN)).map(([k, v]) => [k.slice(TOKEN.length), v])
    .filter(([path]) => !STATE.has(path) && shared.has(fieldOf(path))));
}

/** Those another trap of the kind takes: only what its carrier has (a chest has no smallest size). */
export const changesFor = (kind, changes) => Object.fromEntries(Object.entries(changes).filter(([path]) => fieldsFor(kind).has(fieldOf(path))));

/**
 * What the prototype token takes, prefix included. A DC among them: the five checks are written as the draft has them, or the next drop would
 * read the others nowhere — and the kind is marked as having its checks (`trapChecksFrom`), or the next drop would read the actor's text
 * over them.
 * @param {object} changes   `kindChanges`
 * @param {object} draft     the draft saved
 * @param {string} actor     the kind's actor, by uuid
 */
export function prototypeWrites(changes, draft, actor) {
  const all = { ...changes }, touched = CHECKS.some(path => path in changes);
  if ( touched ) for ( const path of CHECKS ) all[path] = path.split(".").reduce((o, k) => o?.[k], draft);
  const out = Object.fromEntries(Object.entries(all).map(([path, v]) => [PROTOTYPE + path, v]));
  if ( touched ) out["prototypeToken.flags.darsh-loot.trapChecksFrom"] = actor;
  return out;
}
