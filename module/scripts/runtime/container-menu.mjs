/**
 * The GM's entries on a container or a pile in the Core's ground menu (hook `groundMenu`, added by runtime/pointer.mjs): mark a
 * container « to discover » found or to discover again, mask it from the players or show it, lock or unlock it (no lock on a pile),
 * open its settings or its region's — without going through the region's configuration. Which entries: core/container-menu.mjs.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { containerSource } from "../adapter/sources.mjs";
import { containerSounds } from "../adapter/container-behavior.mjs";
import { pileTile, isPileRegion } from "../adapter/drop.mjs";
import { tilesIn } from "../adapter/hidden.mjs";
import { containerGmActions } from "../core/container-menu.mjs";
import { requestUnlock } from "./containers.mjs";
import { playForAll, SOUNDS } from "./feedback.mjs";

/** The tiles that draw this container: a pile's own tile, and the tiles anchored in its region. */
function containerTiles(region) {
  const tiles = new Set(tilesIn(region));
  const pile = pileTile(region);
  if ( pile ) tiles.add(pile);
  return [...tiles];
}

/**
 * Hide the container from the players (or show it again): its region's `hidden`, and its tiles. What the tiles were before is
 * kept in `flags.darsh-loot.gmHidden` and restored on « show »; without that note (hidden by hand), its tiles are shown.
 */
async function setHidden(behavior, hidden) {
  const region = behavior.parent;
  const scene = region?.parent;
  if ( !scene ) return;
  const tiles = containerTiles(region);
  const name = containerSource(behavior).name;
  if ( hidden ) {
    const memo = Object.fromEntries(tiles.map(t => [t.id, t.hidden]));
    await region.update({ hidden: true, [`flags.${MODULE_ID}.gmHidden`]: memo });
    if ( tiles.length ) await scene.updateEmbeddedDocuments("Tile", tiles.map(t => ({ _id: t.id, hidden: true })));
  } else {
    const memo = region.getFlag(MODULE_ID, "gmHidden");
    const updates = memo
      ? Object.entries(memo).filter(([id]) => scene.tiles.has(id)).map(([id, was]) => ({ _id: id, hidden: was === true }))
      : tiles.map(t => ({ _id: t.id, hidden: false }));
    await region.update({ hidden: false, [`flags.${MODULE_ID}.-=gmHidden`]: null });
    if ( updates.length ) await scene.updateEmbeddedDocuments("Tile", updates);
  }
  log.info(`container ${name}: ${hidden ? "hidden from" : "shown to"} the players by the GM`);
  ui.notifications.info(loc(hidden ? "ContainerMenu.HiddenDone" : "ContainerMenu.ShownDone", { name }));
}

/** Lock the container: its lock sound (a door's set, or the Core's metal lock) is heard by everyone. */
async function lock(behavior) {
  await behavior.update({ "system.locked": true });
  playForAll(containerSounds(behavior)?.lock ?? SOUNDS.failure);
  ui.notifications.info(loc("ContainerMenu.LockedDone", { name: containerSource(behavior).name }));
}

const ENTRIES = {
  reveal: b => ({ icon: "fa-solid fa-eye", label: loc("ContainerMenu.Reveal"), run: () => b.update({ "system.hidden.found": true }) }),
  conceal: b => ({ icon: "fa-solid fa-eye-low-vision", label: loc("ContainerMenu.Conceal"), run: () => b.update({ "system.hidden.found": false }) }),
  hide: b => ({ icon: "fa-solid fa-eye-slash", label: loc("ContainerMenu.Hide"), run: () => setHidden(b, true) }),
  show: b => ({ icon: "fa-solid fa-eye", label: loc("ContainerMenu.Show"), run: () => setHidden(b, false) }),
  lock: b => ({ icon: "fa-solid fa-lock", label: loc("ContainerMenu.Lock"), run: () => lock(b) }),
  unlock: b => ({ icon: "fa-solid fa-lock-open", label: loc("ContainerMenu.Unlock"), run: () => requestUnlock(containerSource(b), null, "gm") }),
  configure: b => ({ icon: "fa-solid fa-gear", label: loc("ContainerMenu.Configure"), run: () => b.sheet?.render(true) }),
  region: b => ({ icon: "fa-solid fa-draw-polygon", label: loc("ContainerMenu.Region"), run: () => b.parent.sheet?.render(true) })
};

/** The GM's entries for this container (none for a player). */
export function gmContainerEntries(behavior) {
  if ( !game.user.isGM || !behavior?.parent ) return [];
  const hidden = behavior.system.hidden;
  const actions = containerGmActions({ discovery: !!hidden?.enabled, found: !!hidden?.found,
    masked: !!behavior.parent.hidden, locked: !!behavior.system.locked, pile: isPileRegion(behavior.parent) });
  return actions.map(key => ENTRIES[key](behavior));
}
