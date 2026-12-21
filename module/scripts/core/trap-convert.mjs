/**
 * Lot 5d (TRP-52, TRP-57, TRP-102, TRP-106): what a trap token becomes when the GM replaces it with a zone trap — a « DAS · Trap »
 * behavior on its effect area, and an image (a tile) where the token stood. Pure: the caller reads the token (its handle,
 * adapter/trapped.mjs), and writes what this returns (lot 5d-2).
 *
 * The two carriers do not read their links the same way:
 * - a token's trigger and area are its own squares (the region laid under it) unless named; with a trigger elsewhere, the token is the
 *   **origin**, with a detection of its own; without, the token is the trigger itself and there is one detection only;
 * - a zone's area is the region that carries it, its trigger is named when elsewhere, its origin is a named tile or region.
 * So a token with one detection gives its image a copy of it: otherwise the image of a spotted trap would stay hidden.
 */
import { toDraft, fromDraft, PREFIX, HANDOUT_PREFIX } from "./trap-draft.mjs";
import { normalizeTrap, trapLinked } from "./traps.mjs";
import { concealed } from "./hidden.mjs";
import { normalizeAction } from "./mechanisms.mjs";

const FLAG = "darsh-loot";

/** What a conversion may leave behind, said by the confirmation (lang `TrapConvert.NotCarried`). */
export const NOT_CARRIED = ["actor", "activity", "picture", "shownByHand", "ring", "attached", "attachedHidden"];

/** `{ "a.b": 1 }` → `{ a: { b: 1 } }`, for the paths that start with `prefix` (removed). */
function nest(writes, prefix) {
  const out = {};
  for ( const [path, value] of Object.entries(writes) ) {
    if ( !path.startsWith(prefix) ) continue;
    const keys = path.slice(prefix.length).split(".");
    const last = keys.pop();
    keys.reduce((o, k) => (o[k] ??= {}), out)[last] = structuredClone(value);
  }
  return out;
}

/** Statistics a token's own actor may differ by without the GM's doing: the object immunities the module adds (runtime/trap-tokens.mjs). */
const OURS = new Set(["traits.di.value", "traits.ci.value"]);

