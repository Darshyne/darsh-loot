/**
 * Trade between players (SPEC §3.6, step 7) — pure state, tested by tests/trade.test.mjs. The state lives with the active GM, who
 * relays it to both players; each only modifies their side ("a": the one proposing, "b": the other).
 *
 * Rule: any change to an offer removes both validations (one only validates what one has seen); the trade
 * happens when both sides have validated.
 */
import { COINS, PHYSICAL_TYPES } from "./loot.mjs";

/** A new trade between two characters. */
export function newTrade({ id, a, b }) {
  const side = s => ({ actor: s.actor, name: s.name, user: s.user ?? null, items: [], coins: {}, accepted: false });
  // `rev`: the revision of the offers, raised at each change (lot 0, defect 11) — an agreement names the revision it agrees to.
  return { id, a: side(a), b: side(b), done: false, cancelled: false, rev: 0 };
}

/** A trade nobody has touched for this long is abandoned (ms): the GM client cancels it (lot 0, defect 9). */
export const TRADE_MAX_IDLE_MS = 30 * 60000;

/** How many trades one player may have proposed and left open at the same time. */
export const TRADE_MAX_OPEN = 3;

/**
 * The trades to cancel because nobody touched them for too long.
 * @param {Iterable<{ id: string, touched?: number }>} trades
 * @param {number} now
 * @returns {string[]}  Their ids.
 */
export function staleTrades(trades, now, maxIdle=TRADE_MAX_IDLE_MS) {
  return [...trades].filter(t => (now - (t.touched ?? now)) > maxIdle).map(t => t.id);
}

/** The other side. */
export const other = side => (side === "a" ? "b" : "a");

/** Clean coins: positive integers only, in the known currencies. */
export function cleanCoins(coins={}) {
  const out = {};
  for ( const key of COINS ) {
    const n = Math.floor(Number(coins[key]) || 0);
    if ( n > 0 ) out[key] = n;
  }
  return out;
}

/**
 * Replaces one side's offer (objects `{ id, quantity }`, coins): both validations drop.
 * A duplicate object is merged; a zero quantity removes it.
 */
export function setOffer(trade, side, { items=[], coins={} }={}) {
  const merged = new Map();
  for ( const { id, quantity } of items ) {
    const q = Math.floor(Number(quantity) || 0);
    if ( !id || (q <= 0) ) continue;
    merged.set(id, (merged.get(id) ?? 0) + q);
  }
  const offer = { items: [...merged].map(([id, quantity]) => ({ id, quantity })), coins: cleanCoins(coins) };
  return {
    ...trade,
    rev: (trade.rev ?? 0) + 1,
    [side]: { ...trade[side], ...offer, accepted: false },
    [other(side)]: { ...trade[other(side)], accepted: false }
  };
}

/** One side validates the trade as it is. */
export function accept(trade, side) {
  return { ...trade, [side]: { ...trade[side], accepted: true } };
}

/** One side withdraws its validation. */
export function unaccept(trade, side) {
  return { ...trade, [side]: { ...trade[side], accepted: false } };
}

/** Both have validated, and there is something to trade. */
export function ready(trade) {
  const something = s => (s.items.length > 0) || (Object.keys(s.coins).length > 0);
  return !trade.done && !trade.cancelled && trade.a.accepted && trade.b.accepted && (something(trade.a) || something(trade.b));
}

/**
 * What may be offered in a trade (lot 0, audit of 2026-11-26, defect 12): physical items only — a spell, a feat, a class are on
 * the sheet too, and were accepted — and not what the character is wearing (unequip it first, as for a sale to a merchant). Nor what
 * cannot leave its owner (`bound`: a creature's attack), which the trade announced as given while it stayed.
 * @param {{id: string, quantity: number}[]} items
 * @param {Record<string, { type: string, equipped?: boolean, bound?: boolean, name?: string }>} sheet  The items of the sheet, by id.
 * @returns {{ items: {id: string, quantity: number}[], left: string[] }}  `left`: the ids refused.
 */
export function tradable(items, sheet={}) {
  const ok = i => !sheet[i.id] || (PHYSICAL_TYPES.has(sheet[i.id].type) && !sheet[i.id].equipped && !sheet[i.id].bound);
  return { items: items.filter(ok), left: items.filter(i => !ok(i)).map(i => i.id) };
}

/**
 * An offer without the items stored inside a bag that is itself offered (lot 0, audit of 2026-11-26, defect 2): the bag leaves
 * with its contents, so an item inside it must not be moved a second time — it no longer exists once the bag is gone, and the
 * trade used to break half-way.
 * @param {{id: string, quantity: number}[]} items
 * @param {Record<string, string|null>} containerOf  For each item id of the sheet, the id of the bag it is stored in.
 * @returns {{ items: {id: string, quantity: number}[], changed: boolean }}
 */
export function withoutContained(items, containerOf={}) {
  const offered = new Set(items.map(i => i.id));
  const insideOffered = id => {
    const seen = new Set();
    for ( let parent = containerOf[id]; parent && !seen.has(parent); parent = containerOf[parent] ) {
      if ( offered.has(parent) ) return true;
      seen.add(parent);
    }
    return false;
  };
  const kept = items.filter(i => !insideOffered(i.id));
  return { items: kept, changed: kept.length !== items.length };
}

/**
 * What a side can really give, checked against what it owns: quantities capped, vanished objects removed,
 * coins capped at the purse. `owned`: `{ [id]: quantity }`; `purse`: its purse.
 * @returns {{ items: {id: string, quantity: number}[], coins: object, changed: boolean }}
 */
export function clampOffer(offer, owned, purse) {
  const items = offer.items
    .filter(i => owned[i.id] !== undefined)
    .map(i => ({ id: i.id, quantity: Math.min(i.quantity, owned[i.id]) }))
    .filter(i => i.quantity > 0);
  const coins = {};
  for ( const [key, n] of Object.entries(offer.coins) ) {
    const m = Math.min(n, Math.floor(Number(purse?.[key]) || 0));
    if ( m > 0 ) coins[key] = m;
  }
  const same = (items.length === offer.items.length) && items.every((i, k) => i.quantity === offer.items[k].quantity)
    && (JSON.stringify(coins) === JSON.stringify(offer.coins));
  return { items, coins, changed: !same };
}
