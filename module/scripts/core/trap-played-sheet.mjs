/**
 * TRP-180: which sheet a trap plays, and does it play like the one it came from. Pure. A trap of a compendium is played by its one world copy
 * (runtime/trap-ready.mjs): the GM may have changed it, or its module may have been updated since. The trap window shows what is played.
 */
import { tierRange } from "./traps.mjs";

/**
 * @param {string|null} uuid         the actor the trap names
 * @param {(uuid: string) => Promise<T|null>|T|null} copyOf   the world copy of a compendium actor
 * @returns {Promise<{ copy: T|null, uuid: string|null }>}   `copy`: it plays; else the actor of `uuid`, null for none
 * @template T
 */
export async function sheetPlayed(uuid, copyOf) {
  const copy = uuid?.startsWith("Compendium.") ? ((await copyOf(uuid)) ?? null) : null;   // first: its compendium may be gone since
  return { copy, uuid: copy ? null : (uuid || null) };
}

/**
 * Does an actor imported by hand still bear the name of its source? Another adventure builds its own traps from a premium one: the source
 * stays, the name and the sheet are others. Unknown names (its compendium is gone) prove nothing.
 * @param {(string|null|undefined)[]} mine      the actor's names: as shown, before translation
 * @param {(string|null|undefined)[]} original  the source's
 */
export function sameName(mine, original) {
  const known = list => list.filter(Boolean).map(n => n.trim().toLowerCase());
  const names = known(original);
  return !names.length || known(mine).some(n => names.includes(n));
}

/** Never compared: what a copy, a translation or a use changes without changing the trap. `null`, empty text and empty lists are nothing. */
const IGNORED = new Set(["_id", "_stats", "flags", "sort", "folder", "ownership", "name", "img", "description", "chatFlavor", "spent", "origin", "recovery"]);

function plain(value) {
  if ( Array.isArray(value) ) return value.length ? value.map(plain) : undefined;
  if ( value && (typeof value === "object") ) {
    const kept = Object.keys(value).filter(k => !IGNORED.has(k)).sort().map(k => [k, plain(value[k])]).filter(([, v]) => v !== undefined);
    return kept.length ? Object.fromEntries(kept) : undefined;
  }
  return ((value === null) || (value === "")) ? undefined : value;
}

/** What counts of a trap's sheet once in play: what it launches (a level band is read in an activity's name), its scores, its body. */
function inPlay(data) {
  const { abilities, attributes, traits, details } = data.system ?? {};
  const items = (data.items ?? []).filter(i => Object.keys(i.system?.activities ?? {}).length).map(i => ({ id: i._id,
    activities: Object.entries(i.system.activities).sort(([a], [b]) => a.localeCompare(b)).map(([id, a]) => ({ id, tier: tierRange(a.name) ?? null, ...plain(a) })),
    damage: i.system.damage, properties: [...(i.system.properties ?? [])].sort(),
    effects: (i.effects ?? []).map(e => ({ id: e._id, ...plain(e) })) }));
  return plain({ items, cr: details?.cr, abilities, ac: attributes?.ac, hp: attributes?.hp?.max, dr: traits?.dr, dv: traits?.dv });
}

/**
 * Do these two sheets (actors as stored) play the same? Damage immunities are left out: the module itself gives a trap an object's.
 */
export const playsAlike = (a, b) => JSON.stringify(inPlay(a)) === JSON.stringify(inPlay(b));
