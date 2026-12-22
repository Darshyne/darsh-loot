/**
 * « Masked from players » (lot 1a, OBJ-30): the core's own `hidden` switch on a region that carries a Loot & Trade object (a
 * container, a pile, a DAS zone, a trap). Only the GM sees it; nothing in it can be found, used or taken, and its trap goes off
 * neither on entry, nor on a click, nor from a lever — guards in adapter/hidden.mjs (`concealedThings`), adapter/trapped.mjs
 * (`trapMasked`), runtime/take.mjs (`checkAccess`) and runtime/traps.mjs (`fireTrap`, disarm).
 *
 * Here: its tiles follow, whether the GM masks it from the right-click menu (runtime/container-menu.mjs) or from the region's
 * own « Hidden » box. What they were before is kept in `flags.darsh-loot.gmHidden` and given back when it is shown again. One
 * rule with « to discover » (core/hidden.mjs `tileOrigin`, `tileHidden`), so the two never undo each other. A region masked
 * before this version keeps its tiles as they are until the GM switches it again.
 */
import { MODULE_ID, loc, log, sentence } from "../shared.mjs";
import { route } from "./router.mjs";
import { tileOrigin, tileHidden } from "../core/hidden.mjs";
import { trapSourceTiles, objectImages, carriesObject } from "../adapter/trap-origin.mjs";
import { swapElements } from "../adapter/trap-backup.mjs";

export { carriesObject };

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/**
 * The tiles that draw this region's object: its linked image (a pile's, a placed container's) and the tiles anchored in it — never a
 * trap's origin tile, whose one owner is adapter/trap-origin.mjs (lot 3c review: two writers raced when a trap came back in play).
 */
export function objectTiles(region) {
  const sources = trapSourceTiles(region.parent);
  return objectImages(region).filter(t => !sources.has(t));
}

/** Active GM: the region was masked or shown again — its tiles follow. */
async function syncMaskedTiles(region) {
  const scene = region.parent;
  const memo = region.getFlag(MODULE_ID, "gmHidden");
  const toDiscover = region.getFlag(MODULE_ID, "concealed")?.tiles;
  if ( region.hidden && !memo ) {
    const tiles = objectTiles(region);
    await region.setFlag(MODULE_ID, "gmHidden", Object.fromEntries(tiles.map(t => [t.id, tileOrigin(t.id, t.hidden, { concealed: toDiscover })])));
    if ( tiles.length ) await scene.updateEmbeddedDocuments("Tile", tiles.map(t => ({ _id: t.id, hidden: true })));
  } else if ( !region.hidden && memo ) {
    const updates = Object.entries(memo).filter(([id]) => scene.tiles.has(id)).map(([id, was]) => ({ _id: id,
      hidden: tileHidden({ origin: was === true, concealed: !!toDiscover && (id in toDiscover) }) }));
    await region.unsetFlag(MODULE_ID, "gmHidden");
    if ( updates.length ) await scene.updateEmbeddedDocuments("Tile", updates);
  }
}

/**
 * One sync at a time per region (lot 1a review): Mask then Show clicked quickly would let the second sync run while the first
 * still writes its memo — it would see no memo, do nothing, and the first would then hide the tiles of a shown object. Queued,
 * each sync reads the region's current state when its turn comes, so the last one wins.
 */
const queues = new Map();

function onUpdateRegion(region, changes) {
  if ( !isActiveGM() || !("hidden" in changes) || !region.parent || !carriesObject(region) ) return;
  // Hidden by a way back to a trap token (lot 5d), while no trap works: it is put back as it was, and the trap going is its only object.
  if ( region.hidden && swapElements(region.parent).has(region.id) ) return;
  const id = region.uuid;
  const next = (queues.get(id) ?? Promise.resolve())
    .then(() => syncMaskedTiles(region))
    .catch(err => log.warn(`masked region ${region.name}:`, err.message));
  queues.set(id, next);
  next.then(() => { if ( queues.get(id) === next ) queues.delete(id); });
}

/**
 * The GM masks this region's object from the players, or shows it again (the right-click menu). Nothing changes for the players
 * to see or hear: the object simply is not there for them. The tiles follow on the active GM (`onUpdateRegion`).
 */
export async function setMasked(region, masked, name) {
  if ( !game.user.isGM || !region ) return;
  await region.update({ hidden: masked });
  log.info(`${name}: ${masked ? "masked from" : "shown to"} the players by the GM`);
  ui.notifications.info(sentence(loc(masked ? "ContainerMenu.HiddenDone" : "ContainerMenu.ShownDone", { name })));
}

export function registerMasked() {
  route("updateRegion", "masked from players: tiles", onUpdateRegion);
}
