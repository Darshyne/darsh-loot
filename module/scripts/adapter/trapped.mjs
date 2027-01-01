/**
 * What can be trapped (SPEC §3.12, 0.16.0): a « DAS · Piège » area, a trapped container, a trapped door. All three are read
 * and written here in a single shape, the trap **handle**, so that triggering, disarming, detection and
 * drawing (runtime/traps.mjs, runtime/hidden.mjs, runtime/highlight.mjs) only know it.
 *
 * - area: the behaviour's fields (`system.*`, its « cachée » option in `system.hidden`);
 * - container: the `system.trap` group of the « DAS · Conteneur » behaviour;
 * - door: the wall's `flags.darsh-loot.trap` flag (a door: `door` ≠ 0), set in the wall's window.
 *
 * 0.17.0 (traps v2): the handle also says where the **trigger** is (`triggerRegion`, or the door), the **source** (`source.doc`:
 * a region or a tile; null: the trigger itself) with its own detection, and the **effect area** (`effectRegion`).
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { normalizeTrap, isTrapCreatureType } from "../core/traps.mjs";
import { isHazard } from "../core/hazards.mjs";
import { activatesOn } from "../core/mechanisms.mjs";
import { normalizeHidden, concealed, pointSegmentDistance, closestOnSegment, stepToward } from "../core/hidden.mjs";
import { TRAP_ZONE, TRAP_RELAY, sceneTraps } from "./trap-behavior.mjs";
import { CONTAINER_TYPE } from "./container-behavior.mjs";
import { regionDistance, tokenDistance } from "./dnd5e.mjs";
import { tokenCenter } from "./hidden.mjs";

/** A door (core door or secret door)? */
export const isDoorWall = wall => (wall?.documentName === "Wall") && (Number(wall.door) > 0);

/** The raw settings of a door's trap. */
const doorTrapRaw = wall => wall.getFlag(MODULE_ID, "trap") ?? {};

/**
 * The trap handle of this document, or null if it carries no active trap.
 * @returns {{ kind: "zone"|"container"|"door", doc, uuid, scene, region: RegionDocument|null, wall: WallDocument|null,
 *   trap: object, hidden: object, name: string, update: (changes: object) => Promise }|null}
 */
export function trapHandle(doc) {
  if ( !doc ) return null;
  if ( doc.documentName === "RegionBehavior" ) {
    if ( doc.disabled ) return null;
    if ( doc.type === TRAP_ZONE ) return handle("zone", doc, "system.", { ...doc.system.toObject(), trigger: doc.system.activation ?? "enter" }, doc.system.hidden);
    if ( doc.type === TRAP_RELAY ) return trapHandle(fromUuidSync(doc.system.trap ?? "", { strict: false }));
    if ( (doc.type === CONTAINER_TYPE) && doc.system.trap?.enabled ) {
      return handle("container", doc, "system.trap.", foundry.utils.deepClone(doc.system.trap), doc.system.trap.hidden);
    }
    return null;
  }
  if ( isDoorWall(doc) ) {
    const raw = doorTrapRaw(doc);
    if ( raw.enabled !== true ) return null;
    // A trap is hidden by nature: without a written « caché » setting, it is.
    return handle("door", doc, `flags.${MODULE_ID}.trap.`, normalizeTrap(raw), { enabled: true, ...(raw.hidden ?? {}) });
  }
  if ( isTrapToken(doc) ) {
    const raw = tokenTrapRaw(doc);
    return handle("token", doc, `flags.${MODULE_ID}.trap.`, { ...normalizeTrap({ enabled: true, ...raw }), trigger: "enter",
      height: Number(raw.height) || 0, actor: doc.actor?.uuid ?? null }, { enabled: true, ...(raw.hidden ?? {}) });
  }
  return null;
}

/* ---- 0.17.0 (step 11 bis): the trap carried by an actor ---- */

/** The raw settings of a token's trap (those of its prototype token, copied on placement, then its own). */
const tokenTrapRaw = token => token.getFlag(MODULE_ID, "trap") ?? {};

/**
 * A trap actor: an NPC of creature type "Trap" (the DMG 2024 traps), or whose prototype token carries a checked trap. Its
 * placed token is a trap; unchecked on the token, it is no longer one.
 */
export function isTrapActor(actor) {
  if ( !actor ) return false;
  const flag = actor.prototypeToken?.flags?.[MODULE_ID]?.trap?.enabled;
  if ( typeof flag === "boolean" ) return flag;
  return (actor.type === "npc") && isTrapCreatureType(actor.system?.details?.type);
}

