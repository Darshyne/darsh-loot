/**
 * Lot 1a (OBJ-07, OBJ-08): a ground pile offers neither lock nor trap. A pile already locked or trapped in an existing world keeps
 * its settings and keeps working; its settings window shows them read-only with « Make it a container » (apps/trap-config.mjs), and a
 * converted pile offers « Back to a pile » while it remembers what it was (`flags.darsh-loot.wasPile`). Rules: core/pile-convert.mjs.
 *
 * Once converted, it is a placed container: it no longer disappears when emptied (`clearIfEmpty`), the pile realignment leaves it
 * where it is, and an item dropped on its square makes a new pile there instead of joining it (OBJ-02 is for piles).
 * On loading, the active GM is told once which piles are still locked or trapped.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { isPileRegion, pileTile } from "../adapter/drop.mjs";
import { CONTAINER_TYPE } from "../adapter/container-behavior.mjs";
import { pileToContainer, containerToPile, pileNeedsContainer } from "../core/pile-convert.mjs";
import { setPileActions } from "../apps/trap-config.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/** Apply a conversion plan: the region, then its tile. */
async function apply(region, plan) {
  if ( !plan ) return false;
  await region.update(plan.region);
  if ( plan.tile ) await region.parent.updateEmbeddedDocuments("Tile", [plan.tile]);
  return true;
}

/** GM: « Make it a container » — the pile becomes a placed container, with its lock, trap and contents. */
export async function makeContainer(behavior) {
  const region = behavior?.parent;
  if ( !game.user.isGM || !isPileRegion(region) ) return false;
  const done = await apply(region, pileToContainer(region.getFlag(MODULE_ID, "pile"), { region: region.id, tile: pileTile(region)?.id ?? null }, MODULE_ID));
  if ( done ) {
    log.info(`pile ${region.name}: made a container by the GM`);
    ui.notifications.info(loc("PileConvert.Done", { name: region.name }));
  }
  return done;
}

/** GM: « Back to a pile » — a converted pile becomes the pile it was. */
export async function backToPile(behavior) {
  const region = behavior?.parent;
  const wasPile = region?.getFlag(MODULE_ID, "wasPile");
  if ( !game.user.isGM || !wasPile ) return false;
  const tile = region.parent.tiles.get(wasPile.tile);
  const done = await apply(region, containerToPile(wasPile, { region: region.id, tile: tile?.id ?? null }, MODULE_ID));
  if ( done ) {
    log.info(`container ${region.name}: back to a pile by the GM`);
    ui.notifications.info(loc("PileConvert.BackDone", { name: region.name }));
  }
  return done;
}

/** The piles of the world still locked or trapped: `{ scene, name }`. */
function lockedPiles() {
  const out = [];
  for ( const scene of game.scenes ) {
    for ( const region of scene.regions ) {
      if ( !isPileRegion(region) ) continue;
      const b = region.behaviors.find(x => x.type === CONTAINER_TYPE);
      if ( b && pileNeedsContainer({ locked: !!b.system.locked, trapped: !!b.system.trap?.enabled }) ) out.push({ scene: scene.name, name: region.name });
    }
  }
  return out;
}

/** Active GM, on loading: one notice listing the piles still locked or trapped (each keeps working; converting is offered). */
function noticeLockedPiles() {
  if ( !isActiveGM() ) return;
  const piles = lockedPiles();
  if ( !piles.length ) return;
  const list = piles.slice(0, 5).map(p => `${p.name} (${p.scene})`).join(", ") + ((piles.length > 5) ? ", …" : "");
  log.info(`${piles.length} pile(s) still locked or trapped: ${list}`);
  ui.notifications.info(loc("PileConvert.Notice", { count: piles.length, list }));
}

export function registerPileConvert() {
  setPileActions({ makeContainer, backToPile });
  noticeLockedPiles();
}
