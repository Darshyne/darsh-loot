/**
 * Test scenes for the owner's eye check: pure makers of document data (actors, walls, regions, spots). No Foundry call, no state.
 * Positions are in squares, column then row, from the top left. Every id is derived from a name: building again gives the same ids.
 *
 * These files are also glued together into one macro (bundle.mjs): only named imports from this folder, no name declared twice.
 */
export const LOOT = "darsh-loot";
export const CORE = "dnd5e-combat";
/** On everything the builder creates: the only thing « remove » goes by. */
export const MARK = { [LOOT]: { essai: true } };
export const PREFIX = "DAS · Essai — ";
export const SQUARE = 100;

/** A 16-character document id, always the same for the same name. */
export function idOf(name) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let h = 2166136261, out = "essai";
  for ( let i = 0; out.length < 16; i++ ) {
    for ( const c of `${name}#${i}` ) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
    out += letters[h % letters.length];
  }
  return out;
}

export const actorUuid = key => `Actor.${idOf(`actor ${key}`)}`;
export const sceneUuid = key => `Scene.${idOf(`scene ${key}`)}`;
export const wallUuid = (scene, key) => `${sceneUuid(scene)}.Wall.${idOf(`wall ${key}`)}`;

/* ---- items and actors: home-made, nothing from a book ---- */

/** One activity, always 5 damage: no attack roll, no save, so the hit points tell whether it went off. */
const dart = (name, type="piercing") => ({ name, type: "feat", img: "icons/svg/thrust.svg", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: [type] }] } } } } });

const abilities = value => Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map(k => [k, { value }]));
const body = ({ size="med", hp=200, walk=30, fly=0, score=10 }) => ({ abilities: abilities(score), traits: { size },
  attributes: { hp: { value: hp, max: hp }, movement: { speeds: { walk: String(walk), ...(fly ? { fly: String(fly) } : {}) } } } });
const SPACE = { tiny: 0.5, lg: 2 };

/** `player`: a character of the player's, one shared sheet. Otherwise a creature of the GM's, each token with its own sheet. */
function creature(name, img, { player=false, items=[], flags={}, ...stats }={}) {
  const side = SPACE[stats.size] ?? 1;
  return { name, img, player, type: player ? "character" : "npc", system: body(stats), items, flags: { ...MARK, ...flags },
    prototypeToken: { name, actorLink: player, width: side, height: side, texture: { src: img }, disposition: player ? 1 : 0, displayName: 50, displayBars: 50,
      bar1: { attribute: "attributes.hp" }, sight: { enabled: false } } };
}

const TOOLS_ITEM = { name: "Outils de voleur (essai)", type: "tool", img: "icons/svg/padlock.svg", system: { type: { value: "", baseItem: "thief" }, proficient: 1 } };
/** A weapon of ours, always at hand. `attack` +20: only a natural 1 misses. */
const weapon = (name, img, kind, range) => ({ name, type: "weapon", img, system: { quantity: 1, equipped: true, proficient: 1, type: { value: kind }, range, damage: { base: { number: 1, denomination: 4, types: ["piercing"] } },
  activities: { dasAttack0000000: { _id: "dasAttack0000000", type: "attack", attack: { bonus: "20", type: { value: kind === "simpleR" ? "ranged" : "melee", classification: "weapon" } } } } } });
const WIZARD = { name: "Magicien (essai)", type: "class", img: "icons/svg/book.svg", system: { identifier: "wizard", levels: 5, spellcasting: { progression: "full", ability: "int" } } };

