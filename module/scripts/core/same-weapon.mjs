/**
 * Which weapon received joins a line the character already has (journal §3.8, §3.10: a dagger thrown then picked up). Pure rules on
 * plain item data (`toObject()`), tested by tests/same-weapon.test.mjs. When in doubt the two stay apart: one line too many can be
 * tidied by hand, a weapon merged into a different one is lost.
 */

/** System fields that say where a weapon is and how many there are, not what it is. */
const PLACE_FIELDS = new Set(["quantity", "container", "equipped", "attuned"]);

/**
 * Flags that say nothing about the weapon: dnd5e's memory of the last attack (written on the line by every attack, a throw included),
 * the creature the gear was taken from, and how a creature hands it over (`gear`, set on a weapon stuck in it); what the translation
 * module Babele notes on an item, and the source that older versions of Foundry wrote.
 */
const MEMORY_FLAGS = { dnd5e: ["last", "gearSource", "gear"], babele: ["translated", "hasTranslation", "originalName", "originalPayload", "lang"],
  core: ["sourceId"] };

/** The book's measures that a translation writes in metric: 5 ft = 1.5 m, 1 mile = 1.5 km, 1 lb = 0.5 kg. */
const METRIC = { m: ["ft", 0.3], km: ["mi", 1.5], kg: ["lb", 0.5] };
const MEASURES = new Set(["value", "long", "reach", "size", "width", "height"]);

const limited = uses => !!uses?.max && (String(uses.max) !== "0");

/**
 * Can this weapon share a line at all? Not when a line holds something that belongs to one weapon only: a stolen mark, an enchantment,
 * an attunement, uses to spend — nor when it is not identified (joining would tell the player that the two are the same).
 */
export function mayShareLine(data) {
  const system = data.system ?? {};
  return (data.type === "weapon") && (system.identified !== false) && !system.attunement && !system.attuned
    && !limited(system.uses) && !Object.values(system.activities ?? {}).some(a => limited(a?.uses))
    && !(data.effects ?? []).some(e => e.type === "enchantment") && !data.flags?.["darsh-loot"]?.stolen;
}

/** A measure in the book's units, whichever the translation wrote: { value: 1.5, units: "m" } → { value: 5, units: "ft" }. */
function imperial(value) {
  const [units, factor] = Object.hasOwn(METRIC, value.units ?? "") ? METRIC[value.units] : [];
  if ( !units ) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => {
    if ( k === "units" ) return [k, units];
    if ( !MEASURES.has(k) || !v || !Number.isFinite(Number(v)) ) return [k, v];
    const converted = Math.round((Number(v) / factor) * 100) / 100;
    return [k, (typeof v === "string") ? String(converted) : converted];
  }));
}

/** The same value whatever the order of keys and of plain lists (properties, damage types); empty objects and unset keys left out. */
function canonical(value) {
  if ( Array.isArray(value) ) {
    const list = value.map(v => canonical(v) ?? null);
    return list.some(v => v && (typeof v === "object")) ? list : list.sort();
  }
  if ( !value || (typeof value !== "object") ) return value;
  value = imperial(value);
  const entries = Object.keys(value).sort().map(k => [k, canonical(value[k])]).filter(([, v]) => v !== undefined);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

/** What an effect changes, without the ids: dnd5e draws new ones each time it reads an effect kept in the old format. */
const changesOf = effect => (effect.system?.changes ?? effect.changes ?? []).map(({ _id, ...change }) => change);

/** Everything that makes a weapon what it is, as text. */
function fingerprint(data) {
  const system = Object.fromEntries(Object.entries(data.system ?? {}).filter(([k]) => !PLACE_FIELDS.has(k)));
  // dnd5e adds `gear` to what an NPC carries and removes it elsewhere (physical-item.mjs `preCreateGear`).
  system.properties = [...(system.properties ?? [])].filter(p => p !== "gear");
  const flags = Object.fromEntries(Object.entries(data.flags ?? {}).map(([scope, own]) => [scope,
    Object.fromEntries(Object.entries(own ?? {}).filter(([k]) => !MEMORY_FLAGS[scope]?.includes(k)))]));
  // dnd5e copies the item's « magical » property onto each effect when the item is created: compared with the item's properties.
  const effects = (data.effects ?? []).map(({ _stats, changes, ...effect }) => ({ ...effect,
    system: { ...effect.system, magical: undefined, changes: changesOf({ changes, ...effect }) } }));
  return JSON.stringify(canonical({ name: data.name, img: data.img, source: data._stats?.compendiumSource ?? null, system, flags, effects }));
}

/**
 * Are these two items (of any type) the same thing, quantity and place aside? Asked when a shop stacks what it sells or buys back
 * (issue #34): a custom item that kept the name and the source of its base item must not disappear into an ordinary stack.
 * The stall's own marks (`flags.darsh-loot.shop`) say nothing about the item. Its text counts: it may be all that the GM changed.
 */
export function sameItem(a, b) {
  const bare = data => ({ ...data, flags: { ...data.flags, "darsh-loot": { ...data.flags?.["darsh-loot"], shop: undefined } } });
  return (a.type === b.type) && (fingerprint(bare(a)) === fingerprint(bare(b)));
}

/** What is read on an item and does not make it work, at any depth: its texts, its names, the page of the book, where it is, what is spent. */
const TEXTS = new Set(["description", "unidentified", "chatFlavor", "name", "condition", "special", "source", "identifier", "img", "sort", "spent",
  ...PLACE_FIELDS]);

function withoutTexts(value) {
  if ( Array.isArray(value) ) return value.map(withoutTexts);
  if ( !value || (typeof value !== "object") ) return value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !TEXTS.has(k)).map(([k, v]) => [k, withoutTexts(v)]));
}

