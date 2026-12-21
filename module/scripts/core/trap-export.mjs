/**
 * Lot 4d (TRP-42, TRP-43, TRP-94): a trap's settings as a file, and back. Pure: no Foundry global — what depends on the world (which
 * module is premium, which actor exists) is passed in. A trap file is passed between GMs: **public** on export, **untrusted** on import.
 *
 * The file:
 * ```
 * { format: "darsh-loot.trap", version: 1, module: "0.28.0", kind: "zone", variant: "trap", name: "…",
 *   settings: { …the draft's settings… },
 *   actor: { link: { uuid, module, name } } | { data: { …a hand-made actor, allow-listed… } } | null,
 *   handout: { src, caption } | null,
 *   left: ["…what was left out…"] }
 * ```
 * Versions: `version` is the format's **major** number (an integer, or a string such as "1.2" whose integer part is read). A file of the
 * same major is read, its unknown fields ignored (a later minor only adds fields); another major is refused.
 * `variant` is information only (the dialog says when trap and hazard differ): a zone becomes a hazard through lot 3d's own gesture,
 * never through the draft.
 *
 * Never in the file:
 * - the trap's **state** (armed, disarmed, last time it went off, found by the players), nor the « Trapped » box;
 * - the **scene's ids** (trigger elsewhere, origin, old effect area);
 * - anything **premium** (decision 8 of the lot 4 study): an actor of a module's compendium, or one whose compendium source, duplicate
 *   source or `flags.core.sourceId` is premium, goes as a link only; a hand-made actor goes through the allow-list of
 *   core/trap-export-actor.mjs (its premium items left out, every premium path removed, HTML included).
 * The area drawn on the scene (lot 4b) is not in version 1.
 */
import { fieldsFor, fromDraft, setDraftValue, numberProblem, PREFIX } from "./trap-draft.mjs";
import { normalizeTrap, SIZES } from "./traps.mjs";
import { HIDDEN_SKILLS } from "./hidden.mjs";
import { FX_MODES } from "./trap-fx.mjs";
import { packageOf, premiumSource, stripPremiumText, trapActorData, activityIdsOf } from "./trap-export-actor.mjs";

export { packageOf };
export const FORMAT = "darsh-loot.trap";
export const VERSION = 1;

/** Draft paths that are state or scene ids, or that travel apart: never in `settings`. */
const NOT_EXPORTED = new Set(["armed", "disarmed", "triggeredAt", "triggerRegion", "source.uuid", "effectRegion", "enabled", "actor",
  "handout"]);
const HIDDEN_KEYS = ["enabled", "skill", "dc", "passive", "radius", "text"];   // `found` is state

/* -------------------------------------------- */
/*  The actor                                   */
/* -------------------------------------------- */

/**
 * How the trap actor goes into the file.
 * @param {object|null} actor   `{ uuid, name, source, data }`: its UUID, name, a source UUID read by the caller, and `toObject()`
 *                              (world actor)
 * @param {(id: string) => boolean} isPremium  is this package premium (`protected`)?
 * @returns {{ link?: object, data?: object, left: string[] }}
 */
export function actorEntry(actor, isPremium) {
  if ( !actor?.uuid ) return { left: [] };
  const own = packageOf(actor.uuid);
  // An actor of a compendium (not the world's own compendium): it exists wherever that package is installed.
  if ( own && (own !== "world") ) return { link: { uuid: actor.uuid, module: own, name: actor.name ?? "" }, left: [] };
  // A world actor that came from a premium package (any recorded source): its link only, never its data (TRP-94).
  const fromCaller = packageOf(actor.source) && isPremium(packageOf(actor.source)) ? actor.source : null;
  const source = fromCaller ?? premiumSource(actor.data, isPremium);
  if ( source ) return { link: { uuid: source, module: packageOf(source), name: actor.name ?? "" }, left: [] };
  const left = [];
  const data = actor.data ? trapActorData(actor.data, { isPremium, left }) : null;
  if ( !data ) return { left: actor.data ? ["actor"] : [] };
  return { data, left };
}

/* -------------------------------------------- */
/*  Export                                      */
/* -------------------------------------------- */

const getPath = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);

function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => (o[k] ??= {}), obj)[last] = value;
}

