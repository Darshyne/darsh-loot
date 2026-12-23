/** Test scenes 4 to 7: the trap window, the right-click menu, tokens on loot, movement and combat. The steps are in steps-table.mjs. */
import { CORE, LOOT, chest, door, hidden, lever, spot, token, wall, wallUuid, wallsAround, zone } from "./kit.mjs";

const TRAP_WINDOW_PLAN = {
  key: "fenetre", cols: 16, rows: 9,
  walls: [...wallsAround("a", 7, 1, 9, [2]), door("door", 7, 2)],
  regions: [chest("chest", "Coffre à piéger", 2, 2), zone("zone", "Fosse d'essai", 10, 6, { found: true }), zone("empty", "Piège sans effet", 13, 6, { found: true, actor: null })],
  tokens: [token("dart", 2, 6, { key: "trapToken", name: "Piège à fléchettes", flags: { [LOOT]: { trap: { enabled: true, disarmDc: 5, rearm: "never" } } } }), token("guard", 5, 6)],
  piles: [[10, 2]],
  spots: [spot("1–5", "Coffre", 1, 1), spot("6", "Porte", 5, 1), spot("7", "Tas", 9, 1), spot("8–9", "Token piège", 1, 5), spot("10–12", "Zone piégée", 9, 5), spot("13", "Rien à lancer", 12, 5)]
};

/** Foundry's icons are all white: stacked, a tint tells one from the other. */
const tinted = tint => ({ texture: { src: "icons/svg/shield.svg", tint } });
const MENU_PLAN = {
  key: "menu", cols: 22, rows: 12,
  walls: [door("stack door", 13.5, 9)],
  regions: [chest("under", "Coffre du dessous", 10, 9), chest("chest", "Coffre du menu", 6, 2), zone("found", "Nom secret du piège", 9, 2, { found: true, minSize: "grg" }), lever("lever", "Vieux levier", 12, 2, []),
    chest("masked", "Coffre secret", 9, 6, { hidden: hidden(false, 40) }), chest("away", "Coffre hors jeu", 12, 6, {}, { hide: true })],
  tokens: [token("guard", 2, 2), token("flier", 2, 2, { elevation: 10 }), token("hero", 6, 2), token("small", 9, 6), token("tiny", 6, 6),
    token("guard", 6, 6, { key: "unnamed", name: "Espionne masquée", displayName: 0, disposition: -1 }),
    token("guard", 2, 9, { key: "low", name: "Garde du bas", ...tinted("#6fa8dc") }), token("flier", 2, 9, { key: "middle", name: "Volante du milieu", elevation: 10 }), token("guard", 2, 9, { key: "high", name: "Garde du haut", elevation: 20, ...tinted("#e0b050") }),
    token("rat", 6, 10, { sort: 10 }), token("ogre", 5, 9), token("guard", 10, 9, { key: "corpse", name: "Garde mort", dead: true, ...tinted("#9a5a5a") }), token("small", 10, 9, { key: "looter", sort: 10 }),
    token("guard", 13, 9, { key: "at door", name: "Garde de la porte" }), token("mount", 15, 9), token("hero", 17, 9, { key: "rider", name: "Cavalière" }),
    token("guard", 19, 9, { key: "unseen", name: "Garde caché", hide: true }), token("tiny", 19, 9, { key: "over", name: "Familier du dessus", sort: 10 }), token("mage", 18, 6)],
  piles: [[15, 2]],
  spots: [spot("1–5 · 13", "Garde et Volante", 1, 1), spot("6", "Coffre", 5, 1), spot("7", "Piège repéré", 8, 1), spot("7", "Levier", 11, 1), spot("7", "Tas", 14, 1),
    spot("8", "Case du Halfelin", 8, 5), spot("9", "Case vide ?", 11, 5), spot("10 · 14", "Créature sans nom", 5, 5), spot("11–12", "Case vide", 14, 5),
    spot("15 · 23–24", "Trois hauteurs", 1, 8), spot("16", "Ogre et Rat", 5, 8), spot("17", "Vivant et mort", 9, 8), spot("18", "Porte", 13, 8), spot("19–20 · 22", "Monture", 15, 8), spot("21", "Dessous ?", 19, 8), spot("22–24", "Mage", 18, 5)]
};

