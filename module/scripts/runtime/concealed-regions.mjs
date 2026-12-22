/**
 * Moved out of runtime/hidden.mjs in lot 5d: a concealed region hides its tiles and turns its core behaviors off until it is found, and
 * a trap's parts (its regions, its origin tile) follow its detection. Everything here writes: on the active GM's client only.
 *
 * Lot 5d: while a trap token and its zone trap change places, neither is live for a moment. Their elements are left as they are then
 * (`swapElements`), or players would see what they have not found; the rest of the scene goes on as usual.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { tileOrigin, tileHidden } from "../core/hidden.mjs";
import { regionConcealed } from "../adapter/hidden.mjs";
import { regionHiddenByTraps, hiddenByTraps } from "../adapter/trapped.mjs";
import { swapElements } from "../adapter/trap-backup.mjs";
import { regionOwnTiles, restoredTiles, originTileUpdates } from "../adapter/trap-origin.mjs";

/** One of the module's own zones, whose « Hidden » option is not a core behavior's. */
export const isDasZone = behavior => behavior?.type?.startsWith(`${MODULE_ID}.`);

/** The regions this client is syncing now, by uuid. */
export const syncing = new Set();

/** GM: the region follows its DAS zones — concealed, its tiles hidden and core behaviors off (what they were kept); else given back. */
export async function syncRegion(region) {
  if ( !region?.parent || syncing.has(region.uuid) || swapElements(region.parent).has(region.id) ) return;
  syncing.add(region.uuid);
  try {
    const memo = region.getFlag(MODULE_ID, "concealed");
    const hide = regionConcealed(region) || regionHiddenByTraps(region);
    if ( hide && !memo ) {
      const tiles = regionOwnTiles(region);   // lot 3c review: never a trap's origin tile (syncTrapParts owns it)
      const cores = region.behaviors.filter(b => !isDasZone(b));
      await region.setFlag(MODULE_ID, "concealed", {
        tiles: Object.fromEntries(tiles.map(t => [t.id, tileOrigin(t.id, t.hidden, { masked: region.getFlag(MODULE_ID, "gmHidden") })])),
        behaviors: Object.fromEntries(cores.map(b => [b.id, b.disabled]))
      });
      if ( tiles.length ) await region.parent.updateEmbeddedDocuments("Tile", tiles.map(t => ({ _id: t.id, hidden: true })));
      if ( cores.length ) await region.updateEmbeddedDocuments("RegionBehavior", cores.map(b => ({ _id: b.id, disabled: true })));
    } else if ( !hide && memo ) {
      const tiles = Object.entries(memo.tiles ?? {}).filter(([id]) => region.parent.tiles.has(id));
      const cores = Object.entries(memo.behaviors ?? {}).filter(([id]) => region.behaviors.has(id));
      if ( tiles.length ) await region.parent.updateEmbeddedDocuments("Tile", restoredTiles(region.parent, tiles.map(([id, hidden]) => [id, tileHidden({ origin: hidden, masked: region.hidden })])));
      if ( cores.length ) await region.updateEmbeddedDocuments("RegionBehavior", cores.map(([id, disabled]) => ({ _id: id, disabled })));
      await region.unsetFlag(MODULE_ID, "concealed");
    }
  } catch(err) { log.warn("hidden region:", err.message); }
  finally { syncing.delete(region.uuid); }
}

/**
 * GM: the scene's traps changed (0.17.0) — the trigger and source regions they still hide (or no longer) follow, and so do the origin
 * tiles (adapter/trap-origin.mjs). One sync at a time per scene (lot 3c review): each reads the scene as the previous one left it.
 */
const partsQueue = new Map();
export function syncTrapParts(scene) {
  if ( !scene ) return Promise.resolve();
  const next = (partsQueue.get(scene.id) ?? Promise.resolve()).then(() => syncTrapPartsNow(scene)).catch(err => log.warn("trap parts:", err.message));
  partsQueue.set(scene.id, next);
  next.then(() => { if ( partsQueue.get(scene.id) === next ) partsQueue.delete(scene.id); });
  return next;
}

async function syncTrapPartsNow(scene) {
  const hidden = hiddenByTraps(scene);   // the traps read once for the whole scene, not once per region
  for ( const region of scene.regions ) {
    if ( region.getFlag(MODULE_ID, "concealed") || hidden.has(region) ) await syncRegion(region);
  }
  const swapped = swapElements(scene);   // read now: a swap may have begun during the writes above
  const updates = originTileUpdates(scene).filter(u => !swapped.has(u._id));
  if ( updates.length ) await scene.updateEmbeddedDocuments("Tile", updates);
}
