/**
 * Merchants (SPEC §3.7, step 8) — pure rules, tested by tests/shop.test.mjs: prices, currency, balance of a trade,
 * stolen objects, restocking, taking over Item Piles merchants.
 *
 * Everything is counted in **copper pieces** (integers): no floating rounding on a price in gp.
 * Vocabulary: "buy" and "sell" are said from the **player's** side — `buy`: what the player pays the merchant,
 * `sell`: what the merchant gives them for an object.
 */
import { PHYSICAL_TYPES } from "./loot.mjs";

/** Value of a coin in cp (dnd5e: 1 pp = 10 gp, 1 gp = 2 ep = 10 sp = 100 cp). */
export const CP_PER = Object.freeze({ pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 });

/** The coins in which change is given and a sale is paid: neither platinum nor electrum. */
const CHANGE = ["gp", "sp", "cp"];
/** Payment order: from the biggest coin to the smallest. */
const LARGEST_FIRST = ["pp", "gp", "ep", "sp", "cp"];

/** A merchant's attitudes (PHB 2024: friendly, indifferent, hostile) and what they do to prices. */
export const ATTITUDES = Object.freeze({
  friendly: { buy: 0.9, sell: 1.1 },
  indifferent: { buy: 1, sell: 1 },
  hostile: { buy: 1.2, sell: 0.8 }
});

/** What a merchant does with a stolen object: "own" only refuses what was stolen from them, "refuse" everything, "fence" buys at a low price. */
export const STOLEN_POLICIES = Object.freeze(["own", "refuse", "fence"]);

/** A default merchant: sells at price, buys back at half price (PHB 2024, "Selling Equipment"). */
export const DEFAULT_MERCHANT = Object.freeze({
  enabled: false,
  buy: 1,
  sell: 0.5,
  attitude: "indifferent",
  types: {},
  characters: {},
  infiniteStock: false,
  infiniteCoins: false,
  stolen: "own",
  fenceRate: 0.5,
  owner: "",
  description: "",
  tables: [],
  closed: false,
  remote: false
});

const factor = (value, fallback) => {
  const n = Number(value);
  return (Number.isFinite(n) && (n >= 0)) ? n : fallback;
};

/** A merchant's complete configuration, from their flag (absent or false values → defaults). */
export function normalizeMerchant(flag) {
  const f = flag ?? {};
  const pairs = (map, read) => Object.fromEntries(Object.entries(map ?? {}).filter(([, v]) => v && (typeof v === "object")).map(([k, v]) => [k, read(v)]));
  return {
    enabled: f.enabled === true,
    buy: factor(f.buy, DEFAULT_MERCHANT.buy),
    sell: factor(f.sell, DEFAULT_MERCHANT.sell),
    attitude: (f.attitude in ATTITUDES) ? f.attitude : DEFAULT_MERCHANT.attitude,
    types: pairs(f.types, v => ({ buy: factor(v.buy, 1), sell: factor(v.sell, 1) })),
    characters: pairs(f.characters, v => ({
      attitude: (v.attitude in ATTITUDES) ? v.attitude : null,
      discount: Math.max(-100, Math.min(100, Number(v.discount) || 0))
    })),
    infiniteStock: f.infiniteStock === true,
    infiniteCoins: f.infiniteCoins === true,
    stolen: STOLEN_POLICIES.includes(f.stolen) ? f.stolen : DEFAULT_MERCHANT.stolen,
    fenceRate: factor(f.fenceRate, DEFAULT_MERCHANT.fenceRate),
    owner: String(f.owner ?? ""),
    description: String(f.description ?? ""),
    tables: (Array.isArray(f.tables) ? f.tables : []).filter(t => t && t.uuid)
      .map(t => ({ uuid: String(t.uuid), rolls: String(t.rolls ?? "1") || "1" })),
    closed: f.closed === true,
    // Players may trade with this shop from anywhere (a journal link, the sheet button) without the GM showing it first.
    remote: f.remote === true
  };
}

