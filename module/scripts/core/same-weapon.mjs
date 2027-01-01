/**
 * Which weapon received joins a line the character already has (journal §3.8, §3.10: a dagger thrown then picked up). Pure rules on
 * plain item data (`toObject()`), tested by tests/same-weapon.test.mjs. When in doubt the two stay apart: one line too many can be
 * tidied by hand, a weapon merged into a different one is lost.
 */

/** System fields that say where a weapon is and how many there are, not what it is. */
const PLACE_FIELDS = new Set(["quantity", "container", "equipped", "attuned"]);

/**
 * Flags that say nothing about the weapon: dnd5e's memory of the last attack (written on the line by every attack, a throw included),
 * the creature the gear was taken from, and how a creature hands it over (`gear`, set on a weapon stuck in it).
 */
const MEMORY_FLAGS = { dnd5e: ["last", "gearSource", "gear"] };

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

/** The same value whatever the order of keys and of plain lists (properties, damage types); empty objects and unset keys left out. */
function canonical(value) {
  if ( Array.isArray(value) ) {
    const list = value.map(v => canonical(v) ?? null);
    return list.some(v => v && (typeof v === "object")) ? list : list.sort();
  }
  if ( !value || (typeof value !== "object") ) return value;
  const entries = Object.keys(value).sort().map(k => [k, canonical(value[k])]).filter(([, v]) => v !== undefined);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

/** Everything that makes a weapon what it is, as text. */
function fingerprint(data) {
  const system = Object.fromEntries(Object.entries(data.system ?? {}).filter(([k]) => !PLACE_FIELDS.has(k)));
  // dnd5e adds `gear` to what an NPC carries and removes it elsewhere (physical-item.mjs `preCreateGear`).
  system.properties = [...(system.properties ?? [])].filter(p => p !== "gear");
  const flags = Object.fromEntries(Object.entries(data.flags ?? {}).map(([scope, own]) => [scope,
    Object.fromEntries(Object.entries(own ?? {}).filter(([k]) => !MEMORY_FLAGS[scope]?.includes(k)))]));
  // dnd5e copies the item's « magical » property onto each effect when the item is created: compared with the item's properties.
  const effects = (data.effects ?? []).map(({ _stats, ...effect }) => ({ ...effect, system: { ...effect.system, magical: undefined } }));
  return JSON.stringify(canonical({ name: data.name, img: data.img, source: data._stats?.compendiumSource ?? null, system, flags, effects }));
}

/**
 * Are these two items (of any type) the same thing, quantity and place aside? Asked when a shop stacks what it sells or buys back
 * (issue #34): a custom item that kept the name and the source of its base item must not disappear into an ordinary stack.
 * The stall's own marks (`flags.darsh-loot.shop`) say nothing about the item.
 */
export function sameItem(a, b) {
  const bare = data => ({ ...data, flags: { ...data.flags, "darsh-loot": { ...data.flags?.["darsh-loot"], shop: undefined } } });
  return (a.type === b.type) && (fingerprint(bare(a)) === fingerprint(bare(b)));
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
