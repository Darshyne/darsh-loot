/**
 * The DCs of a DMG 2024 trap, read from the text of its feature (SPEC §3.12). The DMG files them in no field: they
 * are in the « Détection et désarmement » paragraph, as dnd5e roll links (`[[/check prc 15]]`,
 * `[[/check DC prc 10]]`, `[[/check skill=inv dc=15]]`), which keep the same form in English and in French.
 *
 * - **Detection**: among the Perception or Investigation checks, the smallest DC (a trap may have two: the
 *   statue's glyph, DC 10, and its plate, DC 15 — spotting one or the other is spotting the trap).
 * - **Disarming**: the Sleight of Hand check (thieves' tools) if there is one; the DMG then says a failure triggers the
 *   trap (the poisoned needle). Without a check, the trap is neutralised once spotted (wire to cut, spike to wedge): DC 1,
 *   a failure does nothing.
 */

import { disarmCheckOf } from "./trap-disarm.mjs";
import { effectOnOf } from "./trap-token.mjs";
import { shotDirection } from "./trap-attack-area.mjs";
import { normalizeImages } from "./trap-images.mjs";
import { normalizeFx } from "./trap-fx.mjs";
import { normalizeOnTrap } from "./trap-effects.mjs";

const DETECT = new Set(["prc", "inv"]);
const DISARM = new Set(["slt"]);

/** The `[[/check …]]` checks of a text: `{ skill, dc }` (skill in dnd5e abbreviation, DC). */
export function checksIn(text) {
  const out = [];
  for ( const match of String(text ?? "").matchAll(/\[\[\/check\s+([^\]]+)\]\]/gi) ) {
    let skill = null, dc = null;
    for ( const token of match[1].trim().split(/\s+/) ) {
      const [key, value] = token.includes("=") ? token.split("=") : [null, token];
      const k = key?.toLowerCase();
      if ( (k === "dc") && /^\d+$/.test(value) ) dc = Number(value);
      else if ( ["skill", "ability"].includes(k) ) skill ??= value.toLowerCase();
      else if ( !k && /^\d+$/.test(value) ) dc ??= Number(value);
      else if ( !k && /^[a-z]{3}$/i.test(value) && (value.toLowerCase() !== "dc") ) skill ??= value.toLowerCase();
    }
    if ( skill && Number.isFinite(dc) ) out.push({ skill, dc });
  }
  return out;
}

/**
 * A trap's settings drawn from its texts: `{ hidden: { skill, dc } | null, disarmDc, failure }`; null if no detection
 * check is found (a homemade actor: nothing is touched).
 * @param {string[]} texts  The descriptions of its objects (HTML).
 */
export function trapChecks(texts) {
  const checks = texts.flatMap(t => checksIn(t));
  const detect = checks.filter(c => DETECT.has(c.skill)).sort((a, b) => a.dc - b.dc)[0] ?? null;
  if ( !detect ) return null;
  const disarm = checks.find(c => DISARM.has(c.skill)) ?? null;
  return {
    hidden: { skill: detect.skill, dc: detect.dc },
    disarmDc: disarm ? disarm.dc : 1,
    failure: disarm ? "trigger" : "nothing"
  };
}

/**
 * The level range a trap activity announces in its name (DMG 2024: « Déclenchement (niveaux 1 à 4) »,
 * « Trigger (Levels 5–10) »): `{ min, max }`, or null if the name says nothing about it.
 */
export function tierRange(name) {
  const match = String(name ?? "").match(/(\d+)\s*(?:–|—|-|à|a|to)\s*(\d+)/i);
  if ( !match ) return null;
  const [min, max] = [Number(match[1]), Number(match[2])];
  return (min <= max) ? { min, max } : null;
}

/**
 * The activity of a trap that fits this level (SPEC §3.12): the one whose range contains it; above all of them, the
 * highest; below, the lowest. Null if no activity announces a range (homemade trap) or without a level.
 * @param {{ id: string, name: string }[]} activities
 * @param {number|null} level
 */
