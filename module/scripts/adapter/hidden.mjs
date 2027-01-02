/**
 * What is hidden on a scene (SPEC §3.12, « cachée » option): the hidden DAS areas (`system.hidden` field) and the
 * hidden walls (secret door, ethereal wall: `flags.darsh-loot.hidden`). Read only: the writes are in
 * runtime/hidden.mjs, on the GM side.
 */
import { MODULE_ID } from "../shared.mjs";
import { normalizeHidden, concealed, wallKind, pointSegmentDistance, closestOnSegment, stepToward, HIDDEN_DEFAULTS, hiddenSkills, configureHiddenSkills }
  from "../core/hidden.mjs";
import { regionDistance } from "./dnd5e.mjs";
import { configureDisarmTools } from "../core/trap-disarm.mjs";

const fields = foundry.data.fields;

export function registerSkills() {
  // Pick up new skills added by dnd5e automatically for both detection and disarming.
  configureHiddenSkills(() => CONFIG.DND5E.skills ?? {});
  // dnd5e resolves tool names from the localized equipment index.
  configureDisarmTools(() => CONFIG.DND5E.tools ?? {}, id => globalThis.dnd5e?.documents?.Trait?.keyLabel?.(id, { trait: "tool" }));
}

/** The `hidden` field group of a DAS area (one instance per type: the core localises each field once). */
export function hiddenField() {
  const d = HIDDEN_DEFAULTS;
  return new fields.SchemaField({
    enabled: new fields.BooleanField({ initial: d.enabled }),
    skill: new fields.StringField({ required: true, blank: false, initial: d.skill,
      choices: hiddenSkills }),
    dc: new fields.NumberField({ required: true, integer: true, min: 1, max: 40, initial: d.dc }),
    passive: new fields.NumberField({ required: true, min: 0, max: 120, initial: d.passive }),
    radius: new fields.NumberField({ required: true, min: 0, max: 120, initial: d.radius }),
    found: new fields.BooleanField({ initial: d.found }),
    text: new fields.StringField({ required: true, blank: true, initial: d.text })
  });
}

/** The types of DAS areas (all have the `hidden` field). */
const isDasZone = behavior => behavior.type?.startsWith(`${MODULE_ID}.`);

/**
 * Traps and their relays (0.17.0): their detection is separate (adapter/trapped.mjs) — a trap is placed on its area of effect, its
 * trigger and its source can be elsewhere. Names written here: adapter/trap-behavior.mjs imports this file.
 */
const TRAP_TYPES = new Set([`${MODULE_ID}.trap`, `${MODULE_ID}.trapTrigger`]);

/** A DAS area still hidden from players? (Not a trap: see adapter/trapped.mjs.) */
export const behaviorConcealed = behavior => isDasZone(behavior) && !TRAP_TYPES.has(behavior.type) && concealed(behavior.system?.hidden);

/** Does a region carry a still hidden DAS area? */
export const regionConcealed = region => region.behaviors.some(b => !b.disabled && behaviorConcealed(b));

/** Settings of a hidden wall (flags), complete. */
export const wallHidden = wall => normalizeHidden(wall.getFlag(MODULE_ID, "hidden") ?? {});

/**
 * A hidden object of a scene, in a common shape: `{ kind, doc, hidden, tried, target(token) }`. `kind` says what is
 * found (container, macro, scene, document, secret, ethereal); `target(token)` returns the aimed point for line of sight
 * and the distance (in scene units) from that token.
 */
function zoneThing(behavior) {
  const region = behavior.region;
  return {
    kind: behavior.type.slice(MODULE_ID.length + 1),
    key: behavior.uuid,
    doc: behavior,
    hidden: normalizeHidden(behavior.system.hidden),
    tried: behavior.getFlag(MODULE_ID, "tried") ?? [],
    scene: region.parent,
    distance: token => regionDistance(token, region),
    // The point of the region closest to the token: its centre if inside, otherwise the closest of the vertices.
    aim: token => {
      const c = tokenCenter(token);
      const b = region.bounds;
      const center = { x: b.x + (b.width / 2), y: b.y + (b.height / 2) };
      return region.polygonTree.testPoint(c) ? c : center;
    },
    level: region,
    triedFlag: "tried",
    markFound: () => behavior.update({ "system.hidden.found": true })
  };
}