/** A trap token (trap actor, the token's setting not unchecked). */
export function isTrapToken(token) {
  if ( token?.documentName !== "Token" ) return false;
  const flag = token.getFlag(MODULE_ID, "trap")?.enabled;
  return (typeof flag === "boolean") ? flag : isTrapActor(token.actor);
}

/** A scene's trap tokens. */
export const sceneTrapTokens = scene => (scene?.tokens ?? []).filter(isTrapToken);

/** The region the module places under a trap token (its squares: default trigger and effect area), if there is one. */
export function autoRegionOf(token) {
  return token?.parent?.regions.find(r => r.getFlag(MODULE_ID, "trapToken") === token.id) ?? null;
}

/**
 * TRP-124: a region the module made as a trap's origin (the creation tool, or the conversion at « Save », TRP-130). Its linked tile
 * (`flags.darsh-loot.tile`) is the origin's image: it goes with the region, but moves alone (runtime/follow.mjs).
 */
export const createdSource = doc => (doc?.documentName === "Region") && (doc.getFlag?.(MODULE_ID, "trapSource") === true);

/** A scene document designated by its UUID (region, tile), or null if it does not exist or is elsewhere. */
function placed(uuid, scene, types) {
  if ( !uuid ) return null;
  const doc = fromUuidSync(uuid, { strict: false });
  return (doc && types.includes(doc.documentName) && (doc.parent === scene)) ? doc : null;
}

/**
 * The origin of a trap's handle: its document and the detection that counts for it — the trigger's own (`like`) when the trap says
 * « same as the trigger » (TRP-136), else its own settings.
 */
function sourceOf(doc, trap, hidden) {
  const like = trap.source?.likeTrigger === true;
  return { doc, like, hidden: normalizeHidden(like ? hidden : { enabled: true, ...(trap.source?.hidden ?? {}) }) };
}

function handle(kind, doc, prefix, trap, hidden) {
  if ( kind === "token" ) return tokenHandle(doc, prefix, trap, hidden);
  const region = (kind === "door") ? null : doc.region;
  const scene = (kind === "door") ? doc.parent : region?.parent;
  // Effect area and trigger. A 0.17.0 area: its region is the effect area, the trigger is designated (empty: itself).
  // A 0.16.0 area not yet migrated: its region is the trigger, the effect area is designated. A chest: it is the
  // trigger, the effect area is designated (empty: whoever opens). A door: same, without a trigger region.
  const legacy = (kind === "zone") ? placed(trap.effectRegion, scene, ["Region"]) : null;
  let triggerRegion, effectRegion;
  if ( kind === "zone" ) {
    triggerRegion = legacy ? region : (placed(trap.triggerRegion, scene, ["Region"]) ?? region);
    effectRegion = legacy ?? region;
  } else {
    triggerRegion = region;
    effectRegion = placed(trap.effectRegion, scene, ["Region"]);
  }
  const sourceDoc = placed(trap.source?.uuid, scene, ["Region", "Tile"]);
  return {
    kind, doc, uuid: doc.uuid,
    scene,
    region,
    wall: (kind === "door") ? doc : null,
    triggerRegion, effectRegion,
    source: sourceOf(sourceDoc, trap, hidden),
    trap: { ...trap, actor: trap.actor ?? null, activity: trap.activity ?? "", effectRegion: trap.effectRegion ?? null,
      minSize: trap.minSize ?? "sm", initiative: trap.initiative ?? 20 },
    hidden: normalizeHidden(hidden),
    name: (kind === "door") ? "" : (doc.system.displayName || region?.name || ""),
    prefix,
    /** Write fields of the trap: `{ armed: false, "hidden.found": true }`. */
    update: changes => doc.update(Object.fromEntries(Object.entries(changes).map(([k, v]) => [prefix + k, v])))
  };
}

/**
 * The handle of a trap token. By default, the region the module places under it (`autoRegionOf`) is its trigger and its effect
 * area, and the token is the trigger itself (a single detection). A trigger designated elsewhere (a plate) makes the token the
 * **source** (the holes, the statue), with its own detection; a designated source (region, tile) takes precedence.
 */
