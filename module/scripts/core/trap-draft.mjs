/**
 * Lot 4 (TRP-40, TRP-60): the **draft** of a trap's settings, one shape for the five carriers. The single trap window never works on
 * a document: it reads the carrier into a draft when it opens, every field change updates the draft, every render starts from it,
 * and « Save » turns it back into writes. Pure: no Foundry global.
 *
 * Carriers and where their settings live (paths relative to the document, see `PREFIX`):
 * - `zone`      a « DAS · Trap » region behavior, `system.*` (its region is the effect area; `effectRegion` is the 0.16.0 field,
 *               carried untouched, never shown — TRP-49);
 * - `container` a « DAS · Container » behavior, `system.trap.*` (the container is the trigger);
 * - `door`      a door wall, `flags.darsh-loot.trap.*` (the door is the trigger);
 * - `token`     a placed trap token, `flags.darsh-loot.trap.*` (its actor strikes; its squares are trigger and area by default);
 * - `prototype` a trap actor's prototype token, `prototypeToken.flags.darsh-loot.trap.*` (a model copied at each drop: no scene
 *               element, no state).
 * The ambience image (lot 2) is `flags.darsh-loot.handout` of the same document, edited here for a zone, a door and a placed token
 * only: a container's stays in its own window, a prototype's in the prototype token's window (one writer per image).
 *
 * Every field absent from a carrier reads as today's default (`normalizeTrap`, `normalizeHidden`): an old world needs no migration.
 */
import { normalizeTrap } from "./traps.mjs";
import { normalizeHidden } from "./hidden.mjs";
import { disarmCheckOf, hasDisarmDc } from "./trap-disarm.mjs";
import { effectOnOf } from "./trap-token.mjs";
import { normalizeFx, FX_MODES } from "./trap-fx.mjs";
import { PAUSE } from "./trap-breath.mjs";
import { shotDirection } from "./trap-attack-area.mjs";

export { normalizeFx };

export const CARRIERS = Object.freeze(["zone", "container", "door", "token", "prototype"]);

const FLAG = "flags.darsh-loot";
export const PREFIX = Object.freeze({
  zone: "system.",
  container: "system.trap.",
  door: `${FLAG}.trap.`,
  token: `${FLAG}.trap.`,
  prototype: `prototypeToken.${FLAG}.trap.`
});
export const HANDOUT_PREFIX = `${FLAG}.handout.`;

const ACTIVATIONS = ["enter", "click", "both"];
const HIDDEN_KEYS = ["enabled", "skill", "dc", "passive", "radius", "found", "text"];

/* -------------------------------------------- */
/*  Which settings each carrier has             */
/* -------------------------------------------- */

const COMMON = ["activity", "initiative", "hidden", "source.likeTrigger", "source.hidden", "rearm", "delay", "disarmDc", "disarmCheck", "failure",
  "animation", "sound"];   // lot 4c (TRP-70): « Automatic », « None » or a chosen file
const STATE = ["armed", "disarmed", "triggeredAt"];
/** `minSize`: only what one steps on; a door or a container opened goes off for any size, a value stored earlier stays unread (TRP-22). */
const BY_KIND = {
  zone: ["label", "actor", "triggerRegion", "activation", "minSize", "height", "source.uuid", "handout", ...STATE],
  container: ["enabled", "label", "actor", "trigger", "source.uuid", "effectRegion", "effectMode", ...STATE],
  door: ["enabled", "label", "actor", "trigger", "source.uuid", "effectRegion", "effectMode", "handout", ...STATE],
  token: ["enabled", "triggerRegion", "minSize", "height", "source.uuid", "effectRegion", "effectOn", "direction", "noImage", "eachRound", "destructible", "handout", ...STATE],
  prototype: ["enabled", "minSize", "height", "noImage", "eachRound", "destructible"]
};
/**
 * What a hazard (lot 3d) does not have: nothing to discover, no initiative, nothing to rearm — and one area only, struck by any size
 * (runtime/hazards.mjs forces `triggerRegion: null`, `minSize: "tiny"`).
 */
