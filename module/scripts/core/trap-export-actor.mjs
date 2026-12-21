/**
 * Lot 4d (TRP-43, TRP-94): a trap actor as it may travel in a trap file — built from an allow-list both ways. A trap file is passed
 * between GMs: on export it is public (nothing premium may leave), on import it is untrusted (nothing but a plain trap NPC may enter).
 * Pure: which package is premium is passed in (`isPremium(id)`).
 *
 * Kept: the actor's name, image, `system` (without its biography), its items of the types a trap uses (name, type, image, `system`
 * with its activities), their effects reduced to their changes, the prototype token's look, and this module's own flags.
 * Never kept: `_id`, ownership, folder, sort, `_stats`, other modules' flags (macros, onUse…), effect flags, items of other types.
 * Premium: an actor or item whose compendium source, duplicate source or `flags.core.sourceId` is a premium package; any reference to
 * a path under `modules/<premium>/`, HTML included.
 */
const MODULE_ID = "darsh-loot";

/** The item types a trap actor strikes with. */
export const ITEM_TYPES = Object.freeze(["weapon", "feat", "spell", "consumable", "equipment", "tool"]);

const isObject = v => !!v && (typeof v === "object") && !Array.isArray(v);
const text = (v, max=200) => (typeof v === "string") ? v.slice(0, max) : "";

/** The package of a compendium UUID (`Compendium.<package>.<pack>.…`), or null. */
export function packageOf(uuid) {
  const m = (typeof uuid === "string") ? /^Compendium\.([^.]+)\./.exec(uuid) : null;
  return m ? m[1] : null;
}

/** Every source a document records: compendium source, duplicate source, the old `flags.core.sourceId`. */
export const sourcesOf = data => [data?._stats?.compendiumSource, data?._stats?.duplicateSource, data?.flags?.core?.sourceId]
  .filter(s => typeof s === "string" && s);

/** The first source of a document that is a premium package's, or null. */
export function premiumSource(data, isPremium) {
  return sourcesOf(data).find(s => { const pkg = packageOf(s); return pkg && (pkg !== "world") && isPremium(pkg); }) ?? null;
}

/* -------------------------------------------- */
/*  Premium paths                               */
/* -------------------------------------------- */

const PATH = /(?:\/)?modules\/([^/"'\s)<>]+)\/[^"'\s)<>]*/g;

/** A string without any reference to a premium module's files (a whole path emptied; an `<img>` or a path inside HTML removed). */
export function stripPremiumText(value, isPremium) {
  if ( typeof value !== "string" || !value.includes("modules/") ) return value;
  const premium = id => isPremium(id);
  let out = value.replace(/<img\b[^>]*>/gi, tag => {
    for ( const m of tag.matchAll(PATH) ) if ( premium(m[1]) ) return "";
    return tag;
  });
  out = out.replace(PATH, (whole, id) => premium(id) ? "" : whole);
  return out;
}

/** Every string of an object, premium references removed (in place); each removal noted in `left`. */
export function stripPremium(obj, isPremium, left, where="") {
  for ( const [key, value] of Object.entries(obj ?? {}) ) {
    const path = where ? `${where}.${key}` : key;
    if ( typeof value === "string" ) {
      const clean = stripPremiumText(value, isPremium);
      if ( clean !== value ) { obj[key] = clean; left.push(`path:${path}`); }
    } else if ( value && (typeof value === "object") ) stripPremium(value, isPremium, left, path);
  }
}

/* -------------------------------------------- */
/*  The allow-list                              */
/* -------------------------------------------- */

const ownFlags = flags => (isObject(flags?.[MODULE_ID]) ? { [MODULE_ID]: structuredClone(flags[MODULE_ID]) } : {});
const CHANGE_KEYS = ["key", "mode", "value", "priority"];

function effectOf(effect) {
  if ( !isObject(effect) ) return null;
  const changes = (Array.isArray(effect.changes) ? effect.changes : []).filter(isObject)
    .map(c => Object.fromEntries(CHANGE_KEYS.filter(k => k in c).map(k => [k, (k === "value") ? String(c[k]) : c[k]])));
  return {
    name: text(effect.name), img: text(effect.img, 500), changes, disabled: effect.disabled === true, transfer: effect.transfer !== false,
    statuses: (Array.isArray(effect.statuses) ? effect.statuses : []).filter(s => typeof s === "string"),
    duration: isObject(effect.duration) ? structuredClone(effect.duration) : {}, description: text(effect.description, 5000)
  };
}

function itemOf(item) {
  if ( !isObject(item) || !ITEM_TYPES.includes(item.type) ) return null;
  return {
    name: text(item.name) || "?", type: item.type, img: text(item.img, 500),
    system: isObject(item.system) ? structuredClone(item.system) : {},
    effects: (Array.isArray(item.effects) ? item.effects : []).map(effectOf).filter(Boolean),
    flags: ownFlags(item.flags)
  };
}

function tokenOf(token) {
  if ( !isObject(token) ) return {};
  const texture = isObject(token.texture) ? token.texture : {};
  const out = { name: text(token.name), texture: { src: text(texture.src, 500) } };
  for ( const k of ["scaleX", "scaleY"] ) if ( Number.isFinite(texture[k]) ) out.texture[k] = texture[k];
  for ( const k of ["width", "height", "disposition"] ) if ( Number.isFinite(token[k]) ) out[k] = token[k];
  out.flags = ownFlags(token.flags);
  return out;
}

/**
 * A trap actor reduced to the allow-list: an NPC, or null for anything else.
 * @param {object} data       an actor's `toObject()` (export) or a file's actor (import)
 * @param {object} [options]
 * @param {(id: string) => boolean} [options.isPremium]  premium packages (export: items from one are left out; paths removed)
 * @param {string[]} [options.left]   receives what was left out (`item:<name>`, `path:<field>`)
 */
export function trapActorData(data, { isPremium=() => false, left=[] }={}) {
  if ( !isObject(data) || (data.type !== "npc") ) return null;
  const system = isObject(data.system) ? structuredClone(data.system) : {};
  if ( isObject(system.details) ) delete system.details.biography;
  const items = [];
  for ( const raw of Array.isArray(data.items) ? data.items : [] ) {
    if ( isObject(raw) && premiumSource(raw, isPremium) ) { left.push(`item:${text(raw.name)}`); continue; }
    const item = itemOf(raw);
    if ( item ) items.push(item);
    else if ( isObject(raw) ) left.push(`item:${text(raw.name)}`);
  }
  const out = {
    name: text(data.name) || "?", type: "npc", img: text(data.img, 500), system, items,
    effects: (Array.isArray(data.effects) ? data.effects : []).map(effectOf).filter(Boolean),
    prototypeToken: tokenOf(data.prototypeToken), flags: ownFlags(data.flags)
  };
  stripPremium(out, isPremium, left);
  return out;
}

/** The activity ids an actor's items carry (`system.activities` keys). */
export const activityIdsOf = data => new Set((data?.items ?? []).flatMap(i => Object.keys(isObject(i.system?.activities) ? i.system.activities : {})));