/** The draft's settings that go into the file, for its carrier (state and scene ids left out). */
export function exportedSettings(draft) {
  const out = {};
  for ( const key of fieldsFor(draft.kind, draft.variant) ) {
    if ( NOT_EXPORTED.has(key) ) continue;
    if ( (key === "hidden") || (key === "source.hidden") ) {
      const hidden = getPath(draft, key) ?? {};
      setPath(out, key, Object.fromEntries(HIDDEN_KEYS.map(k => [k, hidden[k]])));
    } else setPath(out, key, getPath(draft, key));
  }
  return out;
}

/**
 * The file of a trap.
 * @param {object} draft            core/trap-draft.mjs `toDraft`
 * @param {object} context
 * @param {string} context.name     the trap's name as the window shows it
 * @param {object|null} context.actor  see `actorEntry`
 * @param {(id: string) => boolean} context.isPremium
 * @param {string} [context.version]  the module's version
 */
export function exportTrap(draft, { name="", actor=null, isPremium=() => false, version="" }={}) {
  const entry = actorEntry(actor, isPremium);
  const left = [...entry.left];
  let handout = null;
  if ( draft.handout?.src || draft.handout?.caption ) {
    handout = { src: stripPremiumText(draft.handout.src ?? "", isPremium), caption: stripPremiumText(draft.handout.caption ?? "", isPremium) };
    if ( handout.src !== (draft.handout.src ?? "") ) left.push("path:handout.src");
  }
  const settings = exportedSettings(draft);
  for ( const key of ["hidden", "source"] ) if ( settings[key] ) stripTexts(settings[key], isPremium);
  // Lot 4c: a chosen animation or sound file from premium content goes back to « Automatic » (a path is never carried).
  for ( const key of FX_KEYS ) {
    const fx = settings[key];
    if ( !fx?.src || (stripPremiumText(fx.src, isPremium) === fx.src) ) continue;
    settings[key] = { mode: "auto", src: "" };
    left.push(`path:${key}.src`);
  }
  // An activity means nothing without its actor, nor once its item was left out.
  if ( !entry.link && !entry.data ) delete settings.activity;
  else if ( entry.data && settings.activity && !activityIdsOf(entry.data).has(settings.activity) ) { delete settings.activity; left.push("activity"); }
  return {
    format: FORMAT, version: VERSION, module: version, kind: draft.kind, variant: draft.variant ?? "trap", name,
    settings,
    actor: entry.link ? { link: entry.link } : entry.data ? { data: entry.data } : null,
    handout: (handout?.src || handout?.caption) ? handout : null,
    left
  };
}

const FX_KEYS = ["animation", "sound"];

function stripTexts(obj, isPremium) {
  for ( const [k, v] of Object.entries(obj) ) {
    if ( typeof v === "string" ) obj[k] = stripPremiumText(v, isPremium);
    else if ( v && (typeof v === "object") ) stripTexts(v, isPremium);
  }
}

/** A file name for the download: the trap's name, letters, digits and dashes only. */
export function exportFileName(name) {
  const base = String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `trap-${base || "export"}.json`;
}

/* -------------------------------------------- */
/*  Reading a file                              */
/* -------------------------------------------- */

/** The major number of a file's `version` (1, "1", "1.2" → 1), or NaN. */
export const majorOf = version => (Number.isInteger(version) ? version
  : ((typeof version === "string") && /^\d+(\.\d+)*$/.test(version)) ? Number.parseInt(version, 10) : NaN);

/**
 * Reads a file's text.
 * @returns {{ file?: object, error?: "json"|"format"|"version", detail?: string }}
 */
export function parseTrapFile(text) {
  let file;
  try { file = JSON.parse(text); }
  catch(err) { return { error: "json", detail: err.message }; }   // not JSON: the dialog tells the GM
  if ( !file || (typeof file !== "object") || Array.isArray(file) || (file.format !== FORMAT) ) return { error: "format" };
  if ( majorOf(file.version) !== VERSION ) return { error: "version" };
  return { file };
}

/* -------------------------------------------- */
/*  Checking a value from a file                */
/* -------------------------------------------- */