function tokenHandle(token, prefix, trap, hidden) {
  const scene = token.parent;
  const auto = autoRegionOf(token);
  const trigger = placed(trap.triggerRegion, scene, ["Region"]), zone = placed(trap.effectRegion, scene, ["Region"]);
  const sourceDoc = placed(trap.source?.uuid, scene, ["Region", "Tile"]) ?? (trigger ? token : null);
  return {
    kind: "token", doc: token, uuid: token.uuid,
    scene,
    region: auto,
    wall: null,
    token,
    triggerRegion: trigger ?? auto,
    // TRP-143, TRP-157: no region for « whoever sets it off » nor for « the attack's own area ».
    effectRegion: zone ?? (["opener", "attack"].includes(trap.effectOn) ? null : auto),
    source: sourceOf(sourceDoc, trap, hidden),
    // A zone deleted from the scene leaves its link behind: it no longer wins over the attack's own area (TRP-157).
    trap: { ...trap, activity: trap.activity ?? "", effectRegion: zone ? trap.effectRegion : null, minSize: trap.minSize ?? "sm", initiative: trap.initiative ?? 20 },
    hidden: normalizeHidden(hidden),
    name: token.name ?? "",
    prefix,
    update: (changes, options={}) => token.update(Object.fromEntries(Object.entries(changes).map(([k, v]) => [prefix + k, v])), options)
  };
}

/**
 * Step 13 (issue darsh-loot#4): does an area trap go off when a token enters its trigger, or on a click on it (a booby-trapped
 * lever)? A chest, a door, a trap token: only through their own moments (opening, lockpicking; entry for a token).
 */
export const enterActivated = h => (h?.kind === "token") || ((h?.kind === "zone") && activatesOn(h.trap.trigger, "enter"));
export const clickActivated = h => (h?.kind === "zone") && activatesOn(h.trap.trigger, "click");

/** The zone traps a click on this region sets off (their trigger). `byGM`: the GM's click; for a player, one out of play is not there. */
export function clickTrapsOn(region, byGM=game.user.isGM) {
  if ( !region ) return [];
  return sceneTraps(region.parent).map(trapHandle).filter(h => h && clickActivated(h) && (h.triggerRegion === region) && (byGM || !trapMasked(h)));
}

/**
 * What a player may read of a trap, in a window or in the chat: never its own name, which tells what it does (TRP-119, owner 2026-12-22).
 * A trapped container is called by the container's name; anything else is « this trap ». A hazard is seen by all from the start: it keeps its
 * name (TRP-53, owner 2026-12-22), unless it is out of play: nobody sees that one.
 */
export const publicTrapName = h => (((h.kind === "container") || (isHazard(h.trap) && !trapMasked(h))) && h.name) || loc("TrapZone.ThisTrap");

/**
 * TRP-177: had the players spotted this trap, by its trigger or its origin — whatever its state since: gone off, disarmed? Never one out
 * of play. Read on the handle taken before the trap goes off: going off marks it found.
 */
export const spottedBefore = h => !!h && !trapMasked(h) && (!concealed(h.hidden) || (!!h.source?.doc && !concealed(h.source.hidden)));

/** A trap's own name: a token's, else its label, else its actor's (a chest's or a zone's handle bears the object's name). */
export function ownTrapName(h) {
  if ( h.kind === "token" ) return h.name;
  const label = (h.kind === "door") ? doorTrapRaw(h.doc).label : (h.kind === "container") ? h.doc.system.trap?.label : h.doc.system.label;
  return String(label ?? "").trim() || (h.trap.actor ? fromUuidSync(h.trap.actor, { strict: false })?.name : "") || "";
}

/** The trigger spotted (found, or never hidden) and not disarmed: it shows in red and can be disarmed. */
export const handleKnown = h => !!h && !concealed(h.hidden) && !h.trap.disarmed;

/**
 * The source spotted (0.17.0), and not disarmed: it shows in red, and the effect area with it. Without a separate source, it is the
 * trigger that counts.
 */
export const sourceKnown = h => !!h && !h.trap.disarmed && (h.source.doc ? !concealed(h.source.hidden) : !concealed(h.hidden));

/** A trap token of section 12 (TRP-142): the token is the trap; one of 0.17 has no `effectOn`. */
export const isTokenTrap = h => (h?.kind === "token") && !!h.trap.effectOn;

/**
 * Where such a trap is disarmed from: its trigger (the region of its own squares, or the one the GM drew), and the token when the trigger
 * is elsewhere — unless the players have no image of it (TRP-148): nothing may lead them to a token they do not see.
 */
export function disarmPlaces(h) {
  const token = (h.triggerRegion !== h.region) && (game.user.isGM || !h.trap.noImage);
  return [h.triggerRegion, token ? h.token : null].filter(Boolean);
}

/** Is the trap spotted, by its trigger or by its source? */
export const anyKnown = h => handleKnown(h) || sourceKnown(h);

