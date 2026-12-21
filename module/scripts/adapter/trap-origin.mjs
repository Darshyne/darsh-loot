/**
 * Lot 3c (review): a trap's origin tile has one owner, the trap's own detection (runtime/hidden.mjs `syncTrapParts`, which writes what
 * `originTileUpdates` returns). It stays hidden from players until its origin is spotted:
 * - a region concealed by a trap never hides or restores it (`regionOwnTiles`, `restoredTiles`), and a region made by `createTrap`
 *   hides no tile at all: a decoration anchored on its square is not a tell;
 * - a trap out of play (lot 3a-4) hides it, with the same memo, and coming back in play gives it the state its trap has then (found or
 *   disarmed meanwhile); runtime/masked.mjs and runtime/trap-mask.mjs leave it alone, so no other write can come after this one;
 * - a tile made by `createTrap` (`flags.darsh-loot.trapOrigin`) stays hidden while its origin is unspotted, even once the trap is
 *   disarmed, and stays hidden when it is no longer any trap's origin (the GM removed or swapped it in the trap window): the GM sees it,
 *   may delete it or pick it again. Its memo always reads « shown once found ».
 * A tile the GM placed and named as origin keeps the 0.17 behavior (shown once its trap is disarmed).
 */
import { MODULE_ID } from "../shared.mjs";
import { concealed } from "../core/hidden.mjs";
import { allTraps, trapMasked } from "./trapped.mjs";
import { tilesIn } from "./hidden.mjs";

/** The memo of what an origin tile was before its trap hid it. */
const MEMO = "concealedTile";

/** A tile `createTrap` made as a trap's origin; a region it made as trigger or effect area. */
export const createdOrigin = tile => tile?.getFlag?.(MODULE_ID, "trapOrigin") === true;
export const createdTrapRegion = region => region?.getFlag?.(MODULE_ID, "createdTrap") === true;

/** The tiles that are the origin of a trap of this scene. */
export const trapSourceTiles = scene => new Set(allTraps(scene).map(h => h.source.doc).filter(d => d?.documentName === "Tile"));

/**
 * The tiles a concealed region hides with it (runtime/hidden.mjs `syncRegion`): those in it, except a trap's origin tile — and none for
 * a region `createTrap` made.
 */
export function regionOwnTiles(region) {
  if ( createdTrapRegion(region) ) return [];
  const tiles = tilesIn(region);
  if ( !tiles.length ) return tiles;   // the traps are read only when there is a tile to sort (tests/trap-regions.test.mjs counts reads)
  const sources = trapSourceTiles(region.parent);
  return tiles.filter(t => !sources.has(t));
}

/**
 * The tile writes that put back a region's memo `[[id, hidden]]` once it is no longer concealed. A trap's origin tile kept in an older
 * memo, while that origin is still to discover (its own memo is set): only that memo takes the value.
 */
export function restoredTiles(scene, entries) {
  const sources = trapSourceTiles(scene);
  return entries.map(([id, hidden]) => {
    const tile = scene.tiles.get(id);
    if ( sources.has(tile) && (tile.getFlag(MODULE_ID, MEMO) !== undefined) ) return { _id: id, [`flags.${MODULE_ID}.${MEMO}`]: hidden };
    return { _id: id, hidden };
  });
}

/** The origin tiles of the scene's traps: those to hide (origin unspotted, or the trap out of play), and every origin tile. */
function originStates(scene) {
  const hide = new Set(), sources = new Set();
  for ( const h of allTraps(scene) ) {
    const tile = h.source.doc;
    if ( tile?.documentName !== "Tile" ) continue;
    sources.add(tile);
    if ( trapMasked(h) ) hide.add(tile);
    else if ( concealed(h.source.hidden) && (!h.trap.disarmed || createdOrigin(tile)) ) hide.add(tile);
  }
  return { hide, sources };
}

/** The writes that put every origin tile of the scene in step with its trap (see the header). */
export function originTileUpdates(scene) {
  const { hide, sources } = originStates(scene);
  const updates = [];
  for ( const tile of scene.tiles ) {
    const memo = tile.getFlag(MODULE_ID, MEMO);
    if ( hide.has(tile) && (memo === undefined) ) {   // hidden now; the memo says what it shows once found and in play
      updates.push({ _id: tile.id, hidden: true, [`flags.${MODULE_ID}.${MEMO}`]: createdOrigin(tile) ? false : tile.hidden });
    } else if ( !hide.has(tile) && (memo !== undefined) ) {
      const stays = createdOrigin(tile) && !sources.has(tile);   // no longer an origin: never shown by the trap
      updates.push({ _id: tile.id, hidden: stays || (memo === true), [`flags.${MODULE_ID}.-=${MEMO}`]: null });
    }
  }
  return updates;
}
