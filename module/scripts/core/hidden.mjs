/**
 * What is hidden (SPEC §3.12, « cachée » option): pure rules — who is still hidden, what a passive score
 * finds, the reach of a search, what discovering a wall changes and what hiding it again restores.
 */

/** Settings of a hidden object, by default (an area: `system.hidden`; a wall: `flags.darsh-loot.hidden`). */
export const HIDDEN_DEFAULTS = Object.freeze({
  enabled: false, skill: "prc", dc: 15, passive: 10, radius: 15, found: false, text: ""
});

// Keep the original search roll order, independently of the order in the menus.
const standard = { prc: "DND5E.SkillPrc", inv: "DND5E.SkillInv", arc: "DND5E.SkillArc" };
let readSkills = () => ({});

export function configureHiddenSkills(read) {
  readSkills = read;
}

export const isHiddenSkill = id => Object.hasOwn(standard, id) || Object.hasOwn(readSkills(), id);

export function hiddenSkills() {
  return { ...standard, ...Object.fromEntries(Object.entries(readSkills()).map(([id, skill]) => [id, skill.label])) };
}

/** The complete settings of a hidden object, absent or invalid values replaced by the defaults. */
export function normalizeHidden(raw={}) {
  const num = (v, d, min) => (Number.isFinite(Number(v)) && (Number(v) >= min)) ? Number(v) : d;
  return {
    enabled: raw.enabled === true,
    skill: isHiddenSkill(raw.skill) ? raw.skill : "prc",
    dc: num(raw.dc, HIDDEN_DEFAULTS.dc, 1),
    passive: num(raw.passive, HIDDEN_DEFAULTS.passive, 0),
    radius: num(raw.radius, HIDDEN_DEFAULTS.radius, 0),
    found: raw.found === true,
    text: typeof raw.text === "string" ? raw.text : ""
  };
}

/** Still hidden from the players: the option is checked and nobody has found it. */
export const concealed = raw => !!raw?.enabled && !raw.found;

/**
 * Lot 1a (OBJ-30): one rule for a tile in a region both « masked from players » and « to discover ». Each state keeps a memo of
 * what the tile was before (`flags.darsh-loot.gmHidden`: id → hidden; `flags.darsh-loot.concealed.tiles`: id → hidden). The
 * first memo written holds the tile's origin; the second state reads it from there, never from the tile it already hid.
 * @param {string} id
 * @param {boolean} current          the tile's `hidden` now
 * @param {object} memos
 * @param {object} [memos.masked]    the masking memo, if the region is masked
 * @param {object} [memos.concealed] the to-discover memo's `tiles`, if the region is still to discover
 * @returns {boolean} whether the tile was hidden before either state
 */
export function tileOrigin(id, current, { masked, concealed: hiddenTiles }={}) {
  if ( masked && (id in masked) ) return masked[id] === true;
  if ( hiddenTiles && (id in hiddenTiles) ) return hiddenTiles[id] === true;
  return current === true;
}

/** A tile is hidden when it was before, or while its region is masked, or while it is still to discover. */
export const tileHidden = ({ origin=false, masked=false, concealed: toDiscover=false }={}) => !!(origin || masked || toDiscover);

/**
 * Does a character's passive score for the chosen skill find the object? They must be within
 * the passive detection distance (0: no passive detection) and their passive value must reach the DC.
 */
export function passiveFinds(hidden, distance, passiveScore) {
  const h = normalizeHidden(hidden);
  return h.passive > 0 && (distance <= h.passive) && (Number(passiveScore) >= h.dc);
}

/** The radius of an active search for this object: that of the world setting, or less if the object asks for it. */
export function searchReach(hidden, worldRadius) {
  const h = normalizeHidden(hidden);
  return Math.min(worldRadius, h.radius || worldRadius);
}

/**
 * 0.14.4: what remains to wait before a new search outside combat, in seconds (0: nothing). `minutes`: delay from the
 * setting (0: no delay). A time gone backwards (calendar set back) does not block.
 * 0.16.1: the delay curbs clicks, it does not count a duration of the story — it lifts as soon as either of the two clocks has
 * elapsed it: world time (the GM skips 10 minutes) or real time (without a calendar module, the world clock does not run
 * outside combat). `last` / `now`: `{ world, real }` (seconds of world time, real milliseconds); a lone number is
 * a world time (flag from before 0.16.1).
 */