const NOT_HAZARD = new Set(["hidden", "source.likeTrigger", "source.hidden", "initiative", "rearm", "delay", "triggerRegion", "minSize"]);

/**
 * The settings the window shows for this carrier (NOTES.md §2 is the checklist).
 * @param {string} kind     a carrier of `CARRIERS`
 * @param {string} [variant] "trap" (default) or "hazard" (lot 3d)
 * @returns {Set<string>}   draft paths: `label`, `hidden`, `source.uuid`, `handout`…
 */
export function fieldsFor(kind, variant="trap") {
  const out = new Set([...COMMON, ...(BY_KIND[kind] ?? [])]);
  if ( variant === "hazard" ) for ( const key of NOT_HAZARD ) out.delete(key);
  return out;
}

/* -------------------------------------------- */
/*  Reading                                     */
/* -------------------------------------------- */

const text = v => (typeof v === "string") ? v : "";
const height = v => (Number.isFinite(Number(v)) && (v !== null) && (v !== "") && (Number(v) >= 0)) ? Number(v) : 0;

/**
 * TRP-136: is the origin's detection the trigger's? As written; not written, only when nothing says otherwise — a trap with an origin of
 * its own placed before the box keeps its separate detection, a prototype too once its origin's detection was set.
 */
function likeTrigger(kind, raw, trap) {
  const written = raw.source?.likeTrigger;
  if ( typeof written === "boolean" ) return written;
  if ( kind === "prototype" ) return !Object.keys(raw.source?.hidden ?? {}).length;
  return !(trap.source.uuid || ((kind === "token") && trap.triggerRegion));
}

/**
 * The draft of a carrier's settings.
 * @param {string} kind
 * @param {object} raw     the carrier's trap settings as stored: a zone's `system` (source object), a container's `system.trap`, a
 *                         door's, token's or prototype's `flags.darsh-loot.trap` (may be empty)
 * @param {object} [extras]
 * @param {object} [extras.handout]  the document's `flags.darsh-loot.handout`
 * @param {boolean} [extras.enabled] a token or prototype without a written « Trap » box: is it a trap by its actor (a DMG trap)?
 */
export function toDraft(kind, raw={}, { handout=null, enabled=false }={}) {
  raw ??= {};
  const t = normalizeTrap(raw);
  const on = (kind === "zone") || ((typeof raw.enabled === "boolean") ? raw.enabled : (["token", "prototype"].includes(kind) && enabled === true));
  return {
    kind,
    variant: ((kind === "zone") && (raw.variant === "hazard")) ? "hazard" : "trap",   // lot 3d: read only, never written here
    label: text(raw.label),
    enabled: on,
    actor: t.actor,
    activity: t.activity,
    initiative: t.initiative,
    triggerRegion: t.triggerRegion,
    activation: ACTIVATIONS.includes(raw.activation) ? raw.activation : "enter",
    trigger: t.trigger,
    minSize: t.minSize,
    height: height(raw.height),
    hidden: normalizeHidden({ enabled: true, ...(raw.hidden ?? {}) }),
    source: { uuid: t.source.uuid, likeTrigger: likeTrigger(kind, raw, t), hidden: normalizeHidden({ enabled: true, ...(t.source.hidden ?? {}) }) },
    effectRegion: t.effectRegion,
    effectMode: t.effectMode,   // lot 4b (TRP-82)
    effectOn: t.effectOn,   // TRP-143, TRP-157: a trap token's effect without a region; null for any other trap
    direction: t.direction,   // TRP-165: the fixed direction of its attack's shot
    noImage: t.noImage,   // TRP-148
    eachRound: t.eachRound,   // TRP-159
    destructible: t.destructible,   // TRP-153: its Armor Class and Hit Points are its sheet's
    armed: t.armed,
    rearm: t.rearm,
    delay: t.delay,
    triggeredAt: t.triggeredAt,
    disarmDc: t.disarmDc,
    disarmCheck: t.disarmCheck,   // lot 3e: thieves' tools or Arcana
    failure: t.failure,
    disarmed: t.disarmed,
    animation: normalizeFx(raw.animation),
    sound: normalizeFx(raw.sound),
    ...(["token", "prototype"].includes(kind) ? { onTrap: t.onTrap } : {}),   // TRP-212: read only, never written here
    handout: { src: text(handout?.src), caption: text(handout?.caption) }
  };
}

