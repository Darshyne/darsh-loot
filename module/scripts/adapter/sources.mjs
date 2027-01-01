/**
 * A loot "source": what is searched. A corpse (token of a dead NPC), a container (region
 * behaviour), the pockets of a living NPC, a merchant's shop. The window, the taking and the GM's checks only know this common shape.
 */
import { loc } from "../shared.mjs";
import { searchableCorpse, tokenDistance, regionDistance } from "./dnd5e.mjs";
import { CONTAINER_TYPE } from "./container-behavior.mjs";
import { ZONE_TYPES } from "./zone-behaviors.mjs";
import { TRAP_ZONE } from "./trap-behavior.mjs";
import { trapHandle, placeDistance, clickTrapsOn, handleKnown, enterActivated } from "./trapped.mjs";
import { boxesMeet } from "../core/approach.mjs";
import { livingNPC, livingPC } from "./theft.mjs";
import { merchantToken, merchantAlive, isMerchant } from "./shop.mjs";

/** A token's footprint, in squares (positions from `_source`). */
function tokenBox(token) {
  const size = token.parent.grid.size;
  return { col: token._source.x / size, row: token._source.y / size, w: token._source.width, h: token._source.height };
}

/** A region's footprint (its bounding box), in squares: a half-square pile gives fractions. */
function regionBox(region) {
  const size = region.parent.grid.size;
  const b = region.bounds;
  return { col: b.x / size, row: b.y / size, w: b.width / size, h: b.height / size };
}

/** @param {TokenDocument} token */
export function corpseSource(token) {
  return {
    kind: "corpse",
    uuid: token.uuid,
    key: `corpse-${token.id}`,
    doc: token,
    get actor() { return token.actor; },
    get name() {
      const shown = [CONST.TOKEN_DISPLAY_MODES.HOVER, CONST.TOKEN_DISPLAY_MODES.ALWAYS].includes(token.displayName);
      return (game.user.isGM || shown) ? token.name : loc("Window.Corpse");
    },
    get img() { return token.texture?.src; },
    exists: () => !!token.parent?.tokens.get(token.id) && searchableCorpse(token),
    locked: () => false,
    box: () => tokenBox(token),
    distance: looter => ((looter.parent === token.parent) ? tokenDistance(looter, token) : Infinity)
  };
}

/** @param {RegionBehavior} behavior */
export function containerSource(behavior) {
  return {
    kind: "container",
    uuid: behavior.uuid,
    key: `container-${behavior.id}`,
    doc: behavior,
    get actor() { return behavior.system.actor ? fromUuidSync(behavior.system.actor, { strict: false }) : null; },
    get name() { return behavior.system.displayName || loc("Window.Container"); },
    get img() { return null; },
    // The region itself still on its scene (an emptied pile is deleted with its region: its local objects remain).
    exists: () => !!behavior.parent?.parent?.regions.get(behavior.parent.id)
      && !!behavior.parent.behaviors.get(behavior.id) && !behavior.disabled,
    locked: () => !!behavior.system.locked,
    box: () => regionBox(behavior.region),
    distance: looter => regionDistance(looter, behavior.region)
  };
}

/**
 * A "DAS · …" interactive area (SPEC §3.12): nothing to search, but the same reach and the same walk as a container.
 * @param {RegionBehavior} behavior
 */
export function zoneSource(behavior) {
  return {
    kind: "zone",
    uuid: behavior.uuid,
    key: `zone-${behavior.id}`,
    doc: behavior,
    get actor() { return null; },
    get name() { return behavior.system.displayName; },
    get img() { return null; },
    exists: () => !!behavior.parent?.parent?.regions.get(behavior.parent.id)
      && !!behavior.parent.behaviors.get(behavior.id) && !behavior.disabled,
    locked: () => false,
    box: () => regionBox(behavior.region),
    distance: looter => regionDistance(looter, behavior.region)
  };
}

/**
 * A spotted trap, to disarm (SPEC §3.12): the same reach and the same walk as an area. 0.17.0: `place` is the spot clicked,
 * its trigger or its source (a region or a tile); without it, its trigger. `handle`: the trap's handle when the caller has it.
 */
export function trapSource(behavior, place=null, handle=null) {
  // 0.17.0 (step 11 bis): a trap token is not a region behaviour.
  const base = (behavior.documentName === "Token") ? tokenTrapBase(behavior)
    : { ...zoneSource(behavior), kind: "trap", key: `trap-${behavior.id}` };
  const h = handle ?? trapHandle(behavior);
  let at = place ?? h?.triggerRegion ?? behavior.region;
  if ( !at ) return base;
  const boxOf = doc => (doc.documentName === "Tile") ? tileBox(doc) : (doc.documentName === "Token") ? tokenBox(doc) : regionBox(doc);
  // Owner, 2026-12-26: walking to disarm a trap must never set it off. Its spotted trigger, when creatures set it off by walking on
  // it, is where nobody stops: a source standing in that trigger is reached from the trigger's edge (the trigger becomes the place),
  // and a source elsewhere is never approached from a square of the trigger (`avoid`, runtime/approach.mjs).
  const trigger = (h?.triggerRegion && (h.triggerRegion.documentName === "Region") && enterActivated(h) && handleKnown(h)) ? h.triggerRegion : null;
  if ( trigger && (at !== trigger) && boxesMeet(boxOf(at), regionBox(trigger)) ) at = trigger;
  const box = boxOf(at);
  return { ...base, place: at, box: () => box, distance: looter => placeDistance(looter, at),
    avoid: () => ((trigger && (at !== trigger)) ? regionBox(trigger) : null) };
}