function wallThing(wall) {
  const [ax, ay, bx, by] = wall.c;
  const a = { x: ax, y: ay }, b = { x: bx, y: by };
  return {
    kind: wallKind(wall),
    key: wall.uuid,
    doc: wall,
    hidden: wallHidden(wall),
    tried: wall.getFlag(MODULE_ID, "tried") ?? [],
    scene: wall.parent,
    distance: token => {
      const scene = token.parent;
      const px = pointSegmentDistance(tokenCenter(token), a, b) - (Math.min(token._source.width, token._source.height) * scene.grid.size / 2);
      return Math.max(0, px) / scene.grid.size * scene.grid.distance;
    },
    // Just in front of the wall, on the token's side: the wall itself (an ethereal wall blocks sight) must not count.
    aim: token => {
      const c = tokenCenter(token);
      return stepToward(closestOnSegment(c, a, b), c, 4);
    },
    level: wall,
    triedFlag: "tried",
    markFound: () => wall.setFlag(MODULE_ID, "hidden", { ...wallHidden(wall), found: true })
  };
}

/** Everything still hidden on a scene. */
export function concealedThings(scene) {
  const out = [];
  if ( !scene ) return out;
  for ( const region of scene.regions ) {
    // Lot 1a (OBJ-30): a region masked from players hides nothing that can be found.
    if ( region.hidden ) continue;
    for ( const behavior of region.behaviors ) {
      if ( !behavior.disabled && behaviorConcealed(behavior) ) out.push(zoneThing(behavior));
    }
  }
  for ( const wall of scene.walls ) {
    const h = wallHidden(wall);
    if ( concealed(h) && wallKind(wall) ) out.push(wallThing(wall));
  }
  return out;
}

/** Centre of a token, in scene pixels (positions from `_source`). */
export function tokenCenter(token) {
  const size = token.parent.grid.size;
  return { x: token._source.x + (token._source.width * size / 2), y: token._source.y + (token._source.height * size / 2) };
}

/** Same level? (V14: a region or a wall outside the token's level is not seen.) */
function sameLevel(token, doc) {
  const level = token._source.level;
  if ( !level || (typeof doc.includedInLevel !== "function") ) return true;
  return doc.includedInLevel(level);
}

/**
 * Does the token see this point with no wall between them? Tested on the client's canvas (the active GM): if its viewed scene is not
 * the token's, it cannot be tested and the answer is yes.
 */
export function lineOfSight(token, point) {
  const scene = token.parent;
  if ( canvas.scene !== scene ) return true;
  const origin = { ...tokenCenter(token), elevation: token._source.elevation ?? 0 };
  const level = scene.levels?.get?.(token._source.level) ?? canvas.level;
  try {
    return !CONFIG.Canvas.polygonBackends.sight.testCollision(origin, { ...point, elevation: origin.elevation },
      { type: "sight", mode: "any", level });
  } catch(err) {
    return true;
  }
}

/**
 * Is at least part of this box (in grid squares: `{ col, row, w, h }`, what a source's `box()` gives) in the token's line of
 * sight? Its centre and four points near its corners are tried: a wall that hides only part of it does not hide it. Lot 0
 * (audit of 2026-11-26, defect 16): the GM client only checked the distance, so a crafted request searched through a wall.
 * No box (a shop without a token), or a scene the GM client is not viewing: cannot be tested, yes.
 */
export function boxInSight(token, box) {
  if ( !box ) return true;
  const size = token.parent.grid.size;
  const x = box.col * size, y = box.row * size, w = box.w * size, h = box.h * size;
  const inset = 0.25;
  const points = [{ x: x + (w / 2), y: y + (h / 2) },
    ...[[inset, inset], [1 - inset, inset], [inset, 1 - inset], [1 - inset, 1 - inset]].map(([fx, fy]) => ({ x: x + (w * fx), y: y + (h * fy) }))];
  return points.some(point => lineOfSight(token, point));
}

/** Does the token reach this object: same level, within the given distance, and in line of sight? */
export function reaches(token, thing, distance) {
  if ( thing.scene !== token.parent ) return false;
  if ( !sameLevel(token, thing.level) ) return false;
  if ( thing.distance(token) > distance ) return false;
  return lineOfSight(token, thing.aim(token));
}

/** The passive value of a skill (dnd5e: `system.skills.<id>.passive`). */
export function passiveScore(actor, skill) {
  return actor?.system?.skills?.[skill]?.passive ?? 0;
}

/** The tiles placed in a region (their anchor point within its polygon): they are hidden and revealed with it. */
export function tilesIn(region) {
  return region.parent.tiles.filter(t => region.polygonTree.testPoint({ x: t.x, y: t.y }) && sameLevelDoc(t, region));
}

function sameLevelDoc(tile, region) {
  const levels = tile.levels;
  if ( !levels?.size || (typeof region.includedInLevel !== "function") ) return true;
  return [...levels].some(id => region.includedInLevel(id));
}

/** A player character (a token a player owns): it is the one who discovers. */
export const playerToken = token => !!token?.actor?.hasPlayerOwner;

/** The users who read a discovery message: the character's players, and the GMs (moved from runtime/hidden.mjs, lot 1b). */
export function readersOf(actor) {
  return game.users.filter(u => u.isGM || actor?.testUserPermission(u, "OWNER")).map(u => u.id);
}