/* -------------------------------------------- */
/*  Prices                                      */
/* -------------------------------------------- */

/** A dnd5e price (`value`, `denomination`) in cp — fractions kept (« Billes : 0,1 pc »). */
export function toCp(value, denomination="gp") {
  return (Number(value) || 0) * (CP_PER[denomination] ?? CP_PER.gp);
}

/**
 * The merchant's two coefficients for this object type and this character: merchant × type × attitude × discount.
 * A character's discount (in %, positive: in their favour) lowers what they pay and raises what they are given.
 * @returns {{ buy: number, sell: number }}
 */
export function modifiersFor(merchant, { type=null, characterId=null, fixed=false }={}) {
  const perType = merchant.types?.[type] ?? { buy: 1, sell: 1 };
  const own = merchant.characters?.[characterId] ?? null;
  const attitude = ATTITUDES[own?.attitude ?? merchant.attitude] ?? ATTITUDES.indifferent;
  const discount = (own?.discount ?? 0) / 100;
  // `fixed`: the GM typed this item's price in the shop — it already is the merchant's asking price, so the merchant and per-type
  // factors no longer apply; the attitude and the character's discount still do (they are about who is buying).
  const asking = fixed ? 1 : (merchant.buy * perType.buy);
  return {
    buy: asking * attitude.buy * (1 - discount),
    sell: merchant.sell * perType.sell * attitude.sell * (1 + discount)
  };
}

/** What the player pays for `quantity` copies: rounded up to the next cp on the line, never less than one cp. */
export function buyPrice(baseCp, quantity, modifiers) {
  const raw = baseCp * quantity * modifiers.buy;
  return (raw > 0) ? Math.max(1, Math.ceil(raw - 1e-9)) : 0;
}

/**
 * What the merchant gives for `quantity` copies: rounded down to the cp, never more than their own selling
 * price (nothing is gained by selling them back what they just sold). `rate`: a fence's discount.
 */
export function sellPrice(baseCp, quantity, modifiers, rate=1) {
  const raw = baseCp * quantity * modifiers.sell * rate;
  return Math.max(0, Math.min(Math.floor(raw + 1e-9), buyPrice(baseCp, quantity, modifiers)));
}

/* -------------------------------------------- */
/*  Goods                                       */
/* -------------------------------------------- */

/**
 * What a merchant sells: their first-level physical objects (a bag goes with its contents), in stock, that have a
 * price (an object without a price is not a good), not hidden — the GM sees everything.
 * @param {Array<{ id, type, quantity, baseCp, container?, hidden?, notForSale? }>} items
 * @param {{ gm?: boolean, infiniteStock?: boolean }} [options]
 */
export function goodsOf(items, { gm=false, infiniteStock=false }={}) {
  const physical = items.filter(i => PHYSICAL_TYPES.has(i.type));
  const ids = new Set(physical.map(i => i.id));
  return physical
    .filter(i => !i.container || !ids.has(i.container))
    // `stuck` (lot 0, defect 1): an item the merchant cannot hand over (an NPC item without the `gear` property) is never
    // offered to a player — it used to be priced, paid for, and never delivered. The GM still sees it, marked.
    .filter(i => gm || (!i.hidden && !i.stuck && (i.baseCp > 0) && (infiniteStock || (i.quantity > 0))))
    .map(i => ({ ...i, contents: (i.type === "container") ? items.filter(x => x.container === i.id).length : 0 }));
}

/**
 * What a character can offer for sale: their first-level physical objects, unequipped, in quantity, that
 * have a price.
 * @param {Array<{ id, type, quantity, baseCp, container?, equipped? }>} items
 */
export function wares(items) {
  // Without a price, not a good (an unarmed strike, a rules object placed on the sheet).
  const physical = items.filter(i => PHYSICAL_TYPES.has(i.type) && (i.quantity > 0) && !i.equipped && (i.baseCp > 0));
  const ids = new Set(items.filter(i => PHYSICAL_TYPES.has(i.type)).map(i => i.id));
  return physical
    .filter(i => !i.container || !ids.has(i.container))
    .map(i => ({ ...i, contents: (i.type === "container") ? items.filter(x => x.container === i.id).length : 0 }));
}

