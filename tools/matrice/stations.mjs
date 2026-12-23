/**
 * The pointer matrix (audit of 2026-12-23, section 1 d): what stands at each station, and what every gesture must read there.
 *
 * A station is one square of the test scene, with its label above it and the hero's standing square on its left. The same plan is
 * built three times: square grid, hex grid (rows), gridless. `STATIONS` says what is put on each station, `PLAYER` and `GM` say what
 * each gesture must give there — by the owner's settled rules, not by what the code does today.
 *
 * Roles (the last part of a name « mx·<station>·<role> »): `hero`, `foe` (a living enemy), `corpse` (a dead enemy with something to
 * take), `corpse2` (a second one), `husk` (a dead enemy with nothing to take), `ally`, `flier`, `merchant`, `chest`, `pile`, `zone`
 * (a « DAS · document » zone), `lever`, `trap`, `door`.
 */

const token = (role, kind, more={}) => ({ what: "token", role, kind, ...more });
const region = (role, kind, more={}) => ({ what: "region", role, kind, ...more });
const door = (more={}) => ({ what: "door", role: "door", ...more });
const TOP = 10, UNDER = 0;   // the hero's own sort is 5

/**
 * `parts` are created in this order (Loot reads the tokens of a square in the order they were created). `same`: another station's
 * square, played another way. `on`: the hero stands on the square, not beside it. `hand: false`: nothing is selected.
 * `play`: the gestures played there — h(over), r(ight click), l(eft click), a(im: click, then Tab). `grids`: only on these grids.
 * `up`: a part put on the neighbouring hex of the row above, not on the station (hex grid only).
 */
