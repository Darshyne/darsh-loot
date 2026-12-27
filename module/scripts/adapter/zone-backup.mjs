/**
 * TRP-154: the copy kept of a zone trap converted into a trap token, in its scene's flags (`flags.darsh-loot.zoneBackups`), under the id
 * of the token. Written before anything else; it stays until the GM goes back to the zone or forgets it. The documents are JSON text, as
 * in adapter/trap-backup.mjs and for the same reason.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { TRAP_ZONE, TRAP_RELAY } from "./trap-behavior.mjs";

const KEY = "zoneBackups";
const VERSION = 1;
const path = id => `flags.${MODULE_ID}.${KEY}.${id}`;

/** A region as it is, without the trap itself (kept apart) nor the module's relays (made again by the active GM). */
function regionData(region, trapId) {
  const data = region.toObject();
  data.behaviors = data.behaviors.filter(b => (b._id !== trapId) && (b.type !== TRAP_RELAY));
  return data;
}

/**
 * @param {Scene} scene
 * @param {string} tokenId   the id chosen for the token
 * @param {{ h: object, name: string, gone: { source: RegionDocument|null, tile: TileDocument|null }, masked: boolean }} what
 *   `gone`: what becomes the token and leaves the scene
 */
export async function writeZoneBackup(scene, tokenId, { h, name, gone, masked }) {
  const regions = [...new Set([h.region, h.triggerRegion].filter(Boolean))].map(r => regionData(r, h.doc.id));
  await scene.update({ [path(tokenId)]: { version: VERSION, name, region: h.region.id, masked, pending: { user: game.user.id, to: "token" },
    data: JSON.stringify({ trap: h.doc.toObject(), regions, source: gone.source ? regionData(gone.source) : null, tile: gone.tile?.toObject() ?? null }) } });
  return readZoneBackup(scene, tokenId);
}

/** The copy as stored, readable or not: `{ id, name, pending }`, or null. */
export function zoneCopy(scene, tokenId) {
  const entry = scene?.getFlag(MODULE_ID, KEY)?.[tokenId];
  return entry ? { id: tokenId, name: String(entry.name ?? ""), pending: entry.pending ?? null } : null;
}

export const zoneCopies = scene => Object.keys(scene?.getFlag(MODULE_ID, KEY) ?? {}).map(id => zoneCopy(scene, id));

/**
 * The copy with its documents, or null (none, or one that cannot be read: logged).
 * @returns {{ id: string, name: string, region: string, masked: boolean, pending: { user: string, to: "token"|"zone" }|null, trap: object,
 *   regions: object[], source: object|null, tile: object|null }|null}
 */
export function readZoneBackup(scene, tokenId) {
  const entry = scene?.getFlag(MODULE_ID, KEY)?.[tokenId];
  if ( !entry ) return null;
  try {
    if ( entry.version !== VERSION ) throw new Error(`unknown version ${entry.version}`);
    const data = JSON.parse(entry.data);
    if ( data.trap?.type !== TRAP_ZONE ) throw new Error("no zone trap in it");
    return { id: tokenId, name: entry.name ?? "", region: entry.region, masked: entry.masked === true, pending: entry.pending ?? null, ...data };
  } catch(err) {
    log.warn(`zone trap copy ${tokenId} of scene ${scene.name}:`, err.message);
    return null;
  }
}

/** A change is under way (towards the token, or back to the zone), or over (null). */
export const markZoneBackup = (scene, tokenId, to) => scene.update({ [`${path(tokenId)}.pending`]: to ? { user: game.user.id, to } : null });

export const removeZoneBackup = (scene, tokenId) => scene.update({ [path(tokenId)]: new foundry.data.operators.ForcedDeletion() });
