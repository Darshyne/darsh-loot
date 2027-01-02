/**
 * Lot 4d (TRP-42, TRP-43, TRP-94): a trap's settings as a file, and back. Pure: no Foundry global — what depends on the world (which
 * actor a link resolves to here, its activities) is passed in. A trap file is passed between GMs: **public** on export, **untrusted** on
 * import.
 *
 * The file:
 * ```
 * { format: "darsh-loot.trap", version: 1, module: "0.28.0", kind: "zone", variant: "trap", name: "…",
 *   settings: { …the draft's settings… },
 *   actor: { name, link?: { uuid, module } } | null,
 *   area: { id, rotation, length } | null,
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
 * - the **trap actor** itself (owner, 2026-12-21, « Route 1 »): only its compendium link, or its name (core/trap-export-link.mjs);
 * - a path into a premium package's files, or any path that is not local to this Foundry.
 * The area hit (lot 4b) travels as its layout only (core/trap-export-area.mjs); a custom area drawn by hand does not.
 */
import { fieldsFor, fromDraft, setDraftValue, numberProblem, PREFIX } from "./trap-draft.mjs";
import { normalizeTrap, SIZES } from "./traps.mjs";
import { isDisarmCheck } from "./trap-disarm.mjs";
import { isHiddenSkill } from "./hidden.mjs";
import { FX_MODES } from "./trap-fx.mjs";
import { packageOf, compendiumLink, actorName, localPath, stripPremiumText, inertText, MAX_FILE } from "./trap-export-link.mjs";
import { areaEntry, importArea } from "./trap-export-area.mjs";

export { packageOf };
export const FORMAT = "darsh-loot.trap";
export const VERSION = 1;

/** Draft paths that are state or scene ids, or that travel apart: never in `settings`. */
const NOT_EXPORTED = new Set(["armed", "disarmed", "triggeredAt", "triggerRegion", "source.uuid", "effectRegion", "enabled", "actor", "effectOn",
  "direction", "handout"]);
const HIDDEN_KEYS = ["enabled", "skill", "dc", "passive", "radius", "text"];   // `found` is state

/* -------------------------------------------- */
/*  The actor                                   */
/* -------------------------------------------- */

/**
 * How the trap actor goes into the file: its compendium link when it has one, else its name only (never its data).
 * @param {{ uuid: string, name: string, sources?: string[] }|null} actor  the actor in « Which trap », its recorded sources
 * @returns {{ name: string, link?: { uuid: string, module: string } }|null}
 */