export const STATIONS = [
  { key: "z", label: "z · case vide", parts: [], play: "hrla" },
  { key: "Z", label: "", same: "z", on: true, play: "hr" },
  { key: "a", label: "a · ennemi vivant", parts: [token("foe", "foe")], play: "hrla" },
  { key: "b", label: "b · mort à fouiller", parts: [token("corpse", "corpse")], play: "hrla" },
  { key: "b0", label: "", same: "b", hand: false, play: "hrl" },
  { key: "c", label: "c · mort vide", parts: [token("husk", "husk")], play: "hrla" },
  { key: "d1", label: "d1 · ennemi sur un mort", parts: [token("corpse", "corpse", { sort: UNDER }), token("foe", "foe", { sort: TOP })], play: "hrla" },
  { key: "d2", label: "d2 · mort dessiné sur un ennemi", parts: [token("foe", "foe", { sort: UNDER }), token("corpse", "corpse", { sort: TOP })], play: "hrla" },
  { key: "e1", label: "e1 · ennemi sur un coffre", parts: [region("chest", "chest"), token("foe", "foe")], play: "hrla" },
  { key: "e2", label: "e2 · ennemi sur un tas", parts: [region("pile", "pile"), token("foe", "foe")], play: "hrl" },
  { key: "e3", label: "e3 · ennemi sur un marchand", parts: [token("merchant", "merchant", { sort: UNDER }), token("foe", "foe", { sort: TOP })], play: "hrla" },
  { key: "e4", label: "e4 · ennemi sur une zone", parts: [region("zone", "zone"), token("foe", "foe")], play: "hrl" },
  { key: "f1", label: "f1 · son token sur un mort", parts: [token("corpse", "corpse", { sort: UNDER })], on: true, play: "hrla" },
  { key: "f2", label: "f2 · mort dessiné sur son token", parts: [token("corpse", "corpse", { sort: TOP })], on: true, play: "hrla" },
  { key: "g1", label: "g1 · deux morts à fouiller", parts: [token("corpse2", "corpse", { sort: UNDER }), token("corpse", "corpse", { sort: TOP })], play: "hrla" },
  { key: "g2", label: "g2 · mort vide sur un mort à fouiller", parts: [token("husk", "husk", { sort: TOP }), token("corpse", "corpse", { sort: UNDER })], play: "hrla" },
  { key: "h", label: "h · volant sur un mort", parts: [token("corpse", "corpse", { sort: UNDER }), token("flier", "foe", { elevation: 5 })], play: "hrla" },
  { key: "i", label: "i · mort caché par le MJ", parts: [token("corpse", "corpse", { hidden: true })], play: "hrla" },
  { key: "j1", label: "j1 · mort à disposition secrète", parts: [token("corpse", "corpse", { secret: true })], play: "hrla" },
  { key: "j2", label: "j2 · marchand à disposition secrète", parts: [token("merchant", "merchant", { secret: true })], play: "hrl" },
  { key: "k1", label: "k1 · coffre montré", parts: [region("chest", "chest")], play: "hrla" },
  { key: "k0", label: "", same: "k1", hand: false, play: "hrl" },
  { key: "k2", label: "k2 · coffre caché (à découvrir)", parts: [region("chest", "chest", { state: "toFind" })], play: "hrl" },
  { key: "k3", label: "k3 · coffre désactivé (hors jeu)", parts: [region("chest", "chest", { state: "out" })], play: "hrl" },
  { key: "k4", label: "k4 · coffre, piège repéré mis hors jeu", parts: [region("chest", "chest", { trap: "masked" })], play: "hr" },
  { key: "l1", label: "l1 · vrai levier", parts: [region("lever", "lever")], play: "hrl" },
  { key: "L1", label: "", same: "l1", on: true, play: "hr" },
  { key: "l2", label: "l2 · levier piégé non repéré", parts: [region("lever", "leverTrap", { state: "toFind" })], play: "hr" },
  { key: "L2", label: "", same: "l2", on: true, play: "hr" },
  { key: "l3", label: "l3 · levier piégé repéré", parts: [region("lever", "leverTrap", { state: "found" })], play: "hr" },
  { key: "L3", label: "", same: "l3", on: true, play: "hr" },
  { key: "m1", label: "m1 · piège repéré", parts: [region("trap", "trap", { state: "found" })], play: "hrl" },
  { key: "m2", label: "m2 · piège non repéré", parts: [region("trap", "trap", { state: "toFind" })], play: "hrl" },
  { key: "m3", label: "m3 · piège repéré, hors jeu", parts: [region("trap", "trap", { state: "out" })], play: "hrl" },
  { key: "m0", label: "m0 · porte sans piège", parts: [door()], play: "hr" },
  { key: "m4", label: "m4 · porte piégée, piège repéré", parts: [door({ trap: "found" })], play: "hr" },
  { key: "m5", label: "m5 · porte, piège repéré mis hors jeu", parts: [door({ trap: "masked" })], play: "hr" },
  { key: "p", label: "p · allié sur un mort", parts: [token("corpse", "corpse", { sort: UNDER }), token("ally", "ally", { sort: TOP })], play: "hrl" },
  { key: "s", label: "s · marchand", parts: [token("merchant", "merchant")], play: "hrla" },
  { key: "zc", label: "zc · zone cliquable", parts: [region("zone", "zone")], play: "hrl" },
  // Hex grid only: the mouse stays in the station's hex, inside the rectangle of the token of the hex above (defect 1).
  { key: "x1", label: "x1 · mort, ennemi dans l'hexagone voisin", grids: ["hex"], parts: [token("corpse", "corpse"), token("foe", "foe", { up: true })], points: ["centre", "edge", "corner"], play: "hrl" },
  { key: "x2", label: "x2 · coffre, ennemi dans l'hexagone voisin", grids: ["hex"], parts: [region("chest", "chest"), token("foe", "foe", { up: true })], points: ["centre", "corner"], play: "hrl" },
  { key: "x3", label: "x3 · vide, marchand dans l'hexagone voisin", grids: ["hex"], parts: [token("merchant", "merchant", { up: true })], points: ["corner"], play: "hrl" },
  { key: "x4", label: "x4 · vide, mort dans l'hexagone voisin", grids: ["hex"], parts: [token("corpse", "corpse", { up: true })], points: ["corner"], play: "hrl" }
];

export const GESTURES = ["hover", "left", "right", "aimClick", "aimTab", "said"];
/** The letter of `play` that plays each gesture. */
export const LETTER = { hover: "h", left: "l", right: "r", aimClick: "a", aimTab: "a", said: "l" };