/**
 * The fate of a stolen object at this merchant: "ok" (not stolen, or they don't care), "refuse", "fence" (bought back with
 * the fence's discount). The one the object was stolen from always refuses it, fence or not.
 * @param {object} merchant                                   Normalised configuration.
 * @param {{ from?: string, fromUuid?: string }|null} stolen  The object's flag.
 * @param {{ names?: string[], uuids?: string[] }} identity   Under which names and UUIDs the merchant is known.
 */
export function stolenVerdict(merchant, stolen, identity={}) {
  if ( !stolen ) return "ok";
  const lower = s => String(s ?? "").trim().toLocaleLowerCase();
  const names = new Set([...(identity.names ?? []), merchant.owner].map(lower).filter(Boolean));
  const mine = (!!stolen.fromUuid && (identity.uuids ?? []).includes(stolen.fromUuid)) || names.has(lower(stolen.from));
  if ( mine || (merchant.stolen === "refuse") ) return "refuse";
  return (merchant.stolen === "fence") ? "fence" : "ok";
}

/**
 * The verdict on a bag is the worst verdict among itself and what it holds (lot 0, audit of 2026-11-26, defect 15): stolen goods
 * slipped into a bag used to pass as an honest bag and come out « laundered », even at the one they were stolen from.
 * @param {string[]} verdicts  « ok », « fence » or « refuse ».
 */
export function worstVerdict(verdicts) {
  if ( verdicts.includes("refuse") ) return "refuse";
  return verdicts.includes("fence") ? "fence" : "ok";
}

/* -------------------------------------------- */
/*  Currency                                    */
/* -------------------------------------------- */

const count = n => Math.max(0, Math.floor(Number(n) || 0));

/** Value of a purse in cp. */
export function purseValue(purse={}) {
  return LARGEST_FIRST.reduce((sum, k) => sum + (count(purse[k]) * CP_PER[k]), 0);
}

/** An amount in cp, as gold, silver and copper coins (biggest first). */
export function coinsFor(amountCp) {
  let left = count(amountCp);
  const out = {};
  for ( const k of CHANGE ) {
    const n = Math.floor(left / CP_PER[k]);
    if ( n > 0 ) out[k] = n;
    left -= n * CP_PER[k];
  }
  return out;
}

/** The purse increased by an amount in cp (paid in gp, sp, cp). */
export function receive(purse={}, amountCp) {
  const out = Object.fromEntries(LARGEST_FIRST.map(k => [k, count(purse[k])]));
  for ( const [k, n] of Object.entries(coinsFor(amountCp)) ) out[k] += n;
  return out;
}

/**
 * The purse after paying an amount in cp, or null if it does not cover it. The exact change is first given with the
 * biggest coins that do not exceed what is owed; if something is still owed, **one** bigger coin is broken and the
 * change returned (in gp, sp, cp). The small coins are not swept up to pay a price in gold.
 */
export function pay(purse={}, amountCp) {
  const amount = count(amountCp);
  if ( purseValue(purse) < amount ) return null;
  const out = Object.fromEntries(LARGEST_FIRST.map(k => [k, count(purse[k])]));
  let due = amount;
  for ( const k of LARGEST_FIRST ) {
    const n = Math.min(out[k], Math.floor(due / CP_PER[k]));
    out[k] -= n;
    due -= n * CP_PER[k];
  }
  if ( due > 0 ) {
    // Every remaining coin is worth more than what is owed: the smallest of them is enough.
    const k = [...LARGEST_FIRST].reverse().find(c => out[c] > 0);
    out[k] -= 1;
    return receive(out, CP_PER[k] - due);
  }
  return out;
}

/* -------------------------------------------- */
/*  Trade                                       */
/* -------------------------------------------- */