function leafPaths(obj, prefix="") {
  return Object.entries(obj ?? {}).flatMap(([k, v]) => ((v && (typeof v === "object") && !Array.isArray(v))
    ? leafPaths(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
}

/**
 * Did the GM change this token's own actor (an unlinked token's delta, as stored)? Items, effects or statistics: the zone trap points at
 * the world actor, so they are not carried.
 */
export function actorChanged(delta) {
  if ( !delta ) return false;
  return !!delta.items?.length || !!delta.effects?.length || leafPaths(delta.system).some(path => !OURS.has(path));
}

/**
 * Where the zone trap's three elements go.
 * @param {{ auto: string, trigger?: string|null, area?: string|null, origin?: string|null }} links  the region under the token, and
 *   the named elements **that exist** on the scene (UUIDs)
 * @param {{ masked?: boolean, areaHidden?: boolean, areaShared?: boolean }} state  `areaHidden`: the named area's core « Hidden » box;
 *   `areaShared`: another trap uses it
 * @returns {{ area: "auto"|"named"|"copy", trigger: string|null, origin: "tile"|"named", oneDetection: boolean, keepsAuto: boolean }}
 *   `area`: the region that gets the behavior (« copy »: a new one, of the named area's shape); `trigger`: null when it is that region
 */
export function convertedLinks({ auto, trigger=null, area=null, origin=null }, { masked=false, areaHidden=false, areaShared=false }={}) {
  const named = !!area && (area !== auto);
  // A zone is out of play when its own region is hidden, a token was not; hidden with its whole group, it is simply out of play.
  const place = !named ? "auto" : (((areaHidden && !masked) || areaShared) ? "copy" : "named");
  const from = trigger ?? auto;
  const carrying = { auto, named: area, copy: null }[place];
  return {
    area: place,
    trigger: (from === carrying) ? null : from,
    origin: origin ? "named" : "tile",
    oneDetection: !trigger && !origin,
    keepsAuto: (place === "auto") || (from === auto)
  };
}

/** The image that takes the token's place: same picture, size, place and floor. */
function originTile(token, { found, wasHidden }) {
  const { src, anchorX, anchorY, fit, scaleX, scaleY, tint, alphaThreshold } = token.texture;
  return {
    texture: { src, anchorX, anchorY, fit, scaleX, scaleY, tint, alphaThreshold },
    x: Math.round(token.center.x), y: Math.round(token.center.y), width: Math.round(token.width), height: Math.round(token.height),
    elevation: token.elevation ?? 0, levels: token.level ? [token.level] : [],
    rotation: token.lockRotation ? 0 : (token.rotation ?? 0), alpha: token.alpha ?? 1,
    // Born hidden, out of play like its trap; adapter/trap-origin.mjs gives it the state of its memo once the trap is found and in play:
    // shown, or still hidden when the GM had hidden a found trap by hand.
    hidden: true, flags: { [FLAG]: { trapOrigin: true, concealedTile: found && wasHidden } }
  };
}

/**
 * The zone trap of a trap token.
 * @param {object} o
 * @param {object} o.raw            the token's `flags.darsh-loot.trap`, as stored
 * @param {object} [o.flags]        the token's other `flags.darsh-loot` (`handout`, `trapTried`, `sourceTried`, `trapMaskWas`)
 * @param {object} o.token          `{ name, hidden, center: {x, y}, width, height (pixels), elevation, level, rotation, lockRotation,
 *                                  alpha, texture, ring }`
 * @param {string} o.actor          the **world** actor's UUID (never the token's own copy)
 * @param {object} o.links          see `convertedLinks`
 * @param {boolean} [o.masked]      the trap is out of play (adapter/trapped.mjs `trapMasked`)
 * @param {boolean} [o.mark]        out of play, and no region the zone trap keeps is hidden: it carries the mark itself
 * @param {boolean} [o.areaHidden]  see `convertedLinks`
 * @param {boolean} [o.areaShared]
 * @param {object|null} [o.delta]   an unlinked token's actor delta, as stored
 * @param {boolean} [o.activityMissing]  the chosen activity is not on the world actor
 * @param {boolean} [o.attached]  regions follow this token: they stay on the scene, attached to nothing
 * @param {boolean} [o.slept]  one of them sleeps with this hidden token: it stays hidden
 * @returns {{ links: object, behavior: { name: string, system: object, flags: object }, tile: object|null, masked: boolean,
 *   notCarried: string[] }}  `behavior.system.source.uuid` is null when `tile` is to be made: the caller names it. `notCarried`:
 *   what the confirmation must say (`NOT_CARRIED`)
 */
export function convertTrapToken({ raw, flags={}, token, actor, links, masked=false, mark=false, areaHidden=false, areaShared=false, delta=null,
  activityMissing=false, attached=false, slept=false }) {
  if ( !actor ) throw new Error("convertTrapToken: a world actor is needed");
  raw ??= {};
  const where = convertedLinks(links, { masked, areaHidden, areaShared });
  const draft = toDraft("token", raw, { handout: flags.handout, enabled: true });
  const originHidden = where.oneDetection ? draft.hidden : draft.source.hidden;
  const writes = fromDraft("zone", { ...draft, kind: "zone", label: token.name ?? "", actor, activation: "enter",
    activity: activityMissing ? "" : draft.activity, triggerRegion: where.trigger, source: { uuid: links.origin ?? null, hidden: originHidden },
    effectRegion: null });   // null: a zone with this field reads as a 0.16.0 trap
  const system = { ...nest(writes, PREFIX.zone), triggeredAt: normalizeTrap(raw).triggeredAt, linked: trapLinked(raw), ...(mark ? { masked: true } : {}) };

  const tried = [...(flags.trapTried ?? [])];
  const originTried = where.oneDetection ? [...tried] : [...(flags.sourceTried ?? [])];
  const own = { checksFrom: actor };   // the DCs stand as they are: never read again from the actor's text (runtime/traps.mjs)
  if ( tried.length ) own.tried = tried;
  if ( originTried.length ) own.sourceTried = originTried;
  if ( draft.handout.src || draft.handout.caption ) own.handout = nest(writes, HANDOUT_PREFIX);

  // What the token showed players: its own state, or the one it had before it was put out of play.
  const wasHidden = masked && (flags.trapMaskWas !== undefined) ? (flags.trapMaskWas === true) : ((token.hidden === true) && !masked);
  const found = !concealed((links.trigger && !links.origin) ? draft.source.hidden : draft.hidden);
  const madeTile = where.origin === "tile";
  const notCarried = [];
  if ( actorChanged(delta) ) notCarried.push("actor");
  if ( activityMissing && draft.activity ) notCarried.push("activity");
  if ( !madeTile ) notCarried.push("picture");
  else {
    if ( !found && !wasHidden && !masked ) notCarried.push("shownByHand");
    if ( token.ring?.enabled ) notCarried.push("ring");
  }
  if ( attached ) notCarried.push("attached");
  if ( slept ) notCarried.push("attachedHidden");
  return { links: where, behavior: { name: token.name || "", system, flags: { [FLAG]: own } },
    tile: madeTile ? originTile(token, { found, wasHidden }) : null, masked, notCarried };
}

/**
 * A mechanism's actions once a trap changed document (converted, or put back): the « trap » actions that named `from` name `to`.
 * Null when none did: nothing to write.
 * @param {object[]} actions  as stored
 */
export function retargetTrapActions(actions, from, to) {
  const hit = a => { const n = normalizeAction(a); return (n.type === "trap") && (n.target === from); };
  if ( !from || !to || !(actions ?? []).some(hit) ) return null;
  return actions.map(a => (hit(a) ? { ...a, target: to } : { ...a }));
}