export function searchWait(last, now, minutes) {
  const delay = (Number(minutes) || 0) * 60;
  if ( !(delay > 0) || (last === undefined) || (last === null) ) return 0;
  const clocks = t => (typeof t === "object") ? { world: Number(t?.world), real: Number(t?.real) } : { world: Number(t), real: NaN };
  const a = clocks(last), b = clocks(now);
  const left = (from, to, span) => (!Number.isFinite(from) || !Number.isFinite(to) || (to < from)) ? 0 : Math.max(0, (from + span) - to);
  const world = left(a.world, b.world, delay);
  // A flag without real time can only be judged by world time; otherwise, the first elapsed delay wins.
  if ( !Number.isFinite(a.real) || !Number.isFinite(b.real) ) return world;
  return Math.min(world, left(a.real, b.real, delay * 1000) / 1000);
}

/** Has the character already failed this object (one try per object and per character)? */
export const alreadyTried = (tried, actorId) => Array.isArray(tried) && tried.includes(actorId);

/** The list of tries, with this character added (without duplicates). */
export const withTry = (tried, actorId) => [...new Set([...(Array.isArray(tried) ? tried : []), actorId])];

/* ---- hidden walls ---- */

/** Core values (CONST.WALL_DOOR_TYPES, CONST.EDGE_SENSE_TYPES), copied to stay pure. */
export const DOOR = Object.freeze({ NONE: 0, DOOR: 1, SECRET: 2 });
export const SENSE = Object.freeze({ NONE: 0, LIMITED: 10, NORMAL: 20 });

/**
 * The kind of a wall that can be hidden: "secret" (secret door) or "ethereal" (ethereal wall: blocks sight, can be
 * walked through — `client/documents/wall.mjs:94`), otherwise null.
 */
export function wallKind({ door, sight, move }) {
  if ( door === DOOR.SECRET ) return "secret";
  if ( (sight !== SENSE.NONE) && (move === SENSE.NONE) ) return "ethereal";
  return null;
}

/**
 * Reveal a wall: what to write and what to remember to hide it again. Secret door → ordinary door (its
 * open / closed / locked state does not change); ethereal wall → it stops blocking sight and light.
 * @returns {{ update: object, original: object }|null}
 */
export function revealWall(wall) {
  const kind = wallKind(wall);
  if ( kind === "secret" ) return { update: { door: DOOR.DOOR }, original: { door: wall.door } };
  if ( kind === "ethereal" ) {
    return { update: { sight: SENSE.NONE, light: SENSE.NONE }, original: { sight: wall.sight, light: wall.light } };
  }
  return null;
}

/* ---- textes ---- */

/** The key of the generic discovery text, depending on what is found. */
export function discoveryKey(kind) {
  return { container: "Cache", macro: "Mechanism", mechanism: "Mechanism", scene: "Passage", document: "Inscription", secret: "SecretDoor",
    ethereal: "Passage", trap: "Trap", trapSource: "TrapSource" }[kind] ?? "Something";
}

/* ---- geometry ---- */

/** Distance from a point to the segment [a, b]. */
export function pointSegmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = (dx * dx) + (dy * dy);
  const t = len2 ? Math.max(0, Math.min(1, (((p.x - a.x) * dx) + ((p.y - a.y) * dy)) / len2)) : 0;
  return Math.hypot(a.x + (t * dx) - p.x, a.y + (t * dy) - p.y);
}

/** The point of the segment [a, b] closest to p. */
export function closestOnSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = (dx * dx) + (dy * dy);
  const t = len2 ? Math.max(0, Math.min(1, (((p.x - a.x) * dx) + ((p.y - a.y) * dy)) / len2)) : 0;
  return { x: a.x + (t * dx), y: a.y + (t * dy) };
}

/** A point moved `step` pixels from `from` towards `to` (to aim just in front of a wall, on the side of whoever looks). */
export function stepToward(from, to, step) {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  if ( !d ) return { ...from };
  return { x: from.x + ((to.x - from.x) * step / d), y: from.y + ((to.y - from.y) * step / d) };
}
