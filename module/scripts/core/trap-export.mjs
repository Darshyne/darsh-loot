/**
 * Lot 4d (TRP-42, TRP-43, TRP-94): a trap's settings as a file, and back. Pure: no Foundry global — what depends on the world (which
 * module is premium, which actor exists) is passed in.
 *
 * The file (version 1):
 * ```
 * { format: "darsh-loot.trap", version: 1, module: "0.28.0", kind: "zone", variant: "trap", name: "…",
 *   settings: { …the draft's settings… },
 *   actor: { link: { uuid, module, name } } | { data: { …a hand-made actor… } } | null,
 *   handout: { src, caption } | null,
 *   left: ["…what was left out…"] }
 * ```
 * Never in the file:
 * - the trap's **state** (armed, disarmed, last time it went off, found by the players): an imported trap keeps the state of the
 *   place it is imported into;
 * - the **scene's ids** (trigger elsewhere, origin, old effect area): they mean nothing in another scene;
 * - anything from a **premium module** (decision 8 of the lot 4 study): an actor from a module's compendium, or a world actor imported
 *   from a premium module's compendium, goes as a link only — never its text, its image or its data; a path under `modules/<premium>/`
 *   (image, ambience image) is removed; an item of a hand-made actor that comes from a premium module is left out.
 * The area drawn on the scene (lot 4b) is not in version 1.
 */
import { fieldsFor, setDraftValue } from "./trap-draft.mjs";

export const FORMAT = "darsh-loot.trap";
export const VERSION = 1;

/** Draft paths that are state or scene ids: never exported. */
const NOT_EXPORTED = new Set(["armed", "disarmed", "triggeredAt", "triggerRegion", "source.uuid", "effectRegion", "enabled", "actor",
  "handout"]);
const HIDDEN_KEYS = ["enabled", "skill", "dc", "passive", "radius", "text"];   // `found` is state

/* -------------------------------------------- */
/*  Where a document comes from                 */
/* -------------------------------------------- */

/** The package of a compendium UUID (`Compendium.<package>.<pack>.…`), or null. */
export function packageOf(uuid) {
  const m = (typeof uuid === "string") ? /^Compendium\.([^.]+)\./.exec(uuid) : null;
  return m ? m[1] : null;
}

/** The premium module a file path lives under (`modules/<id>/…`), or null. */
function premiumPath(path, isPremium) {
  const m = (typeof path === "string") ? /^(?:\/)?modules\/([^/]+)\//.exec(path) : null;
  return (m && isPremium(m[1])) ? m[1] : null;
}

/**
 * How the trap actor goes into the file.
 * @param {object|null} actor   `{ uuid, name, source, data }`: its UUID, name, `_stats.compendiumSource`, and `toObject()` (world actor)
 * @param {(id: string) => boolean} isPremium  is this package a premium module (`protected`)?
 * @returns {{ link?: object, data?: object, left: string[] }}
 */
export function actorEntry(actor, isPremium) {
  if ( !actor?.uuid ) return { left: [] };
  const own = packageOf(actor.uuid);
  // An actor of a compendium (not the world's own compendium): it exists wherever that package is installed.
  if ( own && (own !== "world") ) return { link: { uuid: actor.uuid, module: own, name: actor.name ?? "" }, left: [] };
  const from = packageOf(actor.source);
  // A world actor imported from a premium module: its link only, never its data (TRP-94).
  if ( from && isPremium(from) ) return { link: { uuid: actor.source, module: from, name: actor.name ?? "" }, left: [] };
  if ( !actor.data ) return { left: [] };
  return cleanActor(actor.data, isPremium);
}

/** A hand-made actor for the file: no ownership, folder or sort; no premium path; no item from a premium module. */
function cleanActor(data, isPremium) {
  const left = [];
  const copy = structuredClone(data);
  delete copy.ownership; delete copy.folder; delete copy.sort; delete copy._stats;
  copy.items = (copy.items ?? []).filter(item => {
    const pkg = packageOf(item?._stats?.compendiumSource);
    if ( pkg && isPremium(pkg) ) { left.push(`item:${item.name}`); return false; }
    delete item._stats;
    return true;
  });
  for ( const effect of copy.effects ?? [] ) delete effect._stats;
  stripPaths(copy, isPremium, left);
  return { data: copy, left };
}

/** Empties every string that is a path under a premium module (in place). */
function stripPaths(obj, isPremium, left, where="") {
  for ( const [key, value] of Object.entries(obj ?? {}) ) {
    const path = where ? `${where}.${key}` : key;
    if ( typeof value === "string" ) {
      if ( premiumPath(value, isPremium) ) { obj[key] = ""; left.push(`path:${path}`); }
    } else if ( value && (typeof value === "object") ) stripPaths(value, isPremium, left, path);
  }
}

/* -------------------------------------------- */
/*  Export                                      */
/* -------------------------------------------- */

const getPath = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);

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

function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => (o[k] ??= {}), obj)[last] = value;
}

/**
 * The file of a trap.
 * @param {object} draft            core/trap-draft.mjs `toDraft`
 * @param {object} context
 * @param {string} context.name     the trap's name as the window shows it
 * @param {object|null} context.actor  see `actorEntry`
 * @param {(id: string) => boolean} context.isPremium
 * @param {string} [context.version]  the module's version
 * @returns {object}
 */