/*
 * What a gesture reads, as one short text:
 *  hover     the loot cursor (« loot », « shop », « use », « disarm », « far »…), « attack » for the Core's attack preview, « - » for none;
 *  left      « attack <role> », « open <role> » (a loot window), « shop <role> », « use <role> », « disarm » (the question asked before a
 *            disarm roll), « walk », « select <role> », « nothing »;
 *  right     the portraits in their order, then Loot's entries of the menu shown first: « foe>corpse [search] ». « =z »: word for
 *            word the menu of the empty square « z » (« =Z » with the hero standing on it). « none »: no menu;
 *  aimClick  the role the click of an aim takes, « none » when it takes nothing;
 *  aimTab    the aim's pile in its order (« - »: none), then « ⇥<role> » when Tab was the aim's: the token it chose;
 *  said      what the client was told meanwhile (notices, chat lines), « - » for nothing.
 * An expected text: the text itself; « a|b » either; « ≠a|b » anything that starts with neither; « ^a » anything that starts with
 * « a »; null: no settled rule, the reading is written down and not judged.
 */
const SECRET = ["-", "walk", "=z", "none", "-", "-"];   // a player learns nothing: the empty square, to the letter

/** Player, the hero in hand beside the station (on it for `on`), out of combat; click attack « always », click-to-loot « in reach », click-to-move on. */
export const PLAYER = {
  //     hover     left            right                  aimClick   aimTab                    said
  z:  ["-",       "walk",         "=z",                  "none",    "-",                      "-"],
  Z:  ["-",       undefined,      "=Z"],
  a:  ["attack",  "attack foe",   "- []",                "foe",     "foe"],
  // A lootable corpse is searched, never attacked.
  b:  ["loot",    "open corpse",  "- [search]",          "corpse",  "corpse"],
  // Ruling 6 (owner, 2026-12-23): with nothing selected the left click searches with the player's character; the right click needs
  // a token in hand and stays without a menu (MNU-65 / MNU-70 kept). Stations b0 and k0.
  b0: ["loot",    "open corpse",  "none"],
  // A dead creature is never attacked by a plain click. « Search » on a body with nothing to take: no rule, either is accepted.
  c:  ["-",       "nothing",      "- []|- [search]",     "husk",    "husk"],
  // A living enemy standing on loot wins the click, drawn above or under it. MNU-144, MNU-158: the token Foundry highlights first.
  d1: ["attack",  "attack foe",   "foe>corpse []",       "foe",     "foe>corpse ⇥corpse"],
  d2: ["attack",  "attack foe",   "corpse>foe [search]", "corpse",  "corpse>foe ⇥foe"],
  e1: ["attack",  "attack foe",   "foe>chest []",        "foe",     "foe"],
  e2: ["attack",  "attack foe",   "foe>pile []"],
  e3: ["attack",  "attack foe",   "foe>merchant []",     "foe",     "foe>merchant ⇥merchant"],
  e4: ["attack",  "attack foe",   null],
  // The player's own token wins over click-to-loot.
  f1: ["-",       "nothing",      "hero>corpse []",      null,      "corpse ⇥corpse"],
  f2: ["-",       "nothing",      "corpse>hero [search]", "corpse", "corpse"],
  // Ruling 4: the top one; the next below when the top one is empty. The portraits' order.
  g1: ["loot",    "open corpse",  "corpse>corpse2 [search]", "corpse", "corpse>corpse2 ⇥corpse2"],
  g2: ["loot",    "open corpse",  "husk>corpse []|husk>corpse [search]", "husk", "husk>corpse ⇥corpse"],
  // Ruling 5: a flying enemy above loot wins the click, as today.
  h:  ["attack",  "attack flier", "flier>corpse []",     "flier",   "flier>corpse ⇥corpse"],
  i:  SECRET,
  // Ruling 1: Loot ignores a dead token of « secret » disposition, as the Core does; a merchant keeps its click.
  j1: ["-",       "walk|nothing", "=z",                  "none",    "-",                      "-"],
  j2: ["shop",    "shop merchant", null],
  k1: ["loot",    "open chest",   "- [search]",          "none",    "-"],
  k0: ["loot",    "open chest",   "none"],
  k2: SECRET,
  k3: SECRET,
  // Defect 6: a trap out of play offers no « Disarm », spotted or not.
  k4: ["loot",    undefined,      "- [search]"],
  l1: ["use",     "use lever",    "- [use]"],
  L1: ["-",       undefined,      "hero>lever []"],
  // Ruling 2: a trapped lever not spotted looks like a lever everywhere, its portrait included.
  l2: ["use",     undefined,      "- [use]"],
  L2: ["-",       undefined,      "hero>lever []"],
  l3: [null,      undefined,      null],
  // TRP-119: a spotted trap never tells its own name; its portrait is a trap's or a lever's.
  L3: ["-",       undefined,      "hero>trap []|hero>lever []"],
  m1: ["disarm",  "disarm",       "- [disarm]"],
  m2: SECRET,
  m3: SECRET,
  m0: [null,      undefined,      "- []"],
  m4: [null,      undefined,      "- [disarm]"],
  m5: [null,      undefined,      "- []"],
  // An ally is not attacked; the cursor shows only what the click does (checked apart, « agree »).
  p:  ["loot|-",  "open corpse|nothing", "ally>corpse []"],
  s:  ["shop",    "shop merchant", "- [shop]",           "merchant", "merchant"],
  zc: ["use",     "use zone",     null],
  // Defect 1, hex grid: only what is in the hex under the mouse counts.
  x1: ["loot",    "open corpse",  "- [search]"],
  x2: ["loot",    "open chest",   "- [search]"],
  x3: ["-",       "walk",         "=z"],
  x4: ["-",       "walk",         "=z"]
};