/* -------------------------------------------- */
/*  Writing                                     */
/* -------------------------------------------- */

/**
 * The draft paths that are written back (`triggeredAt` is only shown: the trap writes it when it goes off). A hazard (lot 3d) writes
 * none of what it cannot have — its `hidden` is forced off by runtime/hazards.mjs, the window never writes it back on.
 */
function writtenPaths(kind, variant) {
  const shown = fieldsFor(kind, variant);
  const out = [];
  for ( const key of shown ) {
    if ( key === "triggeredAt" ) continue;
    if ( (key === "hidden") || (key === "source.hidden") ) out.push(...HIDDEN_KEYS.map(k => `${key}.${k}`));
    else if ( key === "handout" ) out.push("handout.src", "handout.caption");
    else if ( FX.has(key) ) out.push(`${key}.mode`, `${key}.src`, ...((key === "sound") ? ["sound.volume"] : []));
    else out.push(key);
  }
  // A zone carries its 0.16.0 effect area untouched (read once by the data migration).
  if ( kind === "zone" ) out.push("effectRegion");
  return out;
}

const FX = new Set(["animation", "sound"]);
const getPath = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);

/**
 * The writes of a draft on its carrier: `{ path: value }`, paths relative to the document, prefix included (`system.trap.armed`,
 * `flags.darsh-loot.handout.src`…). Only the carrier's own fields: nothing another carrier has.
 */
export function fromDraft(kind, draft) {
  const out = {};
  for ( const path of writtenPaths(kind, draft.variant) ) {
    const value = getPath(draft, path);
    if ( path.startsWith("handout.") ) out[HANDOUT_PREFIX + path.slice(8)] = value;
    else out[PREFIX[kind] + path] = value;
  }
  return out;
}

/**
 * A file just chosen for a trap token's zone lasts as long as its other files do, when these all agree: `{ path: loop }`, nothing when
 * there are none, or when they differ.
 */
function lastsAsOthers(before, after) {
  const files = { animation: after.animation, sound: after.sound, trapAnimation: after.onTrap.animation, trapSound: after.onTrap.sound };
  const chosen = fx => (fx.mode === "pick") && !!fx.src, fresh = key => chosen(after[key]) && ((before[key].src !== after[key].src) || !chosen(before[key]));
  const loops = new Set(Object.entries(files).filter(([key, fx]) => chosen(fx) && !(FX.has(key) && fresh(key))).map(([, fx]) => fx.loop === true));
  if ( loops.size !== 1 ) return {};
  const [loop] = loops, out = Object.fromEntries([...FX].filter(key => fresh(key) && ((after[key].loop === true) !== loop)).map(key => [`${key}.loop`, loop]));
  // TRP-225: a sound that begins to go on has the silence of the other one, or the usual one.
  const pause = chosen(files.trapSound) ? files.trapSound.pause : PAUSE;
  if ( out["sound.loop"] && pause && !after.sound.pause ) out["sound.pause"] = pause;
  return out;
}

/**
 * What changed between the draft read at opening and the one to save: only those writes. A field the window did not touch is never
 * written back — the trap going off meanwhile (armed, last time) or the DCs read from a new actor (TRP-16) are not overwritten.
 * A zone's new name is also its behavior's name: the behavior's own sheet is the trap window, which has no other name field.
 */