export function exportTrap(draft, { name="", actor=null, isPremium=() => false, version="" }={}) {
  const entry = actorEntry(actor, isPremium);
  const left = [...entry.left];
  let handout = null;
  if ( draft.handout?.src || draft.handout?.caption ) {
    handout = { src: draft.handout.src ?? "", caption: draft.handout.caption ?? "" };
    if ( premiumPath(handout.src, isPremium) ) { handout.src = ""; left.push("path:handout.src"); }
  }
  const settings = exportedSettings(draft);
  if ( !entry.link && !entry.data ) delete settings.activity;   // an activity means nothing without its actor
  return {
    format: FORMAT, version: VERSION, module: version, kind: draft.kind, variant: draft.variant ?? "trap", name,
    settings,
    actor: entry.link ? { link: entry.link } : entry.data ? { data: entry.data } : null,
    handout: (handout?.src || handout?.caption) ? handout : null,
    left
  };
}

/** A file name for the download: the trap's name, letters, digits and dashes only. */
export function exportFileName(name) {
  const base = String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `trap-${base || "export"}.json`;
}

/* -------------------------------------------- */
/*  Import                                      */
/* -------------------------------------------- */

/**
 * Reads a file's text.
 * @returns {{ file?: object, error?: "json"|"format"|"version", detail?: string }}
 */
export function parseTrapFile(text) {
  let file;
  try { file = JSON.parse(text); }
  catch(err) { return { error: "json", detail: err.message }; }   // not JSON: the dialog tells the GM
  if ( !file || (typeof file !== "object") || (file.format !== FORMAT) ) return { error: "format" };
  if ( !Number.isInteger(file.version) || (file.version < 1) || (file.version > VERSION) ) return { error: "version" };
  return { file };
}

/** The draft paths a file's settings hold (`hidden.dc`…), with their values. Unknown keys are kept: the plan sorts them out. */
function flatSettings(settings) {
  const out = [];
  for ( const [key, value] of Object.entries(settings ?? {}) ) {
    if ( key === "source" ) {
      for ( const [k, v] of Object.entries(value?.hidden ?? {}) ) out.push([`source.hidden.${k}`, v, "source.hidden"]);
    } else if ( key === "hidden" ) {
      for ( const [k, v] of Object.entries(value ?? {}) ) out.push([`hidden.${k}`, v, "hidden"]);
    } else out.push([key, value, key]);
  }
  return out;
}

/**
 * What an import does on a window's draft: what it sets, what this place cannot carry, what is missing.
 * @param {object} file     a parsed file (`parseTrapFile`)
 * @param {object} draft    the target's draft
 * @param {object} [found]
 * @param {string|null} [found.actor]  the UUID of the linked actor if it exists in this world, null if not found; for an embedded actor,
 *                                     the UUID of a world actor that is the same one (same id), else null (it is created at « Save »)
 * @returns {{ draft: object, set: string[], notCarried: string[], missing: object[], embedded: object|null, kindDiffers: boolean,
 *   variantDiffers: boolean }}
 */
export function importPlan(file, draft, { actor=null }={}) {
  const fields = fieldsFor(draft.kind, draft.variant);
  let next = structuredClone(draft);
  const set = [], notCarried = [], missing = [];
  for ( const [path, value, top] of flatSettings(file.settings) ) {
    if ( NOT_EXPORTED.has(top) || path.endsWith(".found") ) continue;
    if ( !fields.has(top) ) { if ( knownField(top) && !notCarried.includes(top) ) notCarried.push(top); continue; }
    const before = getPath(next, path);
    if ( before === undefined ) continue;   // unknown sub-key: ignored
    next = setDraftValue(next, path, value);
    if ( !set.includes(top) ) set.push(top);
  }
  if ( fields.has("enabled") ) next.enabled = true;   // importing a trap onto a container, a door or a token traps it
  let embedded = null;
  const link = file.actor?.link, data = file.actor?.data;
  if ( link || data ) {
    if ( !fields.has("actor") ) notCarried.push("actor");
    else if ( link && actor ) { next = setDraftValue(next, "actor", actor); set.push("actor"); }
    else if ( link ) { next = setDraftValue(setDraftValue(next, "actor", null), "activity", ""); missing.push({ ...link }); }
    else if ( actor ) { next = setDraftValue(next, "actor", actor); set.push("actor"); }
    else { embedded = data; set.push("actor"); }
  }
  if ( fields.has("handout") && file.handout ) {
    next = setDraftValue(setDraftValue(next, "handout.src", file.handout.src ?? ""), "handout.caption", file.handout.caption ?? "");
    set.push("handout");
  } else if ( file.handout ) notCarried.push("handout");
  if ( (fields.has("label")) && file.name && !set.includes("label") ) { next = setDraftValue(next, "label", file.name); set.push("label"); }
  return { draft: next, set, notCarried, missing, embedded,
    kindDiffers: file.kind !== draft.kind, variantDiffers: (file.variant ?? "trap") !== (draft.variant ?? "trap") };
}

/** A field some carrier has (so worth telling the GM this place does not), as opposed to an unknown key. */
const ALL_FIELDS = new Set(["zone", "container", "door", "token", "prototype"].flatMap(k => [...fieldsFor(k)]));
const knownField = key => ALL_FIELDS.has(key);