/** The same value of an effect, or the same distance in feet and in metres: an effect does not say its unit (Speed -5 → -1.5). */
function sameValue(a, b) {
  if ( JSON.stringify(a) === JSON.stringify(b) ) return true;
  const [x, y] = [Number(a), Number(b)];
  return Number.isFinite(x) && Number.isFinite(y) && [[x, y], [y, x]].some(([feet, metres]) => Math.abs((feet * METRIC.m[1]) - metres) < 0.005);
}

/** The same name, or the two names of one item in two languages. Renamed within one language: another name. */
function sameName(a, b) {
  if ( a.name === b.name ) return true;
  const [x, y] = [a, b].map(({ name, flags }) => flags?.babele?.hasTranslation
    ? { original: flags.babele.originalName ?? name, lang: flags.babele.lang ?? "?" } : { original: name, lang: "" });
  const oneLanguage = (x.lang === y.lang) || (x.lang && y.lang && [x.lang, y.lang].includes("?"));
  return !oneLanguage && (x.original === y.original);
}

/**
 * Is this item still the one its compendium describes, as far as what makes it work goes (issue #34)? Its name, its image, its damage,
 * properties, bonuses, activities and effects count; not its texts, its flags, the language or the units it is written in, nor what was
 * spent of it: a module or its translation updated after the import would otherwise make a creature's own weapon look changed by the GM.
 */
export function unchanged(item, original) {
  const works = ({ type, img, _stats, system, effects }) => {
    const bare = withoutTexts(system ?? {});
    bare.properties = [...(bare.properties ?? [])].filter(p => p !== "gear");
    return JSON.stringify(canonical({ type, img, source: _stats?.compendiumSource ?? null, system: bare,
      effects: (effects ?? []).map(e => ({ _id: e._id, type: e.type, transfer: e.transfer, statuses: e.statuses, changes: changesOf(e).map(c => ({ ...c, value: undefined })) })) }));
  };
  const values = data => (data.effects ?? []).flatMap(e => changesOf(e).map(c => c.value));
  const [mine, theirs] = [values(item), values(original)];
  return sameName(item, original) && (works(item) === works(original)) && mine.every((v, i) => sameValue(v, theirs[i]));
}

/**
 * Does a weapon received join this line of the receiver? Never a line in a bag. A line in hand (`equipped`: one state for the whole line)
 * only takes a weapon its holder picks up (`inHand`, owner's decision of 2026-12-26: a thrown dagger comes back to the hand); a gift, a
 * purchase or a weapon planted in a creature is not put in its hand. How the former holder carried it does not count.
 * @param {object} line      Data of the receiver's item.
 * @param {object} received  Creation data of the weapon that arrives.
 * @param {{ inHand?: boolean }} [options]
 */
export function joinsLine(line, received, { inHand=false }={}) {
  return mayShareLine(line) && mayShareLine(received) && (inHand || !line.system.equipped) && !line.system.container
    && (fingerprint(line) === fingerprint(received));
}
