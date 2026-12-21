/**
 * Lot 3a-4 (study §D): masking a trap from players masks its whole group — trigger, effect area, origin — whether the GM switches
 * one masking region's core « Hidden » box (adapter/trapped.mjs `maskingRegions`), or uses « Disable (out of play) » from the GM's
 * right-click menu on a zone, a door or a token trap (a container has its own entry, runtime/container-menu.mjs). Showing it again
 * puts every element back.
 *
 * Regions: the core's `hidden` (their tiles follow, runtime/masked.mjs). Origin tiles: hidden, what they were kept in
 * `flags.darsh-loot.trapMaskWas`. A door or a token: `trap.masked` in its flags (a wall has no `hidden`, a token's serves « spotted »).
 * Our writes carry `dloTrapMask`, so a group is switched once and a slab shared with another trap does not spread further: the other
 * trap is masked through its trigger all the same (`trapMasked`).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { trapHandle, trapMasked, maskingRegions } from "../adapter/trapped.mjs";
import { describeTrap, trapsOfElement } from "../adapter/trap-group.mjs";
import { deleteTrapEntry } from "./trap-delete.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;
const OPTIONS = () => ({ dloTrapMask: true });
const WAS = "trapMaskWas";

/** Mask (or show) every element of this trap. */
export async function maskTrapGroup(h, masked) {
  if ( !game.user.isGM || !h ) return;
  const elements = describeTrap(h).elements.map(e => ({ ...e, doc: fromUuidSync(e.uuid, { strict: false }) })).filter(e => e.doc);
  for ( const e of elements ) {
    const doc = e.doc;
    if ( (doc.documentName === "Region") && (doc.hidden !== masked) ) await doc.update({ hidden: masked }, OPTIONS());
    else if ( (doc.documentName === "Tile") && e.roles.includes("origin") ) await maskTile(doc, masked);
    else if ( ["Wall", "Token"].includes(doc.documentName) && e.roles.includes("carrier") ) {
      await doc.update({ [`flags.${MODULE_ID}.trap.masked`]: masked }, OPTIONS());
    }
  }
  log.info(`trap ${h.name || h.uuid}: ${masked ? "masked from" : "shown to"} the players, whole group (${elements.length} element(s))`);
}

/** An origin tile: hidden while masked, then what it was. */
async function maskTile(tile, masked) {
  const was = tile.getFlag(MODULE_ID, WAS);
  if ( masked && (was === undefined) ) await tile.update({ hidden: true, [`flags.${MODULE_ID}.${WAS}`]: tile.hidden }, OPTIONS());
  else if ( !masked && (was !== undefined) ) await tile.update({ hidden: was, [`flags.${MODULE_ID}.-=${WAS}`]: null }, OPTIONS());
}

/** Active GM: a masking region was hidden or shown by hand — its traps follow, whole. */
function onUpdateRegion(region, changes, options) {
  if ( !isActiveGM() || !("hidden" in changes) || options?.dloTrapMask || !region.parent ) return;
  for ( const t of trapsOfElement(region) ) {
    const h = trapHandle(fromUuidSync(t.uuid, { strict: false }));
    if ( !h || !maskingRegions(h).includes(region) ) continue;
    maskTrapGroup(h, region.hidden).catch(err => log.warn(`trap mask ${h.name || h.uuid}:`, err.message));
  }
}

/** The GM's right-click entry on a zone, door or token trap (runtime/traps.mjs `gmTrapEntries`); a container has its own. */
export function maskTrapEntries(h) {
  if ( h.kind === "container" ) return [];
  const masked = trapMasked(h);
  const name = h.name || loc("TrapZone.ThisTrap");
  return [{ icon: masked ? "fa-solid fa-eye" : "fa-solid fa-eye-slash", label: loc(masked ? "ContainerMenu.Show" : "ContainerMenu.Hide"),
    run: async () => {
      try {
        await maskTrapGroup(h, !masked);
        ui.notifications.info(loc(masked ? "ContainerMenu.ShownDone" : "ContainerMenu.HiddenDone", { name }));
      } catch(err) {
        log.warn("trap mask:", err.message);
        ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
      }
    } }];
}

/** The whole-group entries of the GM's trap menu: mask / show (lot 3a-4), delete the whole trap (lot 3a-3). */
export const trapGroupEntries = h => [...maskTrapEntries(h), deleteTrapEntry(h)];

export function registerTrapMask() {
  route("updateRegion", "trap: mask the whole group", onUpdateRegion);
}
