/**
 * Une « source » de butin : ce qu'on fouille. Un cadavre (token d'un PNJ mort), un conteneur (comportement de
 * région), les poches d'un PNJ vivant, la boutique d'un marchand. La fenêtre, la prise et les contrôles du MJ ne connaissent que cette forme commune.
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

/** Emprise d'un token, en cases (positions de `_source`). */
function tokenBox(token) {
  const size = token.parent.grid.size;
  return { col: token._source.x / size, row: token._source.y / size, w: token._source.width, h: token._source.height };
}

/** Emprise d'une région (sa boîte englobante), en cases : un tas d'une demi-case donne des fractions. */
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
    // La région elle-même encore sur sa scène (un tas vidé est supprimé avec sa région : ses objets locaux restent).
    exists: () => !!behavior.parent?.parent?.regions.get(behavior.parent.id)
      && !!behavior.parent.behaviors.get(behavior.id) && !behavior.disabled,
    locked: () => !!behavior.system.locked,
    box: () => regionBox(behavior.region),
    distance: looter => regionDistance(looter, behavior.region)
  };
}

/**
 * Une zone interactive « DAS · … » (SPEC §3.12) : rien à fouiller, mais la même portée et la même marche qu'un conteneur.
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
 * Un piège repéré, à désamorcer (SPEC §3.12) : la même portée et la même marche qu'une zone. 0.17.0 : `place` est l'endroit cliqué,
 * son déclencheur ou sa source (une région ou une tuile) ; sans lui, son déclencheur. `handle`: the trap's handle when the caller has it.
 */
export function trapSource(behavior, place=null, handle=null) {
  // 0.17.0 (étape 11 bis) : un token piège n'est pas un comportement de région.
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
 * Étape 13 (issue darsh-loot#4) : une région qu'on actionne d'un clic sans « DAS · Mécanisme » — le déclencheur au clic d'un piège (un
 * levier, un bouton piégé). La même portée et la même marche qu'une zone.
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

/** Un token piège, comme source à désamorcer. */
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

/** Les poches d'un PNJ vivant (vol à la tire, SPEC §3.3). @param {TokenDocument} token */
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
 * La boutique d'un marchand vivant (SPEC §3.7) : son token sur une scène, ou — une boutique sans token, que le MJ montre
 * aux joueurs — l'acteur lui-même, qui n'a ni place ni portée.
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
 * 0.21.0 (issue #5) : les poches d'un personnage, quand un PNJ du MJ le vole. Jouée chez le MJ seul (pas de requête : `resolveSource`
 * ne la connaît pas) ; sert à la fenêtre du MJ et à la marche d'approche du voleur.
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

/** Retrouver une source depuis ce qui voyage dans une requête. */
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
