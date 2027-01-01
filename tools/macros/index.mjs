/**
 * The darsh-loot « Outils du MJ » compendium (pack `outils`, SPEC §3.11): the macros that initialise a world. The `.js`
 * files of this folder are its source; `npm run packs` builds the compendium, `npm run dist` the archive for the Forge. Every
 * macro of this folder must be listed here (`tests/macros.test.mjs`).
 */
export const MACROS = [
  { file: "reprendre-marchands-item-piles.js", name: "Import Item Piles merchants",
    img: "icons/commodities/currency/coins-assorted-mix-copper-silver-gold.webp" },
  { file: "marchands-objets-invendables.js", name: "List merchants' items that cannot be sold",
    img: "icons/sundries/documents/document-sealed-signatures-red.webp" },
  { file: "recompenses.js", name: "XP", img: "icons/commodities/treasure/cup-trophy-gold.webp" }
];