/**
 * Step 13 (issue darsh-loot#4): a region operated by a click without « DAS · Mécanisme » — a trap's click trigger (a
 * lever, a booby-trapped button). The same reach and the same walk as an area.
 * @param {RegionDocument} region
 */
export function leverSource(region) {
  return {
    kind: "lever",
    uuid: region.uuid,
    key: `lever-${region.id}`,
    doc: region,
    place: region,
    get actor() { return null; },
    get name() { return clickTrapsOn(region)[0]?.name || region.name; },
    get img() { return null; },
    exists: () => !!region.parent?.regions.get(region.id) && (clickTrapsOn(region).length > 0),
    locked: () => false,
    box: () => regionBox(region),
    distance: looter => regionDistance(looter, region)
  };
}

/** A trap token, as a source to disarm. */
function tokenTrapBase(token) {
  return {
    kind: "trap",
    uuid: token.uuid,
    key: `trap-${token.id}`,
    doc: token,
    get actor() { return null; },
    get name() { return token.name; },
    get img() { return null; },
    exists: () => !!token.parent?.tokens.get(token.id),
    locked: () => false,
    box: () => tokenBox(token),
    distance: looter => placeDistance(looter, token)
  };
}

function tileBox(tile) {
  const size = tile.parent.grid.size;
  return { col: tile.x / size, row: tile.y / size, w: tile.width / size, h: tile.height / size };
}

/** The pockets of a living NPC (pickpocketing, SPEC §3.3). @param {TokenDocument} token */
export function pocketSource(token) {
  return {
    kind: "pocket",
    uuid: token.uuid,
    key: `pocket-${token.id}`,
    doc: token,
    get actor() { return token.actor; },
    get name() {
      const shown = [CONST.TOKEN_DISPLAY_MODES.HOVER, CONST.TOKEN_DISPLAY_MODES.ALWAYS].includes(token.displayName);
      return (game.user.isGM || shown) ? token.name : loc("Steal.Someone");
    },
    exists: () => !!token.parent?.tokens.get(token.id) && livingNPC(token),
    locked: () => false,
    box: () => tokenBox(token),
    distance: looter => ((looter.parent === token.parent) ? tokenDistance(looter, token) : Infinity)
  };
}

/**
 * A living merchant's shop (SPEC §3.7): their token on a scene, or — a shop without a token, which the GM shows
 * to the players — the actor itself, which has neither a place nor a reach.
 * @param {TokenDocument|Actor} token
 */
export function merchantSource(token) {
  if ( token instanceof Actor ) {
    const actor = token;
    return {
      kind: "merchant",
      uuid: actor.uuid,
      key: `merchant-${actor.id}`,
      doc: actor,
      get actor() { return actor; },
      get name() { return actor.name; },
      get img() { return actor.img; },
      exists: () => !!game.actors.get(actor.id) && isMerchant(actor) && merchantAlive(actor),
      locked: () => false,
      box: () => null,
      distance: () => 0
    };
  }
  return {
    kind: "merchant",
    uuid: token.uuid,
    key: `merchant-${token.id}`,
    doc: token,
    get actor() { return token.actor; },
    get name() { return token.name; },
    get img() { return token.actor?.img || token.texture?.src; },
    exists: () => !!token.parent?.tokens.get(token.id) && merchantToken(token),
    locked: () => false,
    box: () => tokenBox(token),
    distance: looter => ((looter.parent === token.parent) ? tokenDistance(looter, token) : Infinity)
  };
}

/**
 * 0.21.0 (issue #5): a character's pockets, when a GM's NPC steals from them. Played on the GM side only (no query: `resolveSource`
 * does not know it); used for the GM's window and for the thief's approach walk.
 * @param {TokenDocument} token
 */
export function victimSource(token) {
  return {
    kind: "victim",
    uuid: token.uuid,
    key: `victim-${token.id}`,
    doc: token,
    get actor() { return token.actor; },
    get name() { return token.name; },
    exists: () => !!token.parent?.tokens.get(token.id) && livingPC(token),
    locked: () => false,
    box: () => tokenBox(token),
    distance: looter => ((looter.parent === token.parent) ? tokenDistance(looter, token) : Infinity)
  };
}

/** Find a source back from what travels in a query. */
export function resolveSource({ kind, uuid }) {
  const doc = fromUuidSync(uuid, { strict: false });
  if ( !doc ) return null;
  if ( (kind === "corpse") && (doc.documentName === "Token") ) return corpseSource(doc);
  if ( (kind === "pocket") && (doc.documentName === "Token") ) return pocketSource(doc);
  if ( (kind === "merchant") && ["Token", "Actor"].includes(doc.documentName) ) return merchantSource(doc);
  if ( (kind === "container") && (doc.type === CONTAINER_TYPE) ) return containerSource(doc);
  if ( (kind === "zone") && ZONE_TYPES.includes(doc.type) ) return zoneSource(doc);
  if ( (kind === "trap") && (doc.type === TRAP_ZONE) ) return trapSource(doc);
  if ( (kind === "lever") && (doc.documentName === "Region") ) return leverSource(doc);
  return null;
}
