/**
 * A corpse's treasure (SPEC §3.1, step 2) — pure rules, tested by tests/treasure.test.mjs.
 *
 * DMG 2024, "Monster Treasure Preferences" (dnd-dungeon-masters-guide.content, page ur0r2zuMASyRpcr4): « Tous » and
 * the themes (Arcana, Armaments, Implements, Relics) designate the HOARD; only individual treasure is
 * on the creature. So on a corpse, individual treasure is rolled (page EBcNErEifQuAkTR5) for any creature that has
 * a treasure preference, and its theme only decides the shape: gems (Arcana), art objects (Relics),
 * coins otherwise (page fQpftaSbOhQlbEJK, "Treasure Themes"). The hoard will be rolled with containers (step 3).
 */

/** Random individual treasure by CR (DMG 2024): dice × multiplier, in one currency. */
export const INDIVIDUAL_TREASURE = [
  { maxCr: 4, dice: "3d6", mult: 1, denom: "gp" },
  { maxCr: 10, dice: "2d8", mult: 10, denom: "gp" },
  { maxCr: 16, dice: "2d10", mult: 10, denom: "pp" },
  { maxCr: Infinity, dice: "2d8", mult: 100, denom: "pp" }
];

/**
 * Random treasure hoard (DMG 2024, "Treasure Hoards", page BPBTY8qIVTjIZ9Zl), by CR tier:
 * coins (dice × multiplier, in gp) and number of magic items.
 */
export const HOARDS = {
  0: { dice: "2d4", mult: 100, magic: "1d4 - 1" },
  5: { dice: "8d10", mult: 100, magic: "1d3" },
  11: { dice: "8d8", mult: 1000, magic: "1d4" },
  17: { dice: "6d10", mult: 10000, magic: "1d6" }
};

/** Treasure themes (Monster Manual 2024) that have their magic item tables in the DMG. */
export const THEMES = ["arcana", "armaments", "implements", "relics"];

/**
 * Rarity of a magic item by tier (DMG 2024, tables "Level 1-4" … "Level 17-20", d100): upper bound of
 * each rarity. The character level tiers are taken for the hoard's CR tiers.
 */
export const RARITY = {
  0: [[54, "common"], [91, "uncommon"], [100, "rare"]],
  5: [[30, "common"], [81, "uncommon"], [98, "rare"], [100, "veryRare"]],
  11: [[11, "common"], [34, "uncommon"], [70, "rare"], [93, "veryRare"], [100, "legendary"]],
  17: [[20, "rare"], [64, "veryRare"], [100, "legendary"]]
};

/** The rarity of a magic item for a d100 in a tier. */
export function rarityFor(band, roll) {
  return RARITY[band].find(([max]) => roll <= max)?.[1] ?? RARITY[band].at(-1)[1];
}

/** The theme of the magic item table: that of the treasure, or 1d4 if « Tous » / no theme (DMG, "Random Magic Items"). */
export function themeFor(theme, d4) {
  return THEMES.includes(theme) ? theme : THEMES[Math.min(Math.max(d4, 1), 4) - 1];
}

/** Values of the DMG 2024 gems and art objects (tables "N GP Gemstones", "N GP Art Objects"). */
export const GEM_VALUES = [5000, 1000, 500, 100, 50, 10];
export const ART_VALUES = [7500, 2500, 750, 250, 25];

/** Value of a coin in gp. */
const GP = { pp: 10, gp: 1, ep: 0.5, sp: 0.1, cp: 0.01 };

/** Does the creature have treasure (any preference, « Individuel », « Tous » or a theme)? */
export function hasTreasure(preferences) {
  return new Set(preferences ?? []).size > 0;
}

/** The individual treasure row of a CR (an unknown CR counts as 0). */
export function individualRow(cr) {
  const value = Number(cr) || 0;
  return INDIVIDUAL_TREASURE.find(row => value <= row.maxCr);
}