/**
 * The GM: the hero in hand for every gesture (the Core's menu is the menu of the token in hand). The GM's click stays
 * Foundry's: it never attacks. The GM is shown everything, in the same order as a player.
 */
const NEVER = "≠attack";
export const GM = {
  z:  ["-",   NEVER, "=z",               "none",   "-"],
  a:  [NEVER, NEVER, "≠=z|none",              "foe",    "foe"],
  b:  [NEVER, NEVER, "≠=z|none",              "corpse", "corpse"],
  c:  [NEVER, NEVER, "≠=z|none",              "husk",   "husk"],
  d1: [NEVER, NEVER, "^foe>corpse ",     "foe",    "foe>corpse ⇥corpse"],
  d2: [NEVER, NEVER, "^corpse>foe ",     "corpse", "corpse>foe ⇥foe"],
  e1: [NEVER, NEVER, "^foe>chest ",      "foe",    "foe"],
  e2: [NEVER, NEVER, "^foe>pile "],
  e3: [NEVER, NEVER, "^foe>merchant ",   "foe",    "foe>merchant ⇥merchant"],
  e4: [NEVER, NEVER, null],
  g1: [NEVER, NEVER, "^corpse>corpse2 ", "corpse", "corpse>corpse2 ⇥corpse2"],
  g2: [NEVER, NEVER, "^husk>corpse ",    "husk",   "husk>corpse ⇥corpse"],
  h:  [NEVER, NEVER, "^flier>corpse ",   "flier",  "flier>corpse ⇥corpse"],
  // What a player may not see is shown to the GM.
  i:  [NEVER, NEVER, "≠=z|none",              "corpse", "corpse"],
  j1: [NEVER, NEVER, "≠=z|none",              "corpse", "corpse"],
  j2: [NEVER, NEVER, "≠=z|none"],
  k1: [NEVER, NEVER, "≠=z|none"],
  k2: [NEVER, NEVER, "≠=z|none"],
  k3: [NEVER, NEVER, "≠=z|none"],
  k4: [NEVER, undefined, "≠=z|none"],
  l1: [NEVER, NEVER, "≠=z|none"],
  l2: [NEVER, undefined, "≠=z|none"],
  l3: [NEVER, undefined, "≠=z|none"],
  m1: [NEVER, NEVER, "≠=z|none"],
  m2: [NEVER, NEVER, "≠=z|none"],
  m3: [NEVER, NEVER, "≠=z|none"],
  m0: [NEVER, undefined, null],
  m4: [NEVER, undefined, null],
  m5: [NEVER, undefined, null],
  p:  [NEVER, NEVER, "^ally>corpse "],
  s:  [NEVER, NEVER, "≠=z|none",              "merchant", "merchant"],
  zc: [NEVER, NEVER, null],
  x1: [NEVER, NEVER, "≠=z|none"],
  x2: [NEVER, NEVER, "≠=z|none"],
  x3: [NEVER, NEVER, "=z"],
  x4: [NEVER, NEVER, "=z"]
};

