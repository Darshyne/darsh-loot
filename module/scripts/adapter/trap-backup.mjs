/**
 * Lot 5d (TRP-52, TRP-103, TRP-107): the copy kept of a trap token replaced by a zone trap, in its scene's flags
 * (`flags.darsh-loot.trapBackups`), one entry per converted trap, under the id of its « DAS · Trap » behavior. It is written before
 * anything else and stays until the GM goes back to the token or forgets it, whatever becomes of the zone trap meanwhile.
 *
 * The documents are stored as JSON **text**: an object in a flag is merged and its dotted or `-=` keys are read as orders on an update,
 * so a token's own actor changes could come back altered.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { TRAP_ZONE } from "./trap-behavior.mjs";

const KEY = "trapBackups";
const VERSION = 1;

/**
 * Write the copy, read from the documents as they are now.
 * @param {TokenDocument} token
 * @param {string} trapId   the id chosen for the zone trap's behavior
 * @param {object} o
 * @param {RegionDocument|null} [o.region]   the region laid under the token (its trigger and area by default)
 * @param {object} [o.made]     what the conversion makes, removed when going back: `{ region, tile, area }` (ids: the region carrying
 *   the behavior, the image, a region made for the area; null when none)
 * @param {Document[]} [o.named]  the trap's own named elements (regions, tiles): their place and « Hidden » box, and enough to make
 *   them again when they were deleted with the converted trap
 * @param {string|null} [o.pending]  the user whose conversion is under way (`markTrapBackup`)
 * @returns {Promise<object|null>}  the copy as read back, null when it was not written
 *
 * The token's own actor changes (`delta`) are part of it (TRP-52): they stay in the scene that held them already. This copy goes
 * nowhere else: not in a chat message, a file or an export.
 */
export async function writeTrapBackup(token, trapId, { region=null, made={}, named=[], pending=null }={}) {
  const scene = token.parent;
  const entry = { version: VERSION, name: token.name ?? "", x: token._source.x, y: token._source.y, level: token._source.level ?? null,
    token: JSON.stringify(token.toObject()), region: region ? JSON.stringify(region.toObject()) : null,
    made: { region: made.region ?? null, tile: made.tile ?? null, area: made.area ?? null },
    named: named.map(doc => ({ type: doc.documentName, data: JSON.stringify(doc.toObject()) })), pending };
  await scene.update({ [`flags.${MODULE_ID}.${KEY}.${trapId}`]: entry });
  return readTrapBackup(scene, trapId);
}

/**
 * The copy as stored, readable or not: `{ id, name, x, y, level, pending }` (unchecked), null when there is none. For what needs no
 * document out of it: marking it, forgetting it, saying it is there.
 */
export function trapCopy(scene, trapId) {
  const entry = scene?.getFlag(MODULE_ID, KEY)?.[trapId];
  if ( !entry ) return null;
  return { id: trapId, name: String(entry.name ?? ""), x: entry.x, y: entry.y, level: entry.level ?? null, pending: entry.pending ?? null };
}

/**
 * The copy of this converted trap, its documents read back; null when there is none, or when it cannot be read (logged, left there).
 * @returns {{ id: string, name: string, x: number, y: number, level: string|null, token: object, region: object|null,
 *   made: { region: string|null, tile: string|null, area: string|null }, named: { type: string, data: object }[],
 *   pending: string|null }|null}
 */
export function readTrapBackup(scene, trapId) {
  const entry = scene?.getFlag(MODULE_ID, KEY)?.[trapId];
  if ( !entry ) return null;
  try {
    if ( entry.version !== VERSION ) throw new Error(`unknown version ${entry.version}`);
    const token = JSON.parse(entry.token);
    if ( !token?._id ) throw new Error("no token in it");
    return { id: trapId, name: entry.name ?? "", x: entry.x, y: entry.y, level: entry.level ?? null, token,
      region: entry.region ? JSON.parse(entry.region) : null, made: { region: null, tile: null, area: null, ...entry.made },
      named: (entry.named ?? []).map(n => ({ type: n.type, data: JSON.parse(n.data) })),
      pending: entry.pending ?? null };
  } catch(err) {
    log.warn(`trap token copy ${trapId} of scene ${scene.name}:`, err.message);
    return null;
  }
}