export function pickTier(activities, level) {
  if ( !Number.isFinite(level) ) return null;
  const tiers = activities.map(a => ({ id: a.id, range: tierRange(a.name) })).filter(t => t.range)
    .sort((a, b) => a.range.min - b.range.min);
  if ( !tiers.length ) return null;
  const inside = tiers.find(t => (level >= t.range.min) && (level <= t.range.max));
  if ( inside ) return inside.id;
  return (level > tiers.at(-1).range.max) ? tiers.at(-1).id : tiers[0].id;
}

/**
 * The level that chooses the range, from the targets: the highest character level; with no character among them,
 * the highest CR of the creatures (at least 1). Null without a target.
 * @param {{ character: boolean, level: number }[]} targets
 */
export function targetsLevel(targets) {
  const pcs = targets.filter(t => t.character && Number.isFinite(t.level));
  const pool = pcs.length ? pcs : targets.filter(t => Number.isFinite(t.level));
  if ( !pool.length ) return null;
  return Math.max(...pool.map(t => (t.character ? t.level : Math.max(1, Math.floor(t.level)))));
}

/* ---- trapped chests and doors (0.16.0) ---- */

/**
 * Settings of a trap set on a chest (the container's `system.trap`) or a door (the wall's `flags.darsh-loot.trap`), by default.
 * Same fields as the « DAS · Piège » behaviour, plus `enabled` (is the chest or door trapped?) and `trigger` (when it goes
 * off: on opening, on a failed lockpick, or both). Without an effect area, it only affects the one who opens.
 */
export const TRAP_DEFAULTS = Object.freeze({
  enabled: false, actor: null, activity: "", effectRegion: null, effectMode: "opener", triggerRegion: null, trigger: "open", armed: true, rearm: "never", delay: 60,
  triggeredAt: null, disarmDc: 15, failure: "trigger", disarmed: false, minSize: "sm", initiative: 20, source: Object.freeze({ uuid: null, hidden: {}, likeTrigger: false }),
  linked: true, disarmCheck: "thief", masked: false, effectOn: null, direction: null, destroyed: false, noImage: false, eachRound: false,
  destructible: false, animation: Object.freeze(normalizeFx()), sound: Object.freeze(normalizeFx()), onTrap: Object.freeze(normalizeOnTrap()),
  images: Object.freeze(normalizeImages()), struck: null, soundCut: false
});

/**
 * Lot 3b (TRP-08): a trap is locked unless the GM unlocked it — its elements (trigger, effect area, origin) move together. Absent
 * (every trap made before lot 3b) reads as locked: nothing is written on existing traps, and they keep their offsets.
 */
export const trapLinked = trap => trap?.linked !== false;

/**
 * TRP-175: on a chest or a door the trap belongs to the object: nothing to ungroup. One ungrouped before may still be grouped again.
 * @param {string} kind   a carrier of core/trap-draft.mjs
 */
export const carrierGroups = kind => ["container", "door"].includes(kind);

const TRIGGERS = ["open", "pick", "both"];
const REARMS = ["never", "gm", "time"];

