/**
 * Lot 3a-4 (study §D): masking a trap from players masks its whole group — trigger, effect area, origin — whether the GM switches
 * one masking region's core « Hidden » box (adapter/trapped.mjs `maskingRegions`), or uses « Disable (out of play) » from the GM's
 * right-click menu on a zone, a door or a token trap (a container has its own entry, runtime/container-menu.mjs). Showing it again
 * puts every element back.
 *
 * Regions: the core's `hidden`; their tiles (anchored in them, or linked) follow through runtime/masked.mjs, which owns them — one
 * owner per tile. A trap's origin tile: adapter/trap-origin.mjs alone hides it while out of play and gives it back (lot 3c review),
 * through `syncTrapParts` on the active GM; `trapMaskWas` on a tile is only read back, from a trap masked before. A token:
 * `trap.masked` in its flags, and hidden from players while out of play (its `hidden` otherwise says « spotted »: the former value is
 * kept in `trapMaskWas`, runtime/trap-tokens.mjs leaves it alone meanwhile). A door: only `trap.masked`; the door itself stays
 * visible, it is part of the map — only its trap is out of play.
 * Our writes carry `dloTrapMask`, so a group is switched once and a slab shared with another trap does not spread further: the other
 * trap is out of play through its trigger all the same (`trapMasked`), and the GM is told which.
 */
import { MODULE_ID, loc, log, sentence } from "../shared.mjs";
import { route } from "./router.mjs";
import { trapHandle, trapMasked, maskingRegions } from "../adapter/trapped.mjs";
import { describeTrap, trapsOfElement } from "../adapter/trap-group.mjs";
import { objectTiles, carriesObject } from "./masked.mjs";
import { deleteTrapEntry } from "./trap-delete.mjs";
import { lockTrapEntries } from "./trap-menu.mjs";
import { syncTrapParts } from "./concealed-regions.mjs";
import { toTokenEntries } from "./trap-to-token.mjs";
import { copyEntries } from "./trap-copies.mjs";
import { trapSourceTiles, objectImages } from "../adapter/trap-origin.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;
const OPTIONS = () => ({ dloTrapMask: true });
const WAS = "trapMaskWas";

/**
 * Mask (or show) every element of this trap. Returns the names of the other traps now out of play too, through an element they share
 * with this one (a slab), for the GM's message.
 */
export async function maskTrapGroup(h, masked) {
  if ( !game.user.isGM || !h ) return [];
  const elements = describeTrap(h).elements.map(e => ({ ...e, doc: fromUuidSync(e.uuid, { strict: false }) })).filter(e => e.doc);
  const regions = elements.filter(e => e.doc.documentName === "Region").map(e => e.doc);
  const owned = new Set(regions.filter(carriesObject).flatMap(r => objectTiles(r)));
  for ( const e of elements ) {
    const doc = e.doc;
    if ( (doc.documentName === "Region") && (doc.hidden !== masked) ) await doc.update({ hidden: masked }, OPTIONS());
    // An origin tile masked before lot 3c kept its state here: given back once, then the sync below decides.
    else if ( (doc.documentName === "Tile") && e.roles.includes("origin") && !masked && !owned.has(doc) ) await hideKept(doc, masked);
    else if ( (doc.documentName === "Token") && e.roles.includes("carrier") ) await hideKept(doc, masked, { [`flags.${MODULE_ID}.trap.masked`]: masked });
    // Its own mark (lot 5d) is only ever taken off here: a zone goes out of play through its regions.
    else if ( (h.kind === "zone") && (doc === h.doc) && !masked && doc.system.masked ) await doc.update({ "system.masked": false }, OPTIONS());
    else if ( (doc.documentName === "Wall") && e.roles.includes("carrier") ) {
      await doc.update({ [`flags.${MODULE_ID}.trap.masked`]: masked }, OPTIONS());
    }
  }
  // TRP-111: back in play by the GM, no longer « out of play because no trap is chosen ».
  if ( !masked && h.doc?.getFlag?.(MODULE_ID, "noTrapOut") ) await h.doc.unsetFlag(MODULE_ID, "noTrapOut");
  // Lot 3c review: the origin tile follows the group, last, on the active GM (another GM's switch reaches it through the hooks).
  if ( isActiveGM() ) await syncTrapParts(elements.map(e => e.doc.parent).find(p => p?.documentName === "Scene"));
  log.info(`trap ${h.name || h.uuid}: ${masked ? "out of play" : "back in play"}, whole group (${elements.length} element(s))`);
  return masked ? othersOutOfPlay(h, elements) : [];
}

