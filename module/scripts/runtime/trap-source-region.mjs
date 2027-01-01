/**
 * TRP-130 (owner, 2026-12-26): a trap placed before its origin was a region — a tile the module made (`flags.darsh-loot.trapOrigin`) — is
 * converted at the next « Save » of its window, inside that window's operation: a source region is made on the tile's space, the tile
 * becomes its image, the trap names the region, and the trigger lets go of the tile. Never at world load; never for a tile the GM
 * placed. Not for a zone trap made from a trap token whose copy is kept either (adapter/trap-backup.mjs): going back to the token
 * removes what that replacement noted, and would leave this region behind.
 *
 * Undo: each write says how to put it back, so a « Save » that fails part way leaves the trap as it was. They stay out of the core's
 * Ctrl+Z (`isUndo`), like the effect area's (runtime/trap-area.mjs): undone one by one there, they would leave half a trap.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { PREFIX } from "../core/trap-draft.mjs";
import { tileBounds } from "../core/shape-follow.mjs";
import { trapHandle, trapMasked, createdSource } from "../adapter/trapped.mjs";
import { describeTrap } from "../adapter/trap-group.mjs";
import { createdOrigin } from "../adapter/trap-origin.mjs";
import { trapCopy } from "../adapter/trap-backup.mjs";
import { NO_FOLLOW, linkedRegions } from "./follow.mjs";
import { sourceRegionData, spaceAt } from "./trap-create.mjs";

const regionOf = uuid => { const doc = uuid ? fromUuidSync(uuid, { strict: false }) : null; return (doc?.documentName === "Region") ? doc : null; };

/** The tile « Save » turns into a source region's image, or null when this trap has nothing to convert. */
export function sourceToConvert(carrier, draft) {
  if ( !carrier?.scene || !draft?.source?.uuid ) return null;
  const tile = fromUuidSync(draft.source.uuid, { strict: false });
  if ( (tile?.documentName !== "Tile") || (tile.parent !== carrier.scene) || !createdOrigin(tile) ) return null;
  return trapCopy(carrier.scene, carrier.doc.id) ? null : tile;
}

/** The trap's regions whose image this tile was (its trigger, linked at a world load): a chest keeps its own. */
function linkedParts(carrier, draft, tile) {
  const h = trapHandle(carrier.doc);
  const own = (h ? describeTrap(h).elements : []).filter(e => (e.documentName === "Region") && !e.keep).map(e => e.uuid);
  const regions = new Set([...own, draft.triggerRegion, draft.effectRegion].map(regionOf).filter(Boolean));
  return [...regions].filter(r => (r.getFlag(MODULE_ID, "tile") === tile.id) && !createdSource(r));
}

/**
 * Converts the origin during a « Save ».
 * @param {object} carrier
 * @param {object} draft   the window's draft, as it is saved
 * @param {object} op      adapter/ledger.mjs operation
 * @returns {Promise<{ changes: object, wrote: boolean }>}  the carrier's extra write (its origin), and whether anything was written
 */
export async function convertSource(carrier, draft, op) {
  const tile = sourceToConvert(carrier, draft);
  if ( !tile ) return { changes: {}, wrote: false };
  const scene = carrier.scene;
  // The image of a source region already (picked by hand, or shared with a trap converted before): that region is named, not a second one.
  let region = linkedRegions(tile).find(createdSource) ?? null;
  if ( !region ) {
    const box = tileBounds(tile._source);
    const elevation = tile._source.elevation ?? 0;
    const h = trapHandle(carrier.doc);
    const data = sourceRegionData({ id: foundry.utils.randomID(), name: draft.label || carrier.doc.name || loc("TrapEditor.TitleBare"),
      levels: [...(tile._source.levels ?? [])], shape: spaceAt(scene, { x: box.x + (box.width / 2), y: box.y + (box.height / 2) }),
      tile: tile.id, hidden: !!h && trapMasked(h), elevation: { bottom: elevation, top: null } });
    [region] = await scene.createEmbeddedDocuments("Region", [data], { keepId: true, isUndo: true });
    // `dloTrapDelete`: the region alone goes, not its image with it (runtime/tile-zone.mjs).
    op.did(loc("TrapCreate.DidSource"), () => region.delete({ dloTrapDelete: true, ...NO_FOLLOW }));
  }
  const parts = linkedParts(carrier, draft, tile);
  if ( parts.length ) {
    await scene.updateEmbeddedDocuments("Region", parts.map(r => ({ _id: r.id, [`flags.${MODULE_ID}.-=tile`]: null })), { ...NO_FOLLOW });
    op.did(loc("TrapCreate.DidUnlink"), () => scene.updateEmbeddedDocuments("Region",
      parts.map(r => ({ _id: r.id, [`flags.${MODULE_ID}.tile`]: tile.id })), { ...NO_FOLLOW }));
  }
  log.info(`trap origin: ${tile.uuid} is now the image of ${region.uuid}`);
  return { changes: { [`${PREFIX[carrier.kind]}source.uuid`]: region.uuid }, wrote: true };
}