export function draftChanges(kind, before, after) {
  const a = fromDraft(kind, before), b = fromDraft(kind, after);
  const out = Object.fromEntries(Object.entries(b).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(a[k])));
  if ( before.onTrap && after.onTrap ) for ( const [path, loop] of Object.entries(lastsAsOthers(before, after)) ) out[PREFIX[kind] + path] = loop;
  if ( (kind === "zone") && after.label?.trim() && ("system.label" in out) ) out.name = after.label.trim();
  return out;
}

/* -------------------------------------------- */
/*  Editing                                     */
/* -------------------------------------------- */

const NUMBERS = new Set(["initiative", "height", "delay", "disarmDc", "hidden.dc", "hidden.passive", "hidden.radius",
  "source.hidden.dc", "source.hidden.passive", "source.hidden.radius"]);
/** The schema's bounds of each number (adapter/trap-behavior.mjs, adapter/hidden.mjs): a value outside is refused, not stored. */
const DC = Object.freeze({ min: 1, max: 40, integer: true });
const RANGE = Object.freeze({ min: 0, max: 120 });
const BOUNDS = Object.freeze({ initiative: DC, disarmDc: DC, height: { min: 0 }, delay: { min: 0 },
  "hidden.dc": DC, "hidden.passive": RANGE, "hidden.radius": RANGE, "source.hidden.dc": DC, "source.hidden.passive": RANGE,
  "source.hidden.radius": RANGE });

/**
 * What is wrong with a value typed in a number field, or null when it fits (empty: kept as it was, not an error).
 * @returns {{ min: number, max?: number, integer?: boolean }|null}  the bounds it misses
 */
export function numberProblem(path, value) {
  const bounds = BOUNDS[path];
  if ( !bounds || (value === "") || (value === null) || (value === undefined) ) return null;
  const n = Number(value);
  const bad = !Number.isFinite(n) || (n < bounds.min) || ((bounds.max !== undefined) && (n > bounds.max)) || (bounds.integer && !Number.isInteger(n));
  return bad ? bounds : null;
}

const FX_PATHS = new Set(["animation.mode", "animation.src", "sound.mode", "sound.src"]);
const BOOLEANS = new Set(["enabled", "armed", "disarmed", "noImage", "eachRound", "destructible", "hidden.enabled", "hidden.found", "source.likeTrigger",
  "source.hidden.enabled", "source.hidden.found"]);
const UUIDS = new Set(["actor", "triggerRegion", "source.uuid", "effectRegion"]);

/**
 * A copy of the draft with one field set from a form value, coerced to the field's type (a number left empty or out of its schema's
 * bounds keeps the old value, but an emptied disarm DC is « no DC »; an emptied id becomes null). An unknown path or the carrier itself is
 * refused (the draft is returned as is).
 */
export function setDraftValue(draft, path, value) {
  if ( path === "sound.volume" ) return { ...draft, sound: normalizeFx({ ...draft.sound, volume: Number(value) / 100 }) };   // TRP-227: absent from one never touched
  if ( (path === "kind") || (path === "variant") || (getPath(draft, path) === undefined && !UUIDS.has(path)) ) return draft;
  let v = value;
  if ( (path === "disarmDc") && ((value === "") || (value === null)) ) v = null;   // TRP-176
  else if ( NUMBERS.has(path) ) {
    const keep = (value === "") || (value === null) || !Number.isFinite(Number(value)) || numberProblem(path, value);
    v = keep ? getPath(draft, path) : Number(value);
  } else if ( BOOLEANS.has(path) ) v = (value === true) || (value === "true") || (value === "on");
  else if ( UUIDS.has(path) ) v = (typeof value === "string" && value.trim()) ? value.trim() : null;
  else if ( path === "disarmCheck" ) v = disarmCheckOf({ disarmCheck: value });
  else if ( path === "effectMode" ) v = (value === "openerAround") ? "openerAround" : "opener";
  else if ( path === "effectOn" ) v = effectOnOf({ effectOn: value });
  else if ( path === "direction" ) v = shotDirection(value);
  else if ( FX_PATHS.has(path) && path.endsWith(".mode") ) v = FX_MODES.includes(value) ? value : "auto";
  else v = (value === null || value === undefined) ? "" : String(value);
  const next = structuredClone(draft);
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => o[k], next)[last] = v;
  return next;
}