/**
 * A conversion, or a way back, is under way (`user`: whose), or over (null). A copy found marked when a world loads was cut short by a
 * reload: runtime/trap-convert-back.mjs then puts the trap token back.
 */
export async function markTrapBackup(scene, trapId, user) {
  await scene.update({ [`flags.${MODULE_ID}.${KEY}.${trapId}.pending`]: user });
}

/** The zone trap made from a token, or null when it was deleted since (its region may have been too). */
export function convertedTrap(scene, trapId) {
  for ( const region of scene?.regions ?? [] ) {
    const behavior = region.behaviors.find(b => (b.id === trapId) && (b.type === TRAP_ZONE));
    if ( behavior ) return behavior;
  }
  return null;
}

/** The ids of everything the copy knows: the elements the trap had, and those the conversion made. */
const knownIds = backup => [backup.made.region, backup.made.tile, backup.made.area, backup.region?._id, ...backup.named.map(n => n.data._id)].filter(Boolean);

/** The ids of the regions and images the GM gave the zone trap since the replacement (another trigger, another origin). */
export function givenSince(backup, trap) {
  const known = knownIds(backup), { triggerRegion, source } = trap?.system ?? {};
  return [triggerRegion, source?.uuid].map(uuid => uuid?.split(".").at(-1)).filter(id => id && !known.includes(id));
}

/**
 * The ids of the regions and tiles of the traps now taking another's place on this scene, at the moment when neither is live (and the
 * image of a zone trap not finished yet). Read from
 * the scene, so the same at every client: whichever GM converts, the active GM's client must leave these as they are then
 * (runtime/concealed-regions.mjs). A swap cut short holds its own elements only, not the scene's other traps.
 */
export function swapElements(scene) {
  const ids = new Set();
  const all = scene?.getFlag(MODULE_ID, KEY) ?? {};
  for ( const id of Object.keys(all) ) {
    const backup = all[id]?.pending ? readTrapBackup(scene, id) : null;
    if ( !backup ) continue;
    // Until the zone trap is on, no trap names its image: what the image is to show later stays written on it.
    if ( backup.made.tile ) ids.add(backup.made.tile);
    const trap = convertedTrap(scene, id);
    if ( trap?.disabled === false ) continue;
    // Given to the zone trap since: hidden by it, and held until it is gone, the token back or not (`keepConcealed`).
    for ( const e of givenSince(backup, trap) ) ids.add(e);
    if ( !scene.tokens.has(backup.token._id) ) for ( const e of knownIds(backup) ) ids.add(e);
  }
  return ids;
}

/** Every readable copy of a scene, each with its zone trap (`trap`: null once deleted, the copy can still be put back or forgotten). */
export function trapBackups(scene) {
  return Object.keys(scene?.getFlag(MODULE_ID, KEY) ?? {}).map(id => readTrapBackup(scene, id)).filter(Boolean)
    .map(backup => ({ ...backup, trap: convertedTrap(scene, backup.id) }));
}

/** Every copy of a scene as stored, those that cannot be read included (`readable`), each with its zone trap or null. */
export function trapCopies(scene) {
  return Object.keys(scene?.getFlag(MODULE_ID, KEY) ?? {}).map(id => {
    const backup = readTrapBackup(scene, id);
    return { ...trapCopy(scene, id), readable: !!backup, token: backup?.token ?? null, trap: convertedTrap(scene, id) };
  });
}

/** The zone trap that replaced the trap token of this uuid, or null: for what still names the token (an initiative turn to come). */
export function trapReplacing(uuid) {
  const [, sceneId, tokenId] = /^Scene\.([^.]+)\.Token\.([^.]+)$/.exec(uuid ?? "") ?? [];
  return tokenId ? (trapBackups(game.scenes.get(sceneId)).find(b => b.token._id === tokenId)?.trap ?? null) : null;
}

/** Forget the copy: the trap token can no longer be put back. */
export async function removeTrapBackup(scene, trapId) {
  if ( !scene?.getFlag(MODULE_ID, KEY)?.[trapId] ) return false;
  await scene.update({ [`flags.${MODULE_ID}.${KEY}.-=${trapId}`]: null });
  return true;
}
