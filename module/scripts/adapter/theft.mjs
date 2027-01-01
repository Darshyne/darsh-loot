/**
 * Pickpocketing (SPEC §3.3): what the victim carries, the difficulty of each object, the DC (on the GM side).
 * Rules: core/theft.mjs.
 */
import { MODULE_ID } from "../shared.mjs";
import { isTrapToken } from "./trapped.mjs";
import { engineObjectToken } from "./engine.mjs";
import { inTurn } from "./ledger.mjs";
import { isMerchant } from "./dnd5e.mjs";
import { gearEntries, coinsOf } from "../core/loot.mjs";
import { theftDC, difficultyOf, priceInGp, purseInGp, purseHandful } from "../core/theft.mjs";


/**
 * A living NPC, that can be stolen from. Lot 0 (audit of 2026-11-26, defect 18): an NPC without maximum hit points (created without
 * any: dnd5e gives it 0 HP, it is not dead for all that) is alive — the rule already made for merchants (`merchantAlive`).
 */
export function livingNPC(tokenDoc) {
  const actor = tokenDoc?.actor;
  if ( !actor || (actor.type !== "npc") ) return false;
  if ( actor.statuses.has("dead") ) return false;
  // 0.17.0: a trap (actor or token) or an engine object has no pockets.
  if ( isTrapToken(tokenDoc) || engineObjectToken(tokenDoc) ) return false;
  const hp = actor.system.attributes?.hp;
  if ( !(Number(hp?.max) > 0) && (hp?.max !== undefined) ) return true;
  return (hp?.value ?? 1) > 0;
}

/** A natural weapon: type "natural", or the Unarmed Strike (dnd5e identifier). */
const naturalWeapon = item => (item.type === "weapon")
  && ((item.system.type?.value === "natural") || (item.system.identifier === "unarmed-strike"));

/** Is the victim on their guard (after a failed theft, or set by the GM)? */
export function isAlert(actor) {
  return !!actor.getFlag(MODULE_ID, "alert");
}

/** The objects already tried by this thief on this victim (a single try per object). */
export function triedBy(actor, thiefId) {
  return new Set(actor.getFlag(MODULE_ID, `tried.${thiefId}`) ?? []);
}

const conversions = () => Object.fromEntries(Object.entries(CONFIG.DND5E.currencies).map(([k, c]) => [k, c.conversion]));

/**
 * How many of a line one theft takes, hence what its weight and value are judged on: one weapon at a time (owner's decisions of
 * 2026-12-26, from a creature then from a character: identical daggers share a line), the whole line for anything else.
 */
export function theftShare(item) {
  const all = item.system.quantity ?? 1;
  return (item.type === "weapon") ? Math.min(1, all) : all;
}

/** Weight of what a theft takes, in lb, whatever the world's unit. */
function weightLb(item) {
  const share = theftShare(item), all = item.system.quantity ?? 1;
  // 0.21.0: the whole stack, contents included for a bag (dnd5e `totalWeightIn`, a number for an object carried by an actor).
  try {
    const total = item.system.totalWeightIn?.("lb");
    // Rounded: twelve daggers of 0.4 kg make 12.000000000000002 lb, and one of them would weigh more than the 1 lb of the first step.
    if ( Number.isFinite(total) ) return (share === all) ? total : Math.round((total * share * 1e6) / all) / 1e6;
  } catch { /* repli ci-dessous */ }
  const w = item.system.weight ?? {};
  const total = (Number(w.value) || 0) * share;
  if ( !w.units || (w.units === "lb") ) return total;
  try { return dnd5e.utils.convertWeight(total, w.units, "lb"); }
  catch { return total; }
}

/** Value of what a theft takes, in gp. */
function valueGp(item) {
  const p = item.system.price ?? {};
  const unit = priceInGp(p.value, CONFIG.DND5E.currencies[p.denomination]?.conversion);
  return unit * theftShare(item);
}

/**
 * What is seen when picking pockets: the objects (NPC equipment, `gear`) with their difficulty, what is worn
 * (not stealable), what this thief has already tried; the purse as one more object (`id: "coins"`).
 */
