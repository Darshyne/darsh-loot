/**
 * Pure loot rules (SPEC §3.1): who is a corpse, what can be taken from it, at what distance.
 * No dependency on Foundry: everything arrives as plain data, tested by tests/loot.test.mjs.
 */

/** What a drag of coins from a character sheet carries (lot 1; runtime/drop.mjs adds the drag): `{ type, actor, key }`. */
export const COINS_DRAG = "darsh-loot.coins";

/** dnd5e object types that physically exist (dnd5e 6, data/item/). */
export const PHYSICAL_TYPES = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container"]);

/** Types that are stacked onto an identical object of the receiver rather than creating a second one. Weapons: core/same-weapon.mjs, stricter. */
export const STACKABLE_TYPES = new Set(["consumable", "loot"]);

/** Order of coins, from most to least precious (CONFIG.DND5E.currencies). */
export const COINS = ["pp", "gp", "ep", "sp", "cp"];

/**
 * A searchable corpse: a dead NPC.
 * @param {{ actorType: string, statuses: Iterable<string> }} data
 */
export function isCorpse({ actorType, statuses }) {
  if ( actorType !== "npc" ) return false;
  return new Set(statuses ?? []).has("dead");
}

/**
 * What can be taken from an NPC: its « équipement » objects (`gear` property, which dnd5e sets on every non-natural
 * physical object of an NPC — data/item/templates/physical-item.mjs:297), in quantity, at the first level —
 * a bag's contents go with it.
 * @param {Array<{ id: string, type: string, quantity: number, properties: Iterable<string>, container?: string|null }>} items
 * @param {boolean} [requireGear=true]  Require the `gear` property (an NPC); not for a chest, where every object can be taken.
 * @returns {Array<object>}  The kept objects, in the received order, with `contents`: the number of objects they contain.
 */
export function gearEntries(items, requireGear=true) {
  const gear = items.filter(i => PHYSICAL_TYPES.has(i.type) && (i.quantity > 0)
    && (!requireGear || new Set(i.properties ?? []).has("gear")));
  const ids = new Set(gear.map(i => i.id));
  const inside = id => items.filter(i => i.container === id).length;
  return gear
    .filter(i => !i.container || !ids.has(i.container))
    .map(i => ({ ...i, contents: (i.type === "container") ? inside(i.id) : 0 }));
}

/**
 * Can an object leave its bearer to become a world object (thrown, dropped, planted, placed)? An NPC only gives up its
 * equipment (`gear` property): its attacks (the vampire familiar's « Dague ombrale », a giant's rock, a bite) remain
 * attacks. A character or a chest gives up any physical object.
 * @param {{ fromNpc: boolean, properties?: Iterable<string> }} data
 */
export function canLeaveOwner({ fromNpc, properties }) {
  return !fromNpc || new Set(properties ?? []).has("gear");
}

/** The coins present (positive values only), in the order of COINS. */
export function coinsOf(currency={}) {
  return COINS.filter(c => (Number(currency[c]) || 0) > 0).map(c => ({ key: c, value: Number(currency[c]) }));
}

/** The coins of `b` added to those of `a`. */
export function addCoins(a={}, b={}) {
  const sum = { ...a };
  for ( const c of COINS ) sum[c] = (Number(a[c]) || 0) + (Number(b[c]) || 0);
  return sum;
}

/**
 * How many of a stack a take moves (lot 1, audit defect 21): a whole number, 1 at least, the whole stack at most — and the
 * whole stack when nothing usable is asked (missing, zero, negative, not a number).
 */
export function takenQuantity(have, asked) {
  const all = Math.max(1, Math.floor(Number(have) || 1));
  const n = Math.floor(Number(asked));
  return (Number.isFinite(n) && (n >= 1)) ? Math.min(n, all) : all;
}

/**
 * What can really leave a purse of what is asked (lot 1: coins dropped or given): whole numbers, nothing negative, never more
 * than what is there, known coins only. Only positive amounts are kept.
 * @returns {{ coins: Record<string, number>, any: boolean }}
 */
export function clampCoins(asked={}, have={}) {
  const coins = {};
  if ( asked && (typeof asked === "object") ) {
    for ( const key of COINS ) {
      const n = Math.min(Math.floor(Number(asked[key]) || 0), Math.floor(Number(have[key]) || 0));
      if ( n > 0 ) coins[key] = n;
    }
  }
  return { coins, any: Object.keys(coins).length > 0 };
}

/** Is there anything left to take? */
export function hasLoot(entries, currency) {
  return (entries.length > 0) || (coinsOf(currency).length > 0);
}

/**
 * The receiver's object onto which a received object is stacked: same compendium source, same name, same stackable
 * type, outside any container. null if there is none.
 * @param {Array<{ id: string, type: string, name: string, source?: string|null, container?: string|null, price?: number }>} owned
 * @param {{ type: string, name: string, source?: string|null, price?: number }} incoming
 * @param {{ anyType?: boolean }} [options]
 */
export function stackTarget(owned, incoming, { anyType=false }={}) {
  // `anyType`: a merchant's stall also stacks identical weapons and tools (§3.7) — never a container.
  const stackable = anyType ? (PHYSICAL_TYPES.has(incoming.type) && (incoming.type !== "container")) : STACKABLE_TYPES.has(incoming.type);
  if ( !stackable ) return null;
  const same = owned.filter(i => (i.type === incoming.type) && (i.name === incoming.name) && !i.container);
  if ( incoming.source ) {
    const match = same.find(i => i.source === incoming.source);
    if ( match ) return match.id;
  }
  // On the stall, objects without a common source (created by hand, imported) are stacked if they have the same name and price.
  if ( anyType && Number.isFinite(incoming.price) ) {
    const match = same.find(i => (!i.source || !incoming.source) && (i.price === incoming.price));
    if ( match ) return match.id;
  }
  return null;
}

/**
 * Distance between two tokens on a square grid, edge to edge, in scene units: two tokens
 * side by side are one square apart (5 ft), two overlapping tokens are at 0. The elevation gap counts as
 * one more distance (the greater of the two wins, like 5 ft diagonals).
 * @param {{ col: number, row: number, w: number, h: number, elevation?: number }} a  In squares.
 * @param {{ col: number, row: number, w: number, h: number, elevation?: number }} b
 * @param {number} cellDistance  Distance of one square (scene.grid.distance).
 */
export function edgeDistance(a, b, cellDistance) {
  const gapX = Math.max(b.col - (a.col + a.w), a.col - (b.col + b.w));
  const gapY = Math.max(b.row - (a.row + a.h), a.row - (b.row + b.h));
  const overlap = (gapX < 0) && (gapY < 0);
  // Gap in whole squares: what is in the neighbouring square (gap from 0 to less than a square) is one square away, even a
  // half-square pile placed across a square (§3.8).
  const gap = Math.floor(Math.max(gapX, gapY, 0) + 1e-9);
  const flat = overlap ? 0 : (gap + 1) * cellDistance;
  const vertical = Math.abs((a.elevation ?? 0) - (b.elevation ?? 0));
  return Math.max(flat, vertical);
}