/** The complete settings of a chest or door trap; `hidden` goes through `normalizeHiddenTrap` (provided by the caller). */
export function normalizeTrap(raw={}) {
  const d = TRAP_DEFAULTS;
  const num = (v, def, min) => (Number.isFinite(Number(v)) && (v !== null) && (v !== "") && (Number(v) >= min)) ? Number(v) : def;
  const uuid = v => ((typeof v === "string") && v.trim()) ? v.trim() : null;
  return {
    enabled: raw.enabled === true,
    actor: uuid(raw.actor),
    activity: (typeof raw.activity === "string") ? raw.activity.trim() : "",
    effectRegion: uuid(raw.effectRegion),
    effectMode: (raw.effectMode === "openerAround") ? "openerAround" : d.effectMode,   // lot 4b (TRP-82): without an effect area
    triggerRegion: uuid(raw.triggerRegion),
    trigger: TRIGGERS.includes(raw.trigger) ? raw.trigger : d.trigger,
    armed: (raw.armed !== false) && (raw.destroyed !== true),
    rearm: REARMS.includes(raw.rearm) ? raw.rearm : d.rearm,
    delay: num(raw.delay, d.delay, 0),
    triggeredAt: (Number.isFinite(Number(raw.triggeredAt)) && (raw.triggeredAt !== null) && (raw.triggeredAt !== "")) ? Number(raw.triggeredAt) : null,
    disarmDc: (raw.disarmDc === null) ? null : Math.min(40, Math.round(num(raw.disarmDc, d.disarmDc, 1))),   // TRP-176: null, emptied by the GM
    failure: (raw.failure === "nothing") ? "nothing" : "trigger",
    disarmed: (raw.disarmed === true) || (raw.destroyed === true),   // TRP-147: a destroyed trap neither goes off nor is disarmed
    destroyed: raw.destroyed === true,
    minSize: SIZES.includes(raw.minSize) ? raw.minSize : d.minSize,
    initiative: normalizeInitiative(raw.initiative),
    // TRP-136: ticked, the origin has no detection of its own (adapter/trapped.mjs); absent, it has, as before.
    source: { uuid: uuid(raw.source?.uuid), hidden: raw.source?.hidden ?? {}, likeTrigger: raw.source?.likeTrigger === true },
    linked: trapLinked(raw),
    // Lot 3a-4: a door or a token trap out of play (adapter/trapped.mjs `trapMasked`); dropped here, it was never read as such.
    masked: raw.masked === true,
    disarmCheck: disarmCheckOf(raw),   // lot 3e (TRP-89)
    noImage: raw.noImage === true,   // TRP-148: a trap token the players never see, only its squares
    eachRound: raw.eachRound === true,   // TRP-159: a trap token that acts each round of a combat
    destructible: raw.destructible === true,   // TRP-153: a trap token that can be attacked once spotted
    animation: normalizeFx(raw.animation),   // TRP-70, TRP-212: in its zone
    sound: normalizeFx(raw.sound),
    onTrap: normalizeOnTrap(raw.onTrap),   // TRP-212: on the trap itself
    images: normalizeImages(raw.images),   // TRP-210: a trap token's image once gone off, disarmed, destroyed
    soundCut: raw.soundCut === true,   // TRP-226: the sound of a trap token that goes on, cut by the GM for everyone
    struck: uuid(raw.struck),   // TRP-211: one that acts each round has struck: the id of its line in the tracker, the state of that line alone
    effectOn: effectOnOf(raw),   // TRP-143, TRP-157: a trap token's effect without a region (null: any other trap)
    direction: shotDirection(raw.direction)   // TRP-165: the fixed direction of its attack's own line or cone
  };
}

/** Does the trap go off at this moment ("open": one opens; "pick": a failed lockpick)? An area trap has no `trigger`. */
export function triggersOn(trap, moment) {
  const trigger = trap?.trigger ?? "open";
  return (trigger === "both") || (trigger === moment);
}

/**
 * Is the trap armed at this instant (world time, seconds)? Disarmed: no; armed: yes; otherwise, rearmed by delay if the delay
 * (minutes) has elapsed since its last triggering.
 */
export function armedAt(trap, now) {
  if ( !trap || trap.disarmed ) return false;
  if ( trap.armed ) return true;
  return (trap.rearm === "time") && Number.isFinite(trap.triggeredAt) && (now >= trap.triggeredAt + (trap.delay * 60));
}

/**
 * What a trap writes on itself when going off, at this instant (world time, seconds): unarmed, with the time — that of a
 * rearm by delay. Without rearm (« jamais »), it will not go off again: it is also noted as disarmed, otherwise it would stay
 * highlighted, to be avoided and disarmed for nothing (issue #6). « Remettre en état » or the GM's checkboxes rearm it.
 */