/**
 * Lot 1a (OBJ-30): the regions whose core « Hidden » switch masks the trap — the region it is set on (a container, a trap zone: its
 * effect area) and its trigger region. Lot 3a-4: hiding one of them masks the whole group (runtime/trap-mask.mjs). The one place that
 * says which regions count (owner, 2026-12-21: a zone hidden by its effect area is out of play too, as lot 1a has it). TRP-131: the
 * source region the module made counts as well; a region the GM named as origin does not (it may be anything on the map).
 */
export const maskingRegions = h => [h?.region, h?.triggerRegion, createdSource(h?.source?.doc) ? h.source.doc : null].filter(Boolean);

/**
 * Lot 1a (OBJ-30), lot 3a-4: the trap is masked from players — one of its masking regions is hidden, or its own mark is set
 * (`masked`: a door, a token, which have no core switch of their own; a zone trap made from such a token, lot 5d). Such a trap cannot be found or disarmed by a player and goes off neither on
 * entry, nor on a click, nor from a lever.
 */
export const trapMasked = h => !!h && (maskingRegions(h).some(r => r.hidden) || (h.trap?.masked === true));

/** May this user be offered « Disarm the trap »: a spotted trap, in play for them (one out of play: the GM alone)? */
export const disarmOffered = h => anyKnown(h) && (game.user.isGM || !trapMasked(h));

/** All the traps of a scene, as handles: areas, chests, doors, and (0.17.0) trap tokens. */
export function allTraps(scene) {
  if ( !scene ) return [];
  return [...sceneTraps(scene).map(trapHandle).filter(Boolean), ...trappedThings(scene), ...sceneTrapTokens(scene).map(trapHandle)];
}

/** Distance from a token to a tile (its box), in scene units. */
export function tileDistance(token, tile) {
  const scene = token.parent;
  if ( tile.parent !== scene ) return Infinity;
  const size = scene.grid.size;
  const c = tokenCenter(token);
  const dx = Math.max(tile.x - c.x, 0, c.x - (tile.x + tile.width));
  const dy = Math.max(tile.y - c.y, 0, c.y - (tile.y + tile.height));
  const px = Math.hypot(dx, dy) - (Math.min(token._source.width, token._source.height) * size / 2);
  return Math.max(0, px) / size * scene.grid.distance;
}

/** Distance from a token to a region, a tile or a (trap) token. */
export function placeDistance(token, doc) {
  if ( doc.documentName === "Tile" ) return tileDistance(token, doc);
  if ( doc.documentName === "Token" ) return (doc.parent === token.parent) ? tokenDistance(token, doc) : Infinity;
  return regionDistance(token, doc);
}

/** The aimed point in a region, a tile or a token, for line of sight: the token's centre if inside, otherwise the shape's centre. */
function aimAt(doc, token) {
  if ( doc.documentName === "Tile" ) return { x: doc.x + (doc.width / 2), y: doc.y + (doc.height / 2) };
  if ( doc.documentName === "Token" ) return tokenCenter(doc);
  const c = tokenCenter(token);
  const r = doc.bounds;
  return doc.polygonTree.testPoint(c) ? c : { x: r.x + (r.width / 2), y: r.y + (r.height / 2) };
}

/** The two ends of a wall. */
export function wallEnds(wall) {
  const [ax, ay, bx, by] = wall.c;
  return [{ x: ax, y: ay }, { x: bx, y: by }];
}

/** Distance from a token to a wall, in scene units (from its edge to the segment). */
export function wallDistance(token, wall) {
  const scene = token.parent;
  if ( wall.parent !== scene ) return Infinity;
  const size = scene.grid.size;
  const [a, b] = wallEnds(wall);
  const c = { x: token._source.x + (token._source.width * size / 2), y: token._source.y + (token._source.height * size / 2) };
  const px = pointSegmentDistance(c, a, b) - (Math.min(token._source.width, token._source.height) * size / 2);
  return Math.max(0, px) / size * scene.grid.distance;
}

/** Distance from a token to the trigger (its region, or the door). */
export function handleDistance(token, h) {
  if ( h.wall ) return wallDistance(token, h.wall);
  const region = h.triggerRegion ?? h.region;
  if ( !region ) return h.token ? placeDistance(token, h.token) : Infinity;
  return regionDistance(token, region);
}

/** Distance from a token to the trap to disarm it: to the closest of what is spotted, trigger or source. */
export function trapDistance(token, h) {
  const parts = [];
  if ( handleKnown(h) || !h.source.doc ) parts.push(handleDistance(token, h));
  if ( h.source.doc && sourceKnown(h) ) parts.push(placeDistance(token, h.source.doc));
  return parts.length ? Math.min(...parts) : handleDistance(token, h);
}

