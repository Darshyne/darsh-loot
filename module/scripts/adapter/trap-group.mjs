/**
 * Lot 3a: the group of each trap on a scene, read from the links its carrier already holds (adapter/trapped.mjs, the trap handle reads
 * the four carriers — zone, container, door, token — and the 0.16 zone), and the index « element → traps ». Rules: core/trap-group.mjs.
 *
 * The index of a scene is kept until a region, region behavior, tile, token or wall of that scene changes: runtime/trap-delete.mjs
 * clears it from the router (`clearTrapGroups`).
 */
import { MODULE_ID } from "../shared.mjs";
import { trapElements, elementIndex } from "../core/trap-group.mjs";
import { prettyName } from "../core/outline.mjs";
import { trapLinked } from "../core/traps.mjs";
import { allTraps, createdSource } from "./trapped.mjs";
import { TRAP_ZONE, TRAP_RELAY } from "./trap-behavior.mjs";
import { MECHANISM_ZONE } from "./zone-behaviors.mjs";

/** The tile a region was made from (lot 1 link: a ground pile's tile, or the tile of « tile → zone »). */
export const linkedTileId = region => region?.getFlag(MODULE_ID, "pile")?.tile ?? region?.getFlag(MODULE_ID, "tile") ?? null;

/** A short name for a document, for the GM's confirmation. */
export function docName(doc) {
  if ( !doc ) return "";
  if ( doc.documentName === "Tile" ) return prettyName(doc.texture?.src) || doc.id;
  if ( doc.documentName === "Wall" ) return doc.id;
  if ( doc.documentName === "RegionBehavior" ) return doc.system?.displayName || doc.system?.label || doc.name || doc.parent?.name || "";
  return doc.name ?? "";
}

const element = (role, doc, extra={}) => (doc ? { role, uuid: doc.uuid, documentName: doc.documentName, name: docName(doc), ...extra } : null);

/** The image tile of a region, as an element (`keep` copied from its region). */
function imageOf(region, keep=null) {
  const id = linkedTileId(region);
  const tile = id ? region.parent?.tiles.get(id) : null;
  return element("image", tile, { keep });
}

/**
 * Lot 3c review: a zone made a hazard has no trigger of its own (one area, runtime/hazards.mjs), but keeps the one it had in its memo
 * (`flags.darsh-loot.beforeHazard`) to give it back as a trap. That region is still the trap's: listed, so out of play and delete
 * cover it.
 */
function keptTrigger(h) {
  if ( (h.kind !== "zone") || (h.doc?.system?.variant !== "hazard") ) return null;
  const uuid = h.doc.getFlag?.(MODULE_ID, "beforeHazard")?.triggerRegion;
  const doc = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  return ((doc?.documentName === "Region") && (doc.parent === h.scene) && (doc !== h.region)) ? doc : null;
}

/**
 * The trap as a block: `{ uuid, kind, name, elements }` (core/trap-group.mjs). A trapped container (its behavior, region, tile) and a
 * door are marked `keep`: they are never deleted with their trap. TRP-131: the source region the module made brings its image; the
 * picture of a region the GM named as origin (a chest, a slab) is not the trap's. `own`: the region of a trap token's own squares.
 */
export function describeTrap(h) {
  const raw = [];
  const keep = (h.kind === "container") ? "container" : ((h.kind === "door") ? "door" : null);
  if ( h.kind === "door" ) raw.push(element("carrier", h.wall, { keep }), element("trigger", h.wall, { keep }));
  else if ( h.kind === "token" ) raw.push(element("carrier", h.token));
  else raw.push(element("carrier", h.doc, { parent: h.region?.uuid ?? null, keep }));
  if ( h.kind === "container" ) raw.push(element("trigger", h.region, { keep }), imageOf(h.region, keep));
  if ( h.kind === "token" && h.region ) raw.push(element(((h.triggerRegion === h.region) ? "trigger" : "effect"), h.region));
  if ( h.triggerRegion && (h.kind !== "container") ) raw.push(element("trigger", h.triggerRegion), imageOf(h.triggerRegion));
  const kept = keptTrigger(h);
  if ( kept ) raw.push(element("trigger", kept), imageOf(kept));
  if ( h.effectRegion ) raw.push(element("effect", h.effectRegion), imageOf(h.effectRegion));
  if ( h.source?.doc ) raw.push(element("origin", h.source.doc), createdSource(h.source.doc) ? imageOf(h.source.doc) : null);
  return { uuid: h.uuid, kind: h.kind, name: h.name || docName(h.doc), linked: trapLinked(h.trap), free: !!h.trap.effectOn,
    own: (h.kind === "token") ? (h.region?.uuid ?? null) : null,
    elements: trapElements(raw.filter(Boolean)) };
}

/* -------------------------------------------- */
/*  Index per scene                             */
/* -------------------------------------------- */

const cache = new Map();

/** The traps of a scene as blocks, and the index « element uuid → [{ trap, roles }] ». Kept until `clearTrapGroups(scene)`. */
export function sceneTrapGroups(scene) {
  if ( !scene ) return { traps: [], index: new Map() };
  let groups = cache.get(scene.id);
  if ( !groups ) {
    const traps = allTraps(scene).map(describeTrap);
    groups = { traps, index: elementIndex(traps) };
    cache.set(scene.id, groups);
  }
  return groups;
}

/** Forget the groups of a scene (all scenes without one). */
export function clearTrapGroups(scene=null) {
  if ( scene ) cache.delete(scene.id);
  else cache.clear();
}

/** The scene a region, behavior, tile, token or wall belongs to. */
export const sceneOf = doc => ((doc?.documentName === "RegionBehavior") ? doc.parent?.parent : doc?.parent) ?? null;

/** The traps (as blocks) this document is an element of. */
export function trapsOfElement(doc) {
  const { traps, index } = sceneTrapGroups(sceneOf(doc));
  const uuids = new Set((index.get(doc?.uuid) ?? []).map(x => x.trap));
  return traps.filter(t => uuids.has(t.uuid));
}

/**
 * What uses each document of a scene outside the traps (core `deletionPlan`, `others`): a mechanism that names it (an action's target,
 * its own tile), another zone on the same region (any behavior but an active trap or a relay), a region made from this tile.
 * @returns {Map<string, { uuid: string, name: string }[]>}
 */
export function outsideUsers(scene) {
  const out = new Map();
  const add = (uuid, user) => { if ( uuid ) { if ( !out.has(uuid) ) out.set(uuid, []); out.get(uuid).push(user); } };
  for ( const region of scene?.regions ?? [] ) {
    for ( const b of region.behaviors ) {
      const user = { uuid: b.uuid, name: docName(b) };
      if ( b.type === MECHANISM_ZONE ) {
        add(b.system.tile, user);
        for ( const action of b.system.actions ?? [] ) add(action.target, user);
      }
      const trap = (b.type === TRAP_ZONE) && !b.disabled;
      if ( !trap && (b.type !== TRAP_RELAY) ) add(region.uuid, user);
    }
    const tileId = linkedTileId(region);
    const tile = tileId ? scene.tiles.get(tileId) : null;
    if ( tile ) add(tile.uuid, { uuid: region.uuid, name: region.name });
  }
  return out;
}