const LOOT_WALK_PLAN = {
  key: "butin", cols: 17, rows: 9,
  walls: [...wallsAround("a", 14, 1, 9, [6]), door("gate", 14, 6, { locked: true })],
  regions: [chest("chest", "Coffre du passage", 6, 2), zone("found", "Nom secret du piège", 9, 2, { found: true }),
    zone("hazard", "Flammes", 9, 6, { found: true, actor: "flame", variant: "hazard", hidden: { enabled: false }, rearm: "time", delay: 0 }, { img: "icons/svg/fire.svg" }),
    lever("lever", "Vieux levier", 12, 6, [{ type: "door", mode: "open", target: wallUuid("butin", "gate") }])],
  tokens: [token("guard", 2, 2, { key: "corpse", name: "Garde mort", dead: true }), token("hero", 2, 2), token("small", 2, 6),
    token("guard", 12, 2, { key: "dead foe", name: "Ennemi mort", dead: true, disposition: -1, ...tinted("#9a5a5a") }),
    token("guard", 6, 4, { key: "under foe", name: "Mort sous l'ennemi", dead: true, ...tinted("#9a5a5a") }), token("guard", 6, 4, { key: "foe", name: "Ennemi debout", disposition: -1, sort: 10, ...tinted("#e0b050") })],
  spots: [spot("1–3", "Corps", 1, 1), spot("4", "Coffre", 5, 1), spot("5–6", "Piège repéré", 8, 1), spot("7", "Flammes", 8, 5), spot("8", "Levier", 11, 5), spot("9–11", "Ennemi mort", 11, 1), spot("12", "Ennemi debout", 5, 3)]
};

const pair = (key, col, row, on={}, mover={}) => [token("guard", col, row, { key: `${key} under`, name: `Garde ${key} dessous`, displayName: 0, ...on }),
  token(mover.actor ?? "guard", col, row, { key, name: `Garde ${key}`, ...mover })];
const FIGHT_PLAN = {
  key: "combat", cols: 24, rows: 10,
  walls: [wall("lane top", [1, 2, 9, 2]), wall("lane bottom", [1, 3, 9, 3])],
  tokens: [
    token("hero", 1, 2), token("guard", 3, 2, { key: "corpse 1", name: "Garde mort", dead: true }), token("guard", 4, 2, { key: "corpse 2", name: "Garde mort", dead: true }),
    ...pair("A", 2, 5), ...pair("B", 6, 5, {}, { actor: "rat", name: "Rat" }), ...pair("C", 10, 5, {}, { actor: "ogre", name: "Ogre" }), ...pair("D", 14, 5, { dead: true }),
    ...pair("E", 17, 5, {}, { actor: "flier", name: "Volante", elevation: 10 }), ...pair("F", 2, 8, { hide: true }), ...pair("G", 6, 8, { name: "Objet d'un sort", flags: { [CORE]: { object: true } } }), ...pair("H", 10, 8),
    token("mage", 14, 8)
  ],
  initiative: { hero: 25, A: 22, B: 20, C: 18, D: 16, E: 14, F: 12, G: 10, H: 8, mage: 5 },
  scroll: "mage",
  spots: [spot("1–2", "Corps au sol", 1, 1), spot("3", "Garde A", 1, 4), spot("4", "Rat", 5, 4), spot("5", "Ogre", 9, 4), spot("6", "Garde D", 13, 4), spot("7", "Volante", 16, 4),
    spot("8", "Garde F", 1, 7), spot("9", "Garde G", 5, 7), spot("10", "Garde H", 9, 7), spot("11–19", "Mage", 13, 7)]
};

export const TABLE_LAYOUTS = [TRAP_WINDOW_PLAN, MENU_PLAN, LOOT_WALK_PLAN, FIGHT_PLAN];