/**
 * The balance of a trade and the purses after: the player takes for `buyTotal` (cp), gives for `sellTotal` (cp); gold
 * fills the gap. `net` > 0: the player pays; < 0: the merchant pays (their purse, unless coins are infinite).
 * @returns {{ ok: boolean, reason?: "playerFunds"|"merchantFunds", net: number, player: object, merchant: object }}
 */
export function settle({ buyTotal=0, sellTotal=0, playerPurse={}, merchantPurse={}, infiniteCoins=false }) {
  const net = count(buyTotal) - count(sellTotal);
  const same = { player: playerPurse, merchant: merchantPurse };
  if ( net > 0 ) {
    const player = pay(playerPurse, net);
    if ( !player ) return { ok: false, reason: "playerFunds", net, ...same };
    return { ok: true, net, player, merchant: infiniteCoins ? merchantPurse : receive(merchantPurse, net) };
  }
  if ( net < 0 ) {
    const merchant = infiniteCoins ? merchantPurse : pay(merchantPurse, -net);
    if ( !merchant ) return { ok: false, reason: "merchantFunds", net, ...same };
    return { ok: true, net, player: receive(playerPurse, -net), merchant };
  }
  return { ok: true, net, ...same };
}

/**
 * A clean cart: `{ id, quantity }` merged, positive integer quantities, capped at what is available
 * (`available`: `{ [id]: quantity }`, Infinity for an infinite stock; an absent object is removed).
 */
export function cleanCart(lines=[], available={}) {
  const merged = new Map();
  for ( const { id, quantity } of lines ) {
    const q = Math.floor(Number(quantity) || 0);
    if ( !id || (q <= 0) || (available[id] === undefined) ) continue;
    merged.set(id, Math.min((merged.get(id) ?? 0) + q, available[id]));
  }
  return [...merged].filter(([, q]) => q > 0).map(([id, quantity]) => ({ id, quantity }));
}

/* -------------------------------------------- */
/*  Restocking                                  */
/* -------------------------------------------- */

/** The three restocks the GM can choose. */
export const RESTOCK_MODES = Object.freeze(["full", "add", "tables"]);

/**
 * What a restock does to the stock. `full`: items drawn from tables and items bought from players leave, the fixed stock goes back
 * to its reference quantity, the till to its reference, then the tables are drawn. `add`: nothing leaves, the tables are drawn on
 * top. `tables`: only the items drawn from tables leave and are drawn again; fixed stock, bought items and till are untouched.
 * A `locked` item is never removed nor reset, whatever the mode.
 * @param {Array<{ id, quantity, base?: number|null, rolled?: boolean, bought?: boolean, locked?: boolean }>} items
 * @param {string} [mode]
 * @returns {{ remove: string[], restore: Array<{ id, quantity }>, purse: boolean, draw: boolean }}
 */
export function restockPlan(items, mode="full") {
  const m = RESTOCK_MODES.includes(mode) ? mode : "full";
  const free = items.filter(i => !i.locked);
  if ( m === "add" ) return { remove: [], restore: [], purse: false, draw: true };
  if ( m === "tables" ) return { remove: free.filter(i => i.rolled).map(i => i.id), restore: [], purse: false, draw: true };
  const remove = free.filter(i => i.rolled || i.bought).map(i => i.id);
  const restore = free.filter(i => !i.rolled && !i.bought && Number.isFinite(i.base) && (i.base !== i.quantity))
    .map(i => ({ id: i.id, quantity: i.base }));
  return { remove, restore, purse: true, draw: true };
}

/* -------------------------------------------- */
/*  Shop window helpers                         */
/* -------------------------------------------- */

/** The order of the categories in the list view (dnd5e physical item types). */
export const CATEGORY_ORDER = Object.freeze(["weapon", "equipment", "consumable", "tool", "container", "loot"]);