/** The stations played for every pair of « left click searches » and « basic attack on enemy click » (step 4), player only. */
export const SWEEP = ["b", "d1", "e1", "k1", "m1"];
export const LOOT_MODES = ["off", "reach", "walk"];
export const ATTACK_MODES = ["always", "combat", "off"];

/**
 * What the hover and the left click must give for a pair of settings, out of combat, the hero beside the station.
 * @returns {{ hover: string, left: string }}
 */
export function sweepExpected(key, loot, attack) {
  const attacks = attack === "always";   // « combat »: no combat here
  const opens = loot !== "off";
  switch ( key ) {
    // A lootable corpse is never attacked; on « Never » the cursor shows and the click does nothing.
    case "b": return { hover: "loot", left: opens ? "open corpse" : "nothing" };
    // The living enemy wins when the Core's click attacks it. Otherwise nobody is attacked, and the cursor shows only what the click opens.
    case "d1": return attacks ? { hover: "attack", left: "attack foe" } : { hover: "loot|-", left: opens ? "open corpse|nothing" : "nothing" };
    case "e1": return attacks ? { hover: "attack", left: "attack foe" } : { hover: "loot|-", left: opens ? "open chest|nothing" : "nothing" };
    // Owner, 2026-12-23: the same rule for chests and piles as for corpses.
    case "k1": return { hover: "loot", left: opens ? "open chest" : "nothing" };
    // Ruling 3: a spotted trap on « Never » — the click does nothing, disarming stays on the right click.
    case "m1": return { hover: "disarm", left: opens ? "disarm" : "nothing" };
    default: return { hover: null, left: null };
  }
}

/** Which defect of the audit a red cell belongs to, when one does. First match wins. */
const DEFECTS = [
  [1, (c) => c.grid === "hex" && /^x/.test(c.station)],
  [2, (c) => c.station === "m1" && c.loot === "off"],
  [3, (c) => ["l2", "L2", "l3", "L3"].includes(c.station)],
  [4, (c) => ["j1", "j2"].includes(c.station)],
  [5, (c) => ["g1", "g2"].includes(c.station)],
  [6, (c) => ["k4", "m5"].includes(c.station)],
  [9, (c) => c.station === "f2"],
  ["chest on « Never »", (c) => ["k1", "e1"].includes(c.station) && c.loot === "off"]
];
export const defectOf = cell => DEFECTS.find(([, test]) => test(cell))?.[0] ?? null;

/** Does the reading hold against the expected text? */
export function holds(expected, seen) {
  if ( (expected === null) || (expected === undefined) ) return true;
  const text = String(seen ?? "");
  if ( expected.startsWith("≠") ) return !expected.slice(1).split("|").some(start => text.startsWith(start));
  if ( expected.startsWith("^") ) return text.startsWith(expected.slice(1));
  return expected.split("|").includes(text);
}

/** « What the cursor shows is what the click does »: the pair of readings of one station agrees. */
export function agrees(hover, left, { loot="reach" }={}) {
  if ( (hover === undefined) || (left === undefined) ) return true;
  const shows = String(hover).split("+");
  if ( shows.includes("attack") && !left.startsWith("attack ") ) return false;
  if ( !shows.includes("attack") && left.startsWith("attack ") ) return false;
  const opens = /^(open|shop|use|disarm)/.test(left);
  if ( ["loot", "shop", "use", "disarm"].some(k => shows.includes(k)) ) return (loot === "off") ? (opens || (left === "nothing")) : opens;
  return !opens;
}