const ACTIVATIONS = ["enter", "click", "both"];
const STRINGS = { label: 120, activity: 64, "hidden.text": 2000, "source.hidden.text": 2000 };
const BOOLEANS = new Set(["hidden.enabled", "source.hidden.enabled"]);
const ENUMS = {
  activation: v => ACTIVATIONS.includes(v),
  trigger: v => normalizeTrap({ trigger: v }).trigger === v,
  rearm: v => normalizeTrap({ rearm: v }).rearm === v,
  failure: v => ["trigger", "nothing"].includes(v),
  minSize: v => SIZES.includes(v),
  disarmCheck: v => ["thief", "arc"].includes(v),
  effectMode: v => ["opener", "openerAround"].includes(v),   // lot 4b (TRP-82)
  "animation.mode": v => FX_MODES.includes(v),   // lot 4c (TRP-70)
  "sound.mode": v => FX_MODES.includes(v),
  "hidden.skill": v => Object.hasOwn(HIDDEN_SKILLS, v),
  "source.hidden.skill": v => Object.hasOwn(HIDDEN_SKILLS, v)
};
const NUMBERS = new Set(["initiative", "height", "delay", "disarmDc", "hidden.dc", "hidden.passive", "hidden.radius", "source.hidden.dc",
  "source.hidden.passive", "source.hidden.radius"]);

/** Does this value from a file fit the window's field exactly (type, bounds, choices)? A value that does not is refused, not coerced. */
export function valueFits(path, value) {
  if ( NUMBERS.has(path) ) return (typeof value === "number") && Number.isFinite(value) && !numberProblem(path, value);
  if ( BOOLEANS.has(path) ) return typeof value === "boolean";
  if ( path in ENUMS ) return (typeof value === "string") && ENUMS[path](value);
  if ( path in STRINGS ) return (typeof value === "string") && (value.length <= STRINGS[path]);
  if ( (path === "animation.src") || (path === "sound.src") ) return safeSrc(value);
  return false;
}

/** A path to an image or a sound: a string, no script or data URL. */
const safeSrc = v => (typeof v === "string") && (v.length <= 500) && !/^\s*(javascript|data|vbscript):/i.test(v);

/* -------------------------------------------- */
/*  Import                                      */
/* -------------------------------------------- */

/** The draft paths a file's settings hold, with their values and the field they belong to. */
function flatSettings(settings) {
  const out = [];
  if ( !settings || (typeof settings !== "object") ) return out;
  for ( const [key, value] of Object.entries(settings) ) {
    if ( key === "source" ) {
      const hidden = value?.hidden;
      if ( hidden && (typeof hidden === "object") ) for ( const [k, v] of Object.entries(hidden) ) out.push([`source.hidden.${k}`, v, "source.hidden"]);
    } else if ( key === "hidden" ) {
      if ( value && (typeof value === "object") ) for ( const [k, v] of Object.entries(value) ) out.push([`hidden.${k}`, v, "hidden"]);
    } else if ( FX_KEYS.includes(key) ) {
      if ( value && (typeof value === "object") ) for ( const [k, v] of Object.entries(value) ) out.push([`${key}.${k}`, v, key]);
      else out.push([key, value, key]);
    } else out.push([key, value, key]);
  }
  return out;
}

const push = (list, v) => { if ( !list.includes(v) ) list.push(v); };

/**
 * What an import does on a window's draft: what it sets, what this place does not have, what is refused, what is missing.
 * @param {object} file     a parsed file (`parseTrapFile`)
 * @param {object} draft    the target's draft
 * @param {object} [found]
 * @param {string|null} [found.actor]  the UUID of the linked actor if it is an Actor of a compendium in this world, else null
 * @returns {{ draft: object, set: string[], notCarried: string[], refused: string[], missing: object[], embedded: object|null,
 *   kindDiffers: boolean, variantDiffers: boolean }}
 *   `embedded`: a hand-made actor, allow-listed, to create at « Save » (the draft's actor is empty until then)
 */