export function actorEntry(actor) {
  if ( !actor?.uuid ) return null;
  const link = compendiumLink(actor.uuid, actor.sources ?? []);
  return link ? { name: actorName(actor.name), link } : { name: actorName(actor.name) };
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

/** A path kept in the file: local and not premium, else emptied (and noted in `left`). */
function keptPath(src, where, left) {
  if ( !src ) return "";
  if ( localPath(src) && (stripPremiumText(src) === src) ) return src;
  left.push(`path:${where}`);
  return "";
}

/**
 * The file of a trap.
 * @param {object} draft            core/trap-draft.mjs `toDraft`
 * @param {object} context
 * @param {string} context.name     the trap's name as the window shows it
 * @param {object|null} context.actor  see `actorEntry`
 * @param {object|string|null} [context.area]  the window's layout, « custom », or null (core/trap-export-area.mjs `areaEntry`)
 * @param {string} [context.version]  the module's version
 */
export function exportTrap(draft, { name="", actor=null, area=null, version="" }={}) {
  const entry = actorEntry(actor);
  const left = [];
  const layout = areaEntry(area);
  if ( layout.left ) left.push("area");
  let handout = null;
  if ( draft.handout?.src || draft.handout?.caption ) {
    handout = { src: keptPath(draft.handout.src ?? "", "handout.src", left), caption: stripPremiumText(draft.handout.caption ?? "") };
  }
  const settings = exportedSettings(draft);
  for ( const key of ["hidden", "source"] ) if ( settings[key] ) stripTexts(settings[key]);
  // Lot 4c: a chosen animation or sound file that cannot travel goes back to « Automatic ».
  for ( const key of FX_KEYS ) {
    const fx = settings[key];
    if ( fx?.src && !keptPath(fx.src, `${key}.src`, left) ) settings[key] = { mode: "auto", src: "" };
  }
  // An activity means something only with a link the other world can resolve.
  if ( settings.activity && !entry?.link ) { delete settings.activity; left.push("activity"); }
  else if ( !entry ) delete settings.activity;
  return {
    format: FORMAT, version: VERSION, module: version, kind: draft.kind, variant: draft.variant ?? "trap", name,
    settings, actor: entry, area: layout.area,
    handout: (handout?.src || handout?.caption) ? handout : null,
    left
  };
}

const FX_KEYS = ["animation", "sound"];

function stripTexts(obj) {
  for ( const [k, v] of Object.entries(obj) ) {
    if ( typeof v === "string" ) obj[k] = stripPremiumText(v);
    else if ( v && (typeof v === "object") ) stripTexts(v);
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
 * @returns {{ file?: object, error?: "size"|"json"|"format"|"version", detail?: string }}
 */
export function parseTrapFile(text) {
  if ( (typeof text !== "string") || (text.length > MAX_FILE) ) return { error: "size" };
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
const BOOLEANS = new Set(["hidden.enabled", "source.likeTrigger", "source.hidden.enabled", "noImage", "eachRound", "destructible"]);
const ENUMS = {
  activation: v => ACTIVATIONS.includes(v),
  trigger: v => normalizeTrap({ trigger: v }).trigger === v,
  rearm: v => normalizeTrap({ rearm: v }).rearm === v,
  failure: v => ["trigger", "nothing"].includes(v),
  minSize: v => SIZES.includes(v),
  disarmCheck: isDisarmCheck,
  effectMode: v => ["opener", "openerAround"].includes(v),   // lot 4b (TRP-82)
  "animation.mode": v => FX_MODES.includes(v),   // lot 4c (TRP-70)
  "sound.mode": v => FX_MODES.includes(v),
  "hidden.skill": isHiddenSkill,
  "source.hidden.skill": isHiddenSkill
};
const NUMBERS = new Set(["initiative", "height", "delay", "disarmDc", "hidden.dc", "hidden.passive", "hidden.radius", "source.hidden.dc",
  "source.hidden.passive", "source.hidden.radius"]);

/** Upper bounds a file must keep where the window has none (it still accepts more when typed): height in scene units, delay in minutes. */
const IMPORT_MAX = { height: 1000, delay: 525600 };   // 1,000 units; one year

/** Does this value from a file fit the window's field exactly (type, bounds, choices)? A value that does not is refused, not coerced. */
export function valueFits(path, value) {
  if ( (path === "disarmDc") && (value === null) ) return true;   // TRP-176: no DC
  if ( NUMBERS.has(path) ) return (typeof value === "number") && Number.isFinite(value) && !numberProblem(path, value)
    && !(value > (IMPORT_MAX[path] ?? Infinity));
  if ( BOOLEANS.has(path) ) return typeof value === "boolean";
  if ( path in ENUMS ) return (typeof value === "string") && ENUMS[path](value);
  if ( path in STRINGS ) return (typeof value === "string") && (value.length <= STRINGS[path]);
  if ( (path === "animation.src") || (path === "sound.src") ) return localPath(value);
  if ( path === "sound.volume" ) return (typeof value === "number") && (value >= 0) && (value <= 1);   // TRP-227
  return false;
}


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
      // TRP-136: a file written before the box describes an origin found on its own.
      const like = value?.likeTrigger ?? (hidden ? false : undefined);
      if ( like !== undefined ) out.push(["source.likeTrigger", like, "source.likeTrigger"]);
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
 * The trap actor of a file, on a target that has « Which trap »: relinked when the link resolves here (its activity kept only if that
 * actor has it), else « Which trap » is emptied and the GM is told to choose — a link not installed, or a hand-made
 * actor (its name only: made here or in another world, the file does not say).
 */
function importActor(file, next, { actor, activities }, out) {
  const name = actorName(file.actor?.name ?? file.actor?.link?.name);
  const link = file.actor?.link;
  const wanted = file.settings?.activity;
  if ( link && actor ) {
    next = setDraftValue(next, "actor", actor);
    out.set.push("actor");
    const fits = valueFits("activity", wanted) && (activities?.has(wanted) ?? false);
    if ( (wanted !== undefined) && !fits ) push(out.refused, "activity");
    return setDraftValue(next, "activity", fits ? wanted : "");
  }
  out.missing.push(link
    ? { name, module: String(packageOf(link.uuid) ?? ""), made: false }
    : { name, module: "", made: true });
  return setDraftValue(setDraftValue(next, "actor", null), "activity", "");
}

/** The texts a file may set (made inert, shown to the GM). */
const TEXTS = new Set(["label", "hidden.text", "source.hidden.text"]);

/** The ambience image of a file: a plain object with a local path and a text caption, else refused (never read as « empty »). */
function importHandout(handout, next, fields, out) {
  if ( !fields.has("handout") ) { push(out.notCarried, "handout"); return next; }
  const plain = handout && (typeof handout === "object") && !Array.isArray(handout);
  const src = plain ? (handout.src ?? "") : null, caption = plain ? (handout.caption ?? "") : null;
  if ( !plain || !localPath(src) || (typeof caption !== "string") ) { push(out.refused, "handout"); return next; }
  const text = inertText(caption.slice(0, 500));
  if ( text ) out.texts.push({ field: "handout", text });
  out.set.push("handout");
  return setDraftValue(setDraftValue(next, "handout.src", src), "handout.caption", text);
}

/**
 * What an import does on a window's draft: what it sets, what this place does not have, what is refused, what is missing.
 * @param {object} file     a parsed file (`parseTrapFile`)
 * @param {object} draft    the target's draft
 * @param {object} [found]  what the caller found in this world for the file's actor link
 * @param {string|null} [found.actor]   the UUID of the linked actor if it is an Actor of a compendium here, else null
 * @param {Set<string>|null} [found.activities]  that actor's activity ids
 * @param {object|null} [found.area]  the target window's runtime/trap-area.mjs `areaInfo` (null: no area block)
 * @returns {{ draft: object, set: string[], notCarried: string[], refused: string[], missing: object[], checks: string[],
 *   area: object|null, kindDiffers: boolean, variantDiffers: boolean }}
 *   `missing`: `{ name, module, made }` — `made`: a hand-made actor (name only); `checks`: the DC fields the file set;
 *   `texts`: `{ field, text }`, the texts taken (made inert), for the GM to read before « Import »
 */
export function importPlan(file, draft, { actor=null, activities=null, area: info=null }={}) {
  const fields = fieldsFor(draft.kind, draft.variant);
  let next = structuredClone(draft);
  const out = { set: [], notCarried: [], refused: [], missing: [], texts: [] };
  for ( const [path, value, top] of flatSettings(file.settings) ) {
    if ( NOT_EXPORTED.has(top) || (top === "activity") || path.endsWith(".found") || ((getPath(draft, path) === undefined) && (path !== "sound.volume")) ) continue;
    if ( !fields.has(top) ) { push(out.notCarried, top); continue; }
    if ( !valueFits(path, value) ) { push(out.refused, top); continue; }
    const text = TEXTS.has(path) ? inertText(value) : value;
    if ( TEXTS.has(path) && text ) out.texts.push({ field: top, text });
    next = setDraftValue(next, path, (path === "sound.volume") ? value * 100 : text);   // typed in percents
    push(out.set, top);
  }
  const checks = CHECK_PATHS.filter(p => out.set.includes(p.split(".")[0]) && (getPath(file.settings, p) !== undefined)
    && valueFits(p, getPath(file.settings, p)));
  if ( fields.has("enabled") ) next.enabled = true;   // importing a trap onto a container, a door or a token traps it
  if ( file.actor && (typeof file.actor === "object") ) {
    if ( fields.has("actor") ) next = importActor(file, next, { actor, activities }, out);
    else push(out.notCarried, "actor");
  }
  if ( (file.handout !== undefined) && (file.handout !== null) ) next = importHandout(file.handout, next, fields, out);
  let area = null;
  if ( (file.area !== undefined) && (file.area !== null) ) {
    const got = importArea(file.area, next, info);
    if ( got.status === "set" ) { ({ area, draft: next } = got); out.set.push("area"); }
    else push(got.status === "refused" ? out.refused : out.notCarried, "area");
  }
  if ( fields.has("label") && !out.set.includes("label") && !out.refused.includes("label") && valueFits("label", file.name) && file.name ) {
    next = setDraftValue(next, "label", inertText(file.name));
    out.set.push("label");
    out.texts.push({ field: "label", text: inertText(file.name) });
  }
  return { draft: next, ...out, checks, area,
    kindDiffers: file.kind !== draft.kind, variantDiffers: (file.variant ?? "trap") !== (draft.variant ?? "trap") };
}

/* -------------------------------------------- */
/*  The DCs an import brings (lot 4d review §3) */
/* -------------------------------------------- */

/** The fields the active GM reads from a trap actor's text (runtime/traps.mjs `applyTrapChecks`), and the flag that says from which. */
const CHECK_PATHS = ["hidden.skill", "hidden.dc", "disarmDc", "disarmCheck", "failure"];
export const checksFlag = kind => `flags.darsh-loot.${(kind === "zone") ? "checksFrom" : "trapChecksFrom"}`;

/**
 * The writes of a « Save » whose DCs must win over the actor's text: the DC fields an import brought (`imported`, from `importPlan`'s
 * `checks`; none brought, nothing is frozen), or all of them when the same « Save » sets the actor and one of those fields. Those
 * fields are written as the draft has them and the checks are marked as taken from that actor — the active GM then does not read them
 * again.
 * @param {string} kind
 * @param {object} changes   core/trap-draft.mjs `draftChanges`
 * @param {object} draft     the draft saved
 * @param {{ imported?: string[] }} [options]  the DC fields (draft paths) the import set
 * @returns {object}  the changes, completed
 */
export function keepChecks(kind, changes, draft, { imported=[] }={}) {
  const actor = draft.actor;
  if ( !actor || !(PREFIX[kind] && fieldsFor(kind, draft.variant).has("actor")) ) return changes;
  const paths = CHECK_PATHS.map(p => PREFIX[kind] + p);
  const all = fromDraft(kind, draft);
  const own = paths.filter(p => p in all);
  const touched = own.some(p => p in changes) && ((PREFIX[kind] + "actor") in changes);
  const brought = Array.isArray(imported) ? own.filter(p => imported.includes(p.slice(PREFIX[kind].length))) : [];
  if ( !brought.length && !touched ) return changes;
  const out = { ...changes };
  for ( const p of (touched ? own : brought) ) out[p] = all[p];
  out[checksFlag(kind)] = actor;
  return out;
}

/**
 * What a file's `left` names, for the GM: whether a file path was removed, the settings dropped. Read from a file too (untrusted):
 * known entries only, at most 50 read.
 * @returns {{ paths: boolean, fields: string[] }}
 */
export function leftOutOf(left) {
  const fields = new Set();
  let paths = false;
  for ( const entry of (Array.isArray(left) ? left.slice(0, 50) : []) ) {
    if ( typeof entry !== "string" ) continue;
    if ( entry.startsWith("path:") ) paths = true;
    else if ( SUMMARY_FIELDS.includes(entry) ) fields.add(entry);
  }
  return { paths, fields: [...fields] };
}

/** Every field an import summary may name (its label key is `DLO.TrapExport.Field.<key with _ for .>`). */
const ALL_FIELDS = new Set(["zone", "container", "door", "token", "prototype"].flatMap(k => [...fieldsFor(k)]));
export const SUMMARY_FIELDS = Object.freeze([...ALL_FIELDS].filter(k => !NOT_EXPORTED.has(k)).concat("actor", "handout", "area"));
