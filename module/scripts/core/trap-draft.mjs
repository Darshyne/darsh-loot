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
import { disarmCheckOf } from "./trap-disarm.mjs";
import { normalizeFx, FX_MODES } from "./trap-fx.mjs";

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

const COMMON = ["activity", "initiative", "minSize", "hidden", "source.hidden", "rearm", "delay", "disarmDc", "disarmCheck", "failure",
  "animation", "sound"];   // lot 4c (TRP-70): « Automatic », « None » or a chosen file
const STATE = ["armed", "disarmed", "triggeredAt"];
const BY_KIND = {
  zone: ["label", "actor", "triggerRegion", "activation", "height", "source.uuid", "handout", ...STATE],
  container: ["enabled", "label", "actor", "trigger", "source.uuid", "effectRegion", "effectMode", ...STATE],
  door: ["enabled", "label", "actor", "trigger", "source.uuid", "effectRegion", "effectMode", "handout", ...STATE],
  token: ["enabled", "triggerRegion", "height", "source.uuid", "effectRegion", "handout", ...STATE],
  prototype: ["enabled", "height"]
};
/**
 * What a hazard (lot 3d) does not have: nothing to discover, no initiative, nothing to rearm — and one area only, struck by any size
 * (runtime/hazards.mjs forces `triggerRegion: null`, `minSize: "tiny"`).
 */
const NOT_HAZARD = new Set(["hidden", "source.hidden", "initiative", "rearm", "delay", "triggerRegion", "minSize"]);
/**
 * What a trap that goes off when its door or container is opened does not have: the smallest size is for what one steps on (TRP-22,
 * owner 2026-12-22). A value stored earlier stays as it is, not shown and not used.
 */
const NOT_OPENED = new Set(["minSize"]);

/**
 * The settings the window shows for this carrier (NOTES.md §2 is the checklist).
 * @param {string} kind     a carrier of `CARRIERS`
 * @param {string} [variant] "trap" (default) or "hazard" (lot 3d)
 * @returns {Set<string>}   draft paths: `label`, `hidden`, `source.uuid`, `handout`…
 */
export function fieldsFor(kind, variant="trap") {
  const out = new Set([...COMMON, ...(BY_KIND[kind] ?? [])]);
  if ( ["container", "door"].includes(kind) ) for ( const key of NOT_OPENED ) out.delete(key);
  if ( variant === "hazard" ) for ( const key of NOT_HAZARD ) out.delete(key);
  return out;
}

/* -------------------------------------------- */
/*  Reading                                     */
/* -------------------------------------------- */

const text = v => (typeof v === "string") ? v : "";
const height = v => (Number.isFinite(Number(v)) && (v !== null) && (v !== "") && (Number(v) >= 0)) ? Number(v) : 0;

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
    source: { uuid: t.source.uuid, hidden: normalizeHidden({ enabled: true, ...(t.source.hidden ?? {}) }) },
    effectRegion: t.effectRegion,
    effectMode: t.effectMode,   // lot 4b (TRP-82)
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
    else if ( FX.has(key) ) out.push(`${key}.mode`, `${key}.src`);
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
 * What changed between the draft read at opening and the one to save: only those writes. A field the window did not touch is never
 * written back — the trap going off meanwhile (armed, last time) or the DCs read from a new actor (TRP-16) are not overwritten.
 * A zone's new name is also its behavior's name: the behavior's own sheet is the trap window, which has no other name field.
 */
export function draftChanges(kind, before, after) {
  const a = fromDraft(kind, before), b = fromDraft(kind, after);
  const out = Object.fromEntries(Object.entries(b).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(a[k])));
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
const BOOLEANS = new Set(["enabled", "armed", "disarmed", "hidden.enabled", "hidden.found", "source.hidden.enabled", "source.hidden.found"]);
const UUIDS = new Set(["actor", "triggerRegion", "source.uuid", "effectRegion"]);

/**
 * A copy of the draft with one field set from a form value, coerced to the field's type (a number left empty or out of its schema's
 * bounds keeps the old value; an emptied id becomes null). An unknown path or the carrier itself is refused (the draft is returned as is).
 */
export function setDraftValue(draft, path, value) {
  if ( (path === "kind") || (path === "variant") || (getPath(draft, path) === undefined && !UUIDS.has(path)) ) return draft;
  let v = value;
  if ( NUMBERS.has(path) ) {
    const keep = (value === "") || (value === null) || !Number.isFinite(Number(value)) || numberProblem(path, value);
    v = keep ? getPath(draft, path) : Number(value);
  } else if ( BOOLEANS.has(path) ) v = (value === true) || (value === "true") || (value === "on");
  else if ( UUIDS.has(path) ) v = (typeof value === "string" && value.trim()) ? value.trim() : null;
  else if ( path === "disarmCheck" ) v = disarmCheckOf({ disarmCheck: value });
  else if ( path === "effectMode" ) v = (value === "openerAround") ? "openerAround" : "opener";
  else if ( FX_PATHS.has(path) && path.endsWith(".mode") ) v = FX_MODES.includes(value) ? value : "auto";
  else v = (value === null || value === undefined) ? "" : String(value);
  const next = structuredClone(draft);
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => o[k], next)[last] = v;
  return next;
}

/**
 * The simple view's single DC to spot (TRP-64): the trigger's. It « differs » when an origin of its own exists (an origin chosen, or a
 * token whose trigger is elsewhere: the token is then the origin) and has another DC.
 * @returns {{ value: number, differs: boolean }}
 */
export function spotDc(draft) {
  return { value: draft.hidden.dc, differs: hasOwnOrigin(draft) && (draft.source.hidden.dc !== draft.hidden.dc) };
}

/** An origin of its own: one chosen, or a token whose trigger is elsewhere (the token is then the origin). */
export const hasOwnOrigin = draft => !!draft.source?.uuid || ((draft.kind === "token") && !!draft.triggerRegion);

/** The simple view's DC to spot, written to the trigger, and to the origin when the trap has one (TRP-64). */
export function setSpotDc(draft, value) {
  const next = setDraftValue(draft, "hidden.dc", value);
  return hasOwnOrigin(draft) ? setDraftValue(next, "source.hidden.dc", value) : next;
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
  for ( const key of [...COMMON, "height"] ) {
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