/** TRP-170, TRP-176: the disarm DC the window shows; none when the trap has none, or the 1 of a sheet that gives no check. */
export const shownDisarmDc = draft => (hasDisarmDc(draft) ? draft.disarmDc : null);

/**
 * The simple view's single DC to spot (TRP-64): the trigger's. It « differs » when an origin of its own exists (an origin chosen, or a
 * token whose trigger is elsewhere: the token is then the origin), with a detection of its own (TRP-136) and another DC.
 * @returns {{ value: number, differs: boolean }}
 */
export function spotDc(draft) {
  return { value: draft.hidden.dc, differs: ownDetection(draft) && (draft.source.hidden.dc !== draft.hidden.dc) };
}

/** An origin of its own: one chosen, or a token whose trigger is elsewhere (the token is then the origin). */
export const hasOwnOrigin = draft => !!draft.source?.uuid || ((draft.kind === "token") && !!draft.triggerRegion);

/** An origin of its own that is also found on its own (TRP-136). */
export const ownDetection = draft => hasOwnOrigin(draft) && !draft.source.likeTrigger;

/**
 * TRP-136: the box « Same as the trigger ». Unticked on a trap that opened with it ticked, the origin starts from the trigger's settings
 * as they are now (hidden or found with it): nothing changes in play until the GM changes a field. One that opened with settings of
 * its own finds them again.
 * @param {object} draft
 * @param {boolean} like
 * @param {object} initial   the draft read when the window opened
 */
export function setSourceLike(draft, like, initial) {
  const next = setDraftValue(draft, "source.likeTrigger", like);
  if ( !next.source.likeTrigger && draft.source.likeTrigger && initial?.source.likeTrigger ) {
    next.source.hidden = { ...structuredClone(next.hidden), text: draft.source.hidden.text };
  }
  return next;
}

/** The simple view's DC to spot, written to the trigger, and to the origin when the trap has one found on its own (TRP-64, TRP-136). */
export function setSpotDc(draft, value) {
  const next = setDraftValue(draft, "hidden.dc", value);
  return ownDetection(draft) ? setDraftValue(next, "source.hidden.dc", value) : next;
}

/**
 * Lot 5 (TRP-45): a trap actor's prototype token settings, as the `system` of a new image trap (runtime/trap-create.mjs). Only the
 * settings both carriers share (DCs, skills, rearm, power, size, height, animation, sound), never a link (actor, trigger, origin) nor
 * a state: the new trap is born armed and hidden. Null when the prototype has no trap settings written.
 * @param {object|null|undefined} raw   the actor's `prototypeToken.flags.darsh-loot.trap`
 * @returns {object|null}   nested `system` fields
 */
export function prototypeSystem(raw) {
  if ( !raw || (typeof raw !== "object") || !Object.keys(raw).length ) return null;
  const draft = toDraft("prototype", raw);
  const out = {};
  for ( const key of [...COMMON, "minSize", "height"] ) {
    const keys = key.split(".");
    const last = keys.pop();
    const holder = keys.reduce((o, k) => (o[k] ??= {}), out);
    holder[last] = structuredClone(getPath(draft, key));
  }
  // A prototype's « found » marks are never a new trap's: it starts undiscovered.
  if ( out.hidden ) out.hidden.found = false;
  if ( out.source?.hidden ) out.source.hidden.found = false;
  return out;
}
