/**
 * Pickpocketing (SPEC §3.3) — pure rules, tested by tests/theft.test.mjs.
 *
 * PHB 2024: Sleight of Hand (Dexterity) is used to « faire les poches ». The base DC is the victim's passive Perception
 * (or their Perception roll if they are on their guard), at least 10, raised by the value and weight of the targeted object:
 * stealing is hard, and the most precious object is the hardest to lift. What is worn (armour, weapon in hand)
 * cannot be stolen; above 15 lb, nothing slips into a pocket.
 */

/** Increase by value in gp: upper bound excluded → bonus. */
export const VALUE_STEPS = [[10, 0], [100, 2], [1000, 5], [Infinity, 10]];

/** Increase by weight in lb (whole stack): upper bound included → bonus; beyond the last, impossible. */
export const WEIGHT_STEPS = [[1, 0], [5, 2], [15, 5]];

export const MIN_DC = 10;

export function valueBonus(gp) {
  return VALUE_STEPS.find(([max]) => (Number(gp) || 0) < max)[1];
}

/** null: too heavy to be stolen. */
export function weightBonus(lb) {
  const row = WEIGHT_STEPS.find(([max]) => (Number(lb) || 0) <= max);
  return row ? row[1] : null;
}

/**
 * The DC to steal an object, or null if it cannot be stolen.
 * @param {{ perception: number, value: number, weight: number, equipped?: boolean }} data
 *   perception: passive Perception, or the roll if the victim is on their guard; value in gp, weight in lb.
 */
export function theftDC({ perception, value, weight, equipped=false }) {
  if ( equipped ) return null;
  const heavy = weightBonus(weight);
  if ( heavy === null ) return null;
  return Math.max(Number(perception) || 0, MIN_DC) + valueBonus(value) + heavy;
}

/**
 * Difficulty shown to the player (the exact DC stays with the GM): based on what the object adds to the difficulty, and the
 * victim's known alertness.
 */
export function difficultyOf({ value, weight, alert=false }) {
  const extra = valueBonus(value) + (weightBonus(weight) ?? 0) + (alert ? 5 : 0);
  if ( extra <= 0 ) return "easy";
  if ( extra <= 4 ) return "medium";
  if ( extra <= 9 ) return "hard";
  return "veryHard";
}

/** Value in gp of a dnd5e price (`conversion`: number of coins for 1 gp, CONFIG.DND5E.currencies). */
export function priceInGp(value, conversion) {
  const c = Number(conversion) || 1;
  return (Number(value) || 0) / c;
}

/** Value in gp of a purse (coins → gp, same conversions). */
export function purseInGp(currency, conversions) {
  return Object.entries(currency ?? {}).reduce((sum, [key, n]) => sum + priceInGp(n, conversions[key]), 0);
}

/** The flag set on a stolen object. */
export function stolenFlag({ from, fromUuid, place, time }) {
  return { from, fromUuid: fromUuid ?? null, place: place ?? null, time: time ?? null };
}

/* ---- 0.21.0 (issue #5): pickpocket setting, theft by an NPC ---- */

/** World setting `pickpocket`: enabled, disabled, or each visit to the pockets asks for the GM's consent. */
export const PICKPOCKET_MODES = Object.freeze(["on", "off", "approval"]);

/** A valid setting mode (an old world or an unknown value: enabled). */
export function pickpocketMode(value) {
  return PICKPOCKET_MODES.includes(value) ? value : "on";
}

/**
 * The « Voler » menu entry: absent (`hidden`), offered (`ok`), or visible but without effect with its reason (`combat`) — 2026-11-07,
 * issue #5: a player did not find the entry, hidden in combat.
 */
export function stealMenuState({ mode, inCombat }) {
  if ( pickpocketMode(mode) === "off" ) return "hidden";
  return inCombat ? "combat" : "ok";
}

/**
 * The handful taken from a purse by a thieving NPC: `percent`% of each coin, rounded down (never a character's
 * whole purse). @returns {Record<string, number>} the coins taken (positive values only).
 */
export function purseHandful(currency, percent) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const taken = {};
  for ( const [key, n] of Object.entries(currency ?? {}) ) {
    const v = Math.floor(((Number(n) || 0) * p) / 100);
    if ( v > 0 ) taken[key] = v;
  }
  return taken;
}

/**
 * « Au hasard »: a possible and not yet tried object, the purse included (`id: "coins"`). `random`: a number in [0, 1[.
 * @param {{ id: string, possible: boolean, tried: boolean }[]} entries
 * @returns {string|null}
 */
export function pickRandom(entries, random=Math.random()) {
  const open = (entries ?? []).filter(e => e && e.possible && !e.tried);
  if ( !open.length ) return null;
  return open[Math.min(open.length - 1, Math.floor(random * open.length))].id;
}

/**
 * The mark to set on an object changing hands: an object returning to the one it was stolen from becomes honest again (its mark
 * drops, even if it is taken back by stealing); otherwise the new mark, or the old one.
 * @param {object|null} previous  `stolen` mark the object carried
 * @param {object|null} stolen    mark of the transfer (a theft, a chest that has an owner)
 * @param {string} recipientUuid  UUID of the receiving actor
 * @returns {object|null}
 */
export function nextStolenMark(previous, stolen, recipientUuid) {
  if ( previous?.fromUuid && (previous.fromUuid === recipientUuid) ) return null;
  return stolen ?? previous ?? null;
}