export function firedUpdate(trap, now) {
  const spent = !["gm", "time"].includes(trap?.rearm);
  return { armed: false, triggeredAt: now, ...(spent ? { disarmed: true } : {}) };
}

/* ---- traps v2 (step 11) ---- */

/**
 * 2026-10-28 (user request): a trap is an object (DMG 2024, "Objects") — immune to poison and psychic damage,
 * and to the conditions an object cannot suffer (all but Invisible). The GM's immunities remain; only what is missing is added.
 */
export const TRAP_DAMAGE_IMMUNITIES = Object.freeze(["poison", "psychic"]);
export const TRAP_CONDITION_IMMUNITIES = Object.freeze(["blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled",
  "incapacitated", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"]);

/**
 * The update that adds to an actor the object immunities it lacks (`di`, `ci`: current lists), or null if it has them.
 * `known`: the conditions the system knows (a key it would refuse is not written).
 */
export function objectImmunities(di=[], ci=[], known=null) {
  const has = (list, k) => list.includes(k);
  const addDi = TRAP_DAMAGE_IMMUNITIES.filter(k => !has(di, k));
  const addCi = TRAP_CONDITION_IMMUNITIES.filter(k => !has(ci, k) && (!known || known.includes(k)));
  if ( !addDi.length && !addCi.length ) return null;
  const update = {};
  if ( addDi.length ) update["system.traits.di.value"] = [...di, ...addDi];
  if ( addCi.length ) update["system.traits.ci.value"] = [...ci, ...addCi];
  return update;
}

/** The dnd5e sizes, from the smallest to the largest (`CONFIG.DND5E.actorSizes`), copied here so that this file stays pure. */
export const SIZES = Object.freeze(["tiny", "sm", "med", "lg", "huge", "grg"]);

/**
 * Does a creature of this size trigger a trap set to this minimum size ("sm" by default: a rat, a Tiny
 * familiar pass)? An unknown size triggers.
 */
export function bigEnough(size, minSize="sm") {
  const i = SIZES.indexOf(size), min = SIZES.indexOf(minSize);
  return (i < 0) || (min < 0) || (i >= min);
}

/** The size of a token without an actor, from its width in squares (½: Tiny, 1: Medium, 2: Large…). */
export function sizeOfSpan(cells) {
  const n = Number(cells);
  if ( !(n > 0) ) return "med";
  if ( n < 1 ) return "tiny";
  return SIZES[Math.min(5, Math.floor(n) + 1)];
}

/** A trap's initiative (2026-10-27): an integer from 1 to 40, 20 by default. */
export function normalizeInitiative(value) {
  const n = Number(value);
  return ((value === null) || (value === "") || !Number.isFinite(n)) ? 20 : Math.min(40, Math.max(1, Math.round(n)));
}

/**
 * The migration of a 0.16.0 area trap (placed on its plate, the effect area elsewhere) to 0.17.0 (placed on its effect
 * area, the plate designated as trigger). `system`: the behaviour's data; `regionUuid`: its region. Null if there is
 * nothing to migrate (no separate effect area, or already migrated).
 * @returns {{ effectRegion: string, system: object }|null}
 */
export function migrateZoneTrap(system, regionUuid) {
  const effect = system?.effectRegion;
  if ( !effect || (effect === regionUuid) || system.triggerRegion ) return null;
  return { effectRegion: effect, system: { ...clone(system), effectRegion: null, triggerRegion: regionUuid } };
}

const clone = o => JSON.parse(JSON.stringify(o ?? {}));

/* ---- trap carried by an actor (step 11 bis) ---- */

/**
 * An actor trap by nature: an NPC with the free creature type "Trap" (the DMG 2024 traps: `details.type.value` "custom",
 * `custom` « Trap ») or « Piège » (translated). `type`: dnd5e's `system.details.type`.
 */
export function isTrapCreatureType(type) {
  return (type?.value === "custom") && /^(traps?|pièges?)$/i.test(String(type?.custom ?? "").trim());
}