export function importPlan(file, draft, { actor=null }={}) {
  const fields = fieldsFor(draft.kind, draft.variant);
  let next = structuredClone(draft);
  const set = [], notCarried = [], refused = [], missing = [];
  for ( const [path, value, top] of flatSettings(file.settings) ) {
    if ( NOT_EXPORTED.has(top) || path.endsWith(".found") || (getPath(draft, path) === undefined) ) continue;   // state, ids, unknown
    if ( !fields.has(top) ) { push(notCarried, top); continue; }
    if ( !valueFits(path, value) ) { push(refused, top); continue; }
    next = setDraftValue(next, path, value);
    push(set, top);
  }
  if ( fields.has("enabled") ) next.enabled = true;   // importing a trap onto a container, a door or a token traps it
  let embedded = null;
  const link = file.actor?.link, data = file.actor?.data;
  if ( link || data ) {
    if ( !fields.has("actor") ) push(notCarried, "actor");
    else if ( link && actor ) { next = setDraftValue(next, "actor", actor); set.push("actor"); }
    else if ( link ) {
      next = setDraftValue(setDraftValue(next, "actor", null), "activity", "");
      missing.push({ uuid: String(link.uuid ?? ""), module: String(link.module ?? ""), name: String(link.name ?? "") });
    } else if ( (embedded = trapActorData(data)) ) { next = setDraftValue(next, "actor", null); set.push("actor"); }
    else { push(refused, "actor"); next = setDraftValue(next, "activity", ""); }
  }
  if ( file.handout ) {
    if ( !fields.has("handout") ) push(notCarried, "handout");
    else if ( safeSrc(file.handout.src ?? "") && (typeof (file.handout.caption ?? "") === "string") ) {
      next = setDraftValue(setDraftValue(next, "handout.src", file.handout.src ?? ""), "handout.caption", String(file.handout.caption ?? "").slice(0, 500));
      set.push("handout");
    } else push(refused, "handout");
  }
  if ( fields.has("label") && !set.includes("label") && !refused.includes("label") && valueFits("label", file.name) && file.name ) {
    next = setDraftValue(next, "label", file.name);
    set.push("label");
  }
  return { draft: next, set, notCarried, refused, missing, embedded,
    kindDiffers: file.kind !== draft.kind, variantDiffers: (file.variant ?? "trap") !== (draft.variant ?? "trap") };
}

/* -------------------------------------------- */
/*  The DCs an import brings (lot 4d review §3) */
/* -------------------------------------------- */

/** The fields the active GM reads from a trap actor's text (runtime/traps.mjs `applyTrapChecks`), and the flag that says from which. */
const CHECK_PATHS = ["hidden.skill", "hidden.dc", "disarmDc", "failure"];
export const checksFlag = kind => `flags.darsh-loot.${(kind === "zone") ? "checksFrom" : "trapChecksFrom"}`;

/**
 * The writes of a « Save » whose DCs must win over the actor's text: when an import brought them (`imported`) or the same « Save » sets
 * the actor and one of those fields, those fields are written as the draft has them and the checks are marked as taken from that actor
 * — the active GM then does not read them again.
 * @param {string} kind
 * @param {object} changes   core/trap-draft.mjs `draftChanges`
 * @param {object} draft     the draft saved
 * @param {{ imported?: boolean }} [options]
 * @returns {object}  the changes, completed
 */
export function keepChecks(kind, changes, draft, { imported=false }={}) {
  const actor = draft.actor;
  if ( !actor || !(PREFIX[kind] && fieldsFor(kind, draft.variant).has("actor")) ) return changes;
  const paths = CHECK_PATHS.map(p => PREFIX[kind] + p);
  const all = fromDraft(kind, draft);
  const own = paths.filter(p => p in all);
  const touched = own.some(p => p in changes) && ((PREFIX[kind] + "actor") in changes);
  if ( !imported && !touched ) return changes;
  const out = { ...changes };
  for ( const p of own ) out[p] = all[p];
  out[checksFlag(kind)] = actor;
  return out;
}

/** Every field an import summary may name (its label key is `DLO.TrapExport.Field.<key with _ for .>`). */
/**
 * What a file's `left` names, for the GM: the items left out by name, whether a file path was removed, the settings dropped. Read
 * from a file too (untrusted): strings only, names cut to 120 characters, at most 50 entries.
 * @returns {{ items: string[], paths: boolean, fields: string[] }}
 */
export function leftOutOf(left) {
  const items = new Set(), fields = new Set();
  let paths = false;
  for ( const entry of (Array.isArray(left) ? left.slice(0, 50) : []) ) {
    if ( typeof entry !== "string" ) continue;
    if ( entry.startsWith("item:") ) items.add(entry.slice(5, 125));
    else if ( entry.startsWith("path:") ) paths = true;
    else if ( SUMMARY_FIELDS.includes(entry) ) fields.add(entry);
  }
  return { items: [...items], paths, fields: [...fields] };
}

const ALL_FIELDS = new Set(["zone", "container", "door", "token", "prototype"].flatMap(k => [...fieldsFor(k)]));
export const SUMMARY_FIELDS = Object.freeze([...ALL_FIELDS].filter(k => !NOT_EXPORTED.has(k)).concat("actor", "handout"));