/** A tile or a token: hidden while out of play, then what it was (`trapMaskWas`). `extra`: written in the same update. */
async function hideKept(doc, masked, extra={}) {
  const was = doc.getFlag(MODULE_ID, WAS);
  if ( masked && (was === undefined) ) await doc.update({ ...extra, hidden: true, [`flags.${MODULE_ID}.${WAS}`]: doc.hidden }, OPTIONS());
  else if ( !masked && (was !== undefined) ) await doc.update({ ...extra, hidden: was, [`flags.${MODULE_ID}.${WAS}`]: new foundry.data.operators.ForcedDeletion() }, OPTIONS());
  else if ( Object.keys(extra).length ) await doc.update(extra, OPTIONS());
}

/** The other traps that share an element with this group and are now out of play (by that element), by name. */
function othersOutOfPlay(h, elements) {
  const names = new Set();
  for ( const e of elements ) {
    for ( const t of trapsOfElement(e.doc) ) {
      if ( t.uuid === h.uuid ) continue;
      const other = trapHandle(fromUuidSync(t.uuid, { strict: false }));
      if ( other && trapMasked(other) ) names.add(other.name || loc("TrapZone.ThisTrap"));
    }
  }
  return [...names];
}

/** Tell the GM which other traps went out of play with this one. */
function tellOthers(names) {
  if ( names.length ) ui.notifications.warn(loc("TrapMask.AlsoOut", { names: names.join(", ") }));
}

/** Active GM: a masking region was hidden or shown by hand — its traps follow, whole. */
function onUpdateRegion(region, changes, options) {
  if ( !isActiveGM() || !("hidden" in changes) || !region.parent ) return;
  // Any GM's switch, ours included: the origin tiles follow on the active GM (queued per scene, runtime/hidden.mjs).
  // An object's own mask (lot 1a) reaches its image when that image is a trap's origin, of its own trap or of another one.
  const sources = trapSourceTiles(region.parent);
  if ( trapsOfElement(region).length || objectImages(region).some(t => sources.has(t)) ) syncTrapParts(region.parent);
  if ( options?.dloTrapMask ) return;
  for ( const t of trapsOfElement(region) ) {
    const h = trapHandle(fromUuidSync(t.uuid, { strict: false }));
    if ( !h || !maskingRegions(h).includes(region) ) continue;
    maskTrapGroup(h, region.hidden).then(tellOthers).catch(err => log.warn(`trap mask ${h.name || h.uuid}:`, err.message));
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
        const others = await maskTrapGroup(h, !masked);
        ui.notifications.info(sentence(loc(masked ? "ContainerMenu.ShownDone" : "ContainerMenu.HiddenDone", { name })));
        tellOthers(others);
      } catch(err) {
        log.warn("trap mask:", err.message);
        ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
      }
    } }];
}

/**
 * The whole-group entries of the GM's trap menu: mask / show (lot 3a-4), lock / unlock (lot 3b), convert a zone trap into a token
 * (TRP-154), go back to a token replaced in 0.28.0 (lot 5d), delete the whole trap (lot 3a-3).
 */
export const trapGroupEntries = h => [...maskTrapEntries(h), ...lockTrapEntries(h), ...toTokenEntries(h), ...copyEntries(h), deleteTrapEntry(h)];

export function registerTrapMask() {
  route("updateRegion", "trap: mask the whole group", onUpdateRegion);
}