export const ACTORS = {
  // 30 in every ability: picking a lock (DC 5) or finding a trap (DC 1) never depends on the die.
  hero: creature("Aventurière", "icons/svg/cowled.svg", { player: true, score: 30, items: [TOOLS_ITEM, weapon("Épée (essai)", "icons/svg/sword.svg", "simpleM", { reach: 5, units: "ft" })] }),
  small: creature("Halfelin", "icons/svg/mystery-man.svg", { player: true, size: "sm" }),
  tiny: creature("Familier", "icons/svg/pawprint.svg", { player: true, size: "tiny" }),
  flier: creature("Volante", "icons/svg/wing.svg", { player: true, fly: 60 }),
  mage: creature("Mage", "icons/svg/book.svg", { player: true, score: 18, items: [WIZARD, weapon("Arc (essai)", "icons/svg/target.svg", "simpleR", { value: 200, long: 600, units: "ft" })] }),
  guard: creature("Garde", "icons/svg/shield.svg", { hp: 50, items: [{ name: "Épée du garde", type: "weapon", img: "icons/svg/sword.svg", system: { quantity: 1, properties: ["gear"] } }] }),
  rat: creature("Rat", "icons/svg/mole.svg", { hp: 50, size: "tiny" }),
  ogre: creature("Ogre", "icons/svg/terror.svg", { hp: 80, size: "lg" }),
  // The Core reads the rule on the creature's own item: any bigger creature that carries it may be ridden.
  mount: creature("Monture", "icons/svg/pawprint.svg", { hp: 50, size: "lg", items: [{ name: "Selle (essai)", type: "feat", img: "icons/svg/upgrade.svg", flags: { [CORE]: { mount: { controlled: true } } } }] }),
  dart: creature("Piège à fléchettes", "icons/svg/trap.svg", { items: [dart("Fléchette")] }),
  flame: creature("Flammes", "icons/svg/fire.svg", { items: [dart("Brûlure", "fire")] })
};
export const PLAYER_ACTORS = Object.keys(ACTORS).filter(key => ACTORS[key].player);
export const ROPE = { name: "Corde (essai)", type: "loot", img: "icons/svg/net.svg", flags: MARK };
export const LANTERN = { name: "Lanterne (essai)", type: "loot", img: "icons/svg/light.svg" };

/* ---- walls and doors ---- */

const squares = c => c.map(n => n * SQUARE);
export const wall = (key, c) => ({ key, c: squares(c) });
/** A wall along `x` from row `top` to row `bottom`, open where `doors` has one (a row each). */
export function wallsAround(key, x, top, bottom, rows) {
  const out = [];
  let from = top;
  for ( const row of [...rows].sort((a, b) => a - b) ) { if ( row > from ) out.push(wall(`${key} ${from}`, [x, from, x, row])); from = row + 1; }
  if ( from < bottom ) out.push(wall(`${key} ${from}`, [x, from, x, bottom]));
  return out;
}
export function door(key, x, row, { locked=false, secret=false, trap=null }={}) {
  const flags = {};
  if ( locked ) flags[CORE] = { lock: { pickDc: 5, forceDc: 5, unforceable: false, key: "" } };
  if ( trap ) flags[LOOT] = { trap };
  return { ...wall(key, [x, row, x, row + 1]), door: secret ? 2 : 1, ds: locked ? 2 : 0, doorSound: "woodBasic", flags };
}

/* ---- traps, containers, levers ---- */

/** `found`: already spotted. `dc`: to spot it. */
export const hidden = (found, dc=30) => ({ enabled: true, found, dc, passive: 0, skill: "prc" });
/** What a trapped door or chest carries. */
export const carried = (found, { dc, rearm="never", actor="dart" }={}) => ({ enabled: true, armed: true, disarmed: false, masked: false, actor: actor ? actorUuid(actor) : null, activity: "",
  trigger: "open", rearm, delay: 0, disarmDc: 5, hidden: hidden(found, dc) });
export const region = (key, name, col, row, behaviors, { hide=false, img=null, look=null }={}) => ({ key, name, col, row, behaviors, hide, img, look });
export const chest = (key, label, col, row, system={}, more={}) => region(key, label, col, row,
  [{ type: `${LOOT}.container`, name: label, system: { label, rolled: true, ...system } }], { img: "icons/svg/chest.svg", ...more });
export const zone = (key, label, col, row, { found=false, actor="dart", ...system }={}, more={}) => region(key, label, col, row,
  [{ type: `${LOOT}.trap`, name: label, system: { label, actor: actor ? actorUuid(actor) : null, armed: true, disarmDc: 5, hidden: hidden(found), ...system } }], more);
export const lever = (key, label, col, row, actions, more={}) => region(key, label, col, row,
  [{ type: `${LOOT}.mechanism`, name: label, system: { label, mode: "toggle", actions } }], { img: "icons/svg/lever.svg", ...more });

/* ---- tokens and numbered spots ---- */

export const token = (actor, col, row, more={}) => ({ key: more.key ?? actor, actor, col, row, ...more });
/** `steps`: the protocol's step numbers played there (« 3 », « 1–2 »), `text`: two or three words. */
export const spot = (steps, text, col, row) => ({ steps, text, col, row });