/** A scene's trapped containers and doors (not the « DAS · Piège » areas, read by `sceneTraps`). */
export function trappedThings(scene) {
  const out = [];
  if ( !scene ) return out;
  for ( const region of scene.regions ) {
    for ( const behavior of region.behaviors ) {
      if ( behavior.type !== CONTAINER_TYPE ) continue;
      const h = trapHandle(behavior);
      if ( h ) out.push(h);
    }
  }
  for ( const wall of scene.walls ) {
    const h = trapHandle(wall);
    if ( h ) out.push(h);
  }
  return out;
}

/**
 * The still hidden trap of a chest or a door, in the common shape of hidden objects (adapter/hidden.mjs): passive
 * detection and active search find it like a hiding place. Failed tries are noted separately (`trapTried`), so as not to
 * mix with those of a hiding place or secret door carried by the same document.
 */
export function trapThing(h) {
  // An area keeps its tries where 0.16.0 noted them (`tried`); a chest or a door, separately (`trapTried`).
  const triedFlag = (h.kind === "zone") ? "tried" : "trapTried";
  const base = {
    kind: "trap", key: `${h.uuid}#trap`, doc: h.doc, hidden: h.hidden, scene: h.scene,
    tried: h.doc.getFlag(MODULE_ID, triedFlag) ?? [],
    triedFlag,
    markFound: () => h.update({ "hidden.found": true }),
    distance: token => handleDistance(token, h)
  };
  if ( h.wall ) {
    const [a, b] = wallEnds(h.wall);
    return { ...base, level: h.wall, aim: token => stepToward(closestOnSegment(tokenCenter(token), a, b), tokenCenter(token), 4) };
  }
  const region = h.triggerRegion ?? h.region;
  return { ...base, level: region, aim: token => aimAt(region, token) };
}

/**
 * The still hidden source of a trap (0.17.0), in the same shape: it is found separately, with its skill and its DC. Its failed
 * tries are noted separately (`sourceTried`).
 */
export function sourceThing(h) {
  const doc = h.source.doc;
  return {
    kind: "trapSource", key: `${h.uuid}#source`, doc: h.doc, hidden: h.source.hidden, scene: h.scene,
    tried: h.doc.getFlag(MODULE_ID, "sourceTried") ?? [],
    triedFlag: "sourceTried",
    markFound: () => h.update({ "source.hidden.found": true }),
    distance: token => placeDistance(token, doc),
    level: doc,
    aim: token => aimAt(doc, token)
  };
}

/**
 * What is still hidden of a scene's traps (neither found nor disarmed): their triggers and their separate sources. The « DAS ·
 * Piège » areas are part of it since 0.17.0 (their trigger can be elsewhere than their region).
 * TRP-136: an origin « same as the trigger » is no thing to find: it shows once the trigger is found.
 */
export function concealedTraps(scene) {
  const out = [];
  for ( const h of allTraps(scene) ) {
    if ( h.trap.disarmed || trapMasked(h) ) continue;
    if ( concealed(h.hidden) && (h.wall || h.triggerRegion || h.region) ) out.push(trapThing(h));
    if ( h.source.doc && !h.source.like && concealed(h.source.hidden) ) out.push(sourceThing(h));
  }
  return out;
}

/**
 * A region that traps still hide (0.17.0): the trigger of a « DAS · Piège » area not yet spotted, or a source
 * not yet spotted. Its tiles stay hidden and its core behaviours disabled (runtime/hidden.mjs), like a hidden area.
 * The trapped chest itself stays visible: only its trap is hidden.
 */
export function regionHiddenByTraps(region) {
  return hiddenByTraps(region.parent).has(region);
}

/**
 * Everything a scene's traps still hide (trigger regions, sources), in a single read of the traps: for whoever
 * reviews all regions (runtime/concealed-regions.mjs `syncTrapParts`), rather than rereading all traps for each region.
 * @returns {Set<RegionDocument|TileDocument|TokenDocument>}
 */
export function hiddenByTraps(scene) {
  const out = new Set();
  for ( const h of allTraps(scene) ) {
    if ( h.trap.disarmed ) continue;
    // A booby-trapped lever stays visible (only its trap is hidden), like a trapped chest.
    const trigger = ["zone", "token"].includes(h.kind) ? h.triggerRegion : null;
    if ( trigger && concealed(h.hidden) && !clickActivated(h) ) out.add(trigger);
    if ( h.source.doc && concealed(h.source.hidden) ) out.add(h.source.doc);
  }
  return out;
}