/**
 * Splits a sum into objects of value, from most to least precious, without exceeding the sum.
 * @param {number} gp          Sum in gp.
 * @param {number[]} values    Possible values, decreasing.
 * @returns {{ pieces: {value: number, count: number}[], rest: number }}
 */
export function splitValue(gp, values) {
  let rest = Math.floor(gp);
  const pieces = [];
  for ( const value of values ) {
    const count = Math.floor(rest / value);
    if ( count > 0 ) {
      pieces.push({ value, count });
      rest -= count * value;
    }
  }
  return { pieces, rest };
}

/**
 * The shape of individual treasure: coins, gems and art objects.
 * Arcana → gems; Relics → art objects; both → half and half; otherwise (Any, Individual, Armaments,
 * Implements) → coins. What does not make a whole gem or object stays in coins, in the row's currency.
 * @param {number} amount        Rolled amount, in `denom`.
 * @param {string} denom         Currency of the row ("gp" or "pp").
 * @param {Iterable<string>} preferences
 * @returns {{ coins: object, gems: {value: number, count: number}[], art: {value: number, count: number}[] }}
 */
export function shapeTreasure(amount, denom, preferences) {
  const prefs = new Set(preferences ?? []);
  const total = Math.floor(amount * GP[denom]);
  let gemShare = 0;
  let artShare = 0;
  if ( prefs.has("arcana") && prefs.has("relics") ) { gemShare = Math.floor(total / 2); artShare = total - gemShare; }
  else if ( prefs.has("arcana") ) gemShare = total;
  else if ( prefs.has("relics") ) artShare = total;
  const gems = splitValue(gemShare, GEM_VALUES);
  const art = splitValue(artShare, ART_VALUES);
  const leftover = (total - gemShare - artShare) + gems.rest + art.rest;
  return { coins: toCoins(leftover, denom), gems: gems.pieces, art: art.pieces };
}

/** A sum in gp expressed in the row's currency: pp (and the rest in gp), or gp. */
export function toCoins(gp, denom) {
  if ( denom === "pp" ) return { pp: Math.floor(gp / 10), gp: gp % 10 };
  return { gp };
}

/**
 * What a humanoid has in their pockets (module table, d10). `items`: PHB object identifiers
 * (`Compendium.dnd-players-handbook.equipment.Item.<id>`) and quantities; `trinket`: a trinket from the PHB's
 * "Trinkets" table.
 */
export const POCKETS = [
  { range: [1, 4], items: [] },
  { range: [5, 5], items: [{ id: "phbagRations0000", quantity: "1d3" }] },
  { range: [6, 6], items: [{ id: "phbagCandle00000", quantity: "1d2" }] },
  { range: [7, 7], items: [{ id: "phbagTorch000000", quantity: 1 }, { id: "phbagTinderbox00", quantity: 1 }] },
  { range: [8, 8], items: [{ id: "phbgstPlayingcar", quantity: 1 }] },
  { range: [9, 9], items: [{ id: "phbagString00000", quantity: 1 }, { id: "phbagSignalWhist", quantity: 1 }] },
  { range: [10, 10], items: [], trinket: true }
];
export const POCKETS_FORMULA = "1d10";

/** Creature types that have pockets. */
export const POCKET_TYPES = new Set(["humanoid"]);

/** The row of a ranged table for a die result. */
export function pickRange(table, roll) {
  return table.find(row => (roll >= row.range[0]) && (roll <= row.range[1])) ?? null;
}

/**
 * Short name of a text table result: without HTML, without the detail in parentheses
 * (« Hematite (gray black) » → « Hematite »).
 */
export function shortName(text) {
  const plain = String(text ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  return plain.replace(/\s*\([^)]*\)\s*$/, "").trim() || plain;
}

/** The first `@UUID[...]` link to an object in a result text (DMG magic item tables). */
export function linkedItemUuid(text) {
  const match = /@UUID\[([^\]]+\.Item\.[^\].]+)\]/.exec(String(text ?? ""));
  return match?.[1] ?? null;
}