export function pocketView(actor, thiefId) {
  const tried = triedBy(actor, thiefId);
  const alert = isAlert(actor);
  // 0.21.0: a natural weapon (a character's Unarmed Strike) is not an object one carries.
  const plain = actor.items.filter(i => !naturalWeapon(i)).map(i => ({ id: i.id, type: i.type, quantity: i.system.quantity ?? 0,
    properties: Array.from(i.system.properties ?? []), container: i.system.container ?? null }));
  // 0.21.0: a character's pockets (theft by an NPC) show every physical object; an NPC's, its equipment (`gear`).
  const entries = gearEntries(plain, actor.type === "npc").map(e => {
    const item = actor.items.get(e.id);
    // Named as it leaves: a merchant's goods as they are on the stall, anything else as its gear version.
    const shown = (isMerchant(actor) ? null : item.system.gearPresentationData?.()) ?? { name: item.name };
    const value = valueGp(item);
    const weight = weightLb(item);
    const equipped = !!item.system.equipped;
    const possible = theftDC({ perception: 0, value, weight, equipped }) !== null;
    return { ...e, name: shown.name, img: item.img, equipped, possible, tried: tried.has(e.id),
      difficulty: possible ? difficultyOf({ value, weight, alert }) : null };
  });
  const coins = coinsOf(actor.system.currency);
  const purse = coins.length ? {
    id: "coins", coins, tried: tried.has("coins"), possible: true,
    difficulty: difficultyOf({ value: purseInGp(actor.system.currency, conversions()), weight: 0, alert })
  } : null;
  return { entries, purse, alert };
}

/** On the GM side: the DC to steal this object (or the purse), rolling the victim's Perception if they are on their guard. */
export async function stealDC(actor, itemId) {
  const prc = actor.system.skills?.prc ?? {};
  let perception = prc.passive ?? 10;
  if ( isAlert(actor) ) perception = (await new Roll(`1d20 + ${Number(prc.total) || 0}`).evaluate({ allowInteractive: false })).total;
  if ( itemId === "coins" ) {
    return theftDC({ perception, value: purseInGp(actor.system.currency, conversions()), weight: 0 });
  }
  const item = actor.items.get(itemId);
  if ( !item ) return null;
  return theftDC({ perception, value: valueGp(item), weight: weightLb(item), equipped: !!item.system.equipped });
}

/* ---- 0.21.0 (issue #5): theft by an NPC ---- */

/** A living player character (not dead, not a summon), that an NPC can steal from. */
export function livingPC(tokenDoc) {
  const actor = tokenDoc?.actor;
  if ( !actor || (actor.type !== "character") ) return false;
  if ( actor.statuses.has("dead") || actor.getFlag("dnd5e", "summon.origin") ) return false;
  return !isTrapToken(tokenDoc) && !engineObjectToken(tokenDoc);
}

/** A victim's passive Perception (at least 10 by the rule, core/theft.mjs). */
export const passivePerception = actor => Number(actor.system.skills?.prc?.passive) || 10;

/**
 * What the GM sees of a character's pockets: the pockets view, and for each possible object the exact DC (passive Perception, value,
 * weight); the purse is worth the value of an average handful (25%).
 */
export function victimView(actor, thiefId) {
  const view = pocketView(actor, thiefId);
  const perception = passivePerception(actor);
  const entries = view.entries.map(e => {
    const item = actor.items.get(e.id);
    return { ...e, dc: e.possible ? theftDC({ perception, value: valueGp(item), weight: weightLb(item), equipped: e.equipped }) : null };
  });
  const purse = view.purse ? { ...view.purse, dc: theftDC({ perception, weight: 0,
    value: purseInGp(purseHandful(actor.system.currency, 25), conversions()) }) } : null;
  return { entries, purse, perception };
}

/** The DC of an NPC theft from a character: `coins` with the rolled handful (`handful`), otherwise the object. null: impossible. */
export function victimDC(actor, itemId, handful=null) {
  const perception = passivePerception(actor);
  if ( itemId === "coins" ) return theftDC({ perception, weight: 0, value: purseInGp(handful ?? {}, conversions()) });
  const item = actor.items.get(itemId);
  if ( !item ) return null;
  return theftDC({ perception, value: valueGp(item), weight: weightLb(item), equipped: !!item.system.equipped });
}

/** On the GM side: move coins (`{ gp: 3, sp: 10 }`) from one actor to the other. */
export function moveCoins(from, to, coins) {
  return inTurn([from, to], () => moveCoinsNow(from, to, coins));
}

/** The purses are read here, when the turn comes (adapter/ledger.mjs). */
async function moveCoinsNow(from, to, coins) {
  const cur = from.system.currency ?? {};
  const out = {};
  const add = {};
  const moved = [];
  for ( const [k, n] of Object.entries(coins) ) {
    const v = Math.min(Number(n) || 0, Number(cur[k]) || 0);
    if ( v <= 0 ) continue;
    out[`system.currency.${k}`] = (Number(cur[k]) || 0) - v;
    add[`system.currency.${k}`] = (Number(to.system.currency?.[k]) || 0) + v;
    moved.push({ key: k, value: v });
  }
  if ( !moved.length ) return [];
  // `update` adds `_id` to the received object: the report is made before.
  const before = Object.fromEntries(Object.keys(out).map(k => [k, Number(cur[k.split(".").pop()]) || 0]));
  await from.update(out);
  // Lot 0 (defect 3): coins that left one purse and cannot reach the other go back.
  try { await to.update(add); }
  catch(err) { await from.update(before).catch(() => {}); throw err; }
  return moved;
}