/** Lower case, without accents: what the search compares. */
export function searchKey(text) {
  return String(text ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase().trim();
}

/** Does this name match the search (every word of the query, in any order)? An empty query matches everything. */
export function matchesSearch(name, query) {
  const words = searchKey(query).split(/\s+/).filter(Boolean);
  if ( !words.length ) return true;
  const key = searchKey(name);
  return words.every(w => key.includes(w));
}

/**
 * Entries grouped by category, in `CATEGORY_ORDER` (unknown types last), each group sorted by name.
 * @param {Array<{ type: string, name: string }>} entries
 * @returns {Array<{ type: string, entries: object[] }>}
 */
export function byCategory(entries) {
  const groups = new Map();
  for ( const e of entries ) {
    if ( !groups.has(e.type) ) groups.set(e.type, []);
    groups.get(e.type).push(e);
  }
  const rank = t => { const i = CATEGORY_ORDER.indexOf(t); return (i < 0) ? CATEGORY_ORDER.length : i; };
  return [...groups].sort(([a], [b]) => (rank(a) - rank(b)) || a.localeCompare(b))
    .map(([type, list]) => ({ type, entries: [...list].sort((x, y) => String(x.name).localeCompare(String(y.name))) }));
}

/**
 * A price typed by the GM, in gold pieces (« 12.5 », « 12,5 ») → copper pieces; null for an empty field (back to the automatic
 * price), NaN for something that is not a price.
 */
export function parseGold(text) {
  const t = String(text ?? "").trim().replace(",", ".");
  if ( !t ) return null;
  const n = Number(t);
  return (Number.isFinite(n) && (n >= 0)) ? Math.round(n * CP_PER.gp) : NaN;
}

/* -------------------------------------------- */
/*  Sales log                                   */
/* -------------------------------------------- */

/** How many entries a merchant's sales log keeps (the oldest leave first). */
export const LOG_SIZE = 200;

/** The log with one more entry at its end, trimmed to `max`. */
export function appendLog(log, entry, max=LOG_SIZE) {
  const list = Array.isArray(log) ? log.filter(e => e && (typeof e === "object")) : [];
  return [...list, entry].slice(-max);
}

/* -------------------------------------------- */
/*  Item Piles                                  */
/* -------------------------------------------- */

/**
 * An Item Piles merchant's configuration (`flags["item-piles"].data`, type "merchant") into ours.
 * Their coefficients per object type are relative (multiplied) or absolute (`override`): an absolute one is brought back to the
 * merchant's coefficient. Per-actor modifiers become a discount on the purchase.
 * @param {object} data
 * @returns {object|null}  A `merchant` flag (to normalise), or null if it is not a merchant.
 */
export function fromItemPiles(data) {
  if ( !data || (data.enabled !== true) || (data.type !== "merchant") ) return null;
  const buy = factor(data.buyPriceModifier, 1);
  const sell = factor(data.sellPriceModifier, 0.5);
  const relative = (value, base, override) => {
    const v = factor(value, override ? base : 1);
    return (override && (base > 0)) ? v / base : v;
  };
  const types = {};
  for ( const t of data.itemTypePriceModifiers ?? [] ) {
    if ( !t?.type || (t.type === "custom") ) continue;
    types[t.type] = { buy: relative(t.buyPriceModifier, buy, t.override), sell: relative(t.sellPriceModifier, sell, t.override) };
  }
  const characters = {};
  for ( const a of data.actorPriceModifiers ?? [] ) {
    const id = String(a?.actorUuid ?? "").split(".").pop() || a?.actor;
    if ( !id ) continue;
    const ratio = relative(a.buyPriceModifier, buy, a.override);
    characters[id] = { attitude: null, discount: Math.round((1 - ratio) * 100) };
  }
  return {
    enabled: true,
    buy,
    sell,
    types,
    characters,
    infiniteStock: data.infiniteQuantity === true,
    infiniteCoins: data.infiniteCurrencies !== false,
    description: String(data.description ?? ""),
    tables: (data.tablesForPopulate ?? []).filter(t => t?.uuid).map(t => ({ uuid: t.uuid, rolls: String(t.timesToRoll ?? "1") })),
    closed: data.closed === true
  };
}
