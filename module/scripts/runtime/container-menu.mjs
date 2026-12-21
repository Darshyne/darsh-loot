/**
 * The GM's entries on a container or a pile in the Core's ground menu (hook `groundMenu`, added by runtime/pointer.mjs): mark a
 * container « to discover » found or to discover again, mask it from the players or show it, lock or unlock it (no lock on a pile),
 * open its settings or its region's — without going through the region's configuration. Which entries: core/container-menu.mjs.
 */
import { loc } from "../shared.mjs";
import { containerSource } from "../adapter/sources.mjs";
import { containerSounds } from "../adapter/container-behavior.mjs";
import { isPileRegion } from "../adapter/drop.mjs";
import { containerGmActions } from "../core/container-menu.mjs";
import { requestUnlock } from "./containers.mjs";
import { playForAll, SOUNDS } from "./feedback.mjs";
import { setMasked } from "./masked.mjs";

/** Lock the container: its lock sound (a door's set, or the Core's metal lock) is heard by everyone. */
async function lock(behavior) {
  await behavior.update({ "system.locked": true });
  playForAll(containerSounds(behavior)?.lock ?? SOUNDS.failure);
  ui.notifications.info(loc("ContainerMenu.LockedDone", { name: containerSource(behavior).name }));
}

const ENTRIES = {
  reveal: b => ({ icon: "fa-solid fa-eye", label: loc("ContainerMenu.Reveal"), run: () => b.update({ "system.hidden.found": true }) }),
  conceal: b => ({ icon: "fa-solid fa-eye-low-vision", label: loc("ContainerMenu.Conceal"), run: () => b.update({ "system.hidden.found": false }) }),
  hide: b => ({ icon: "fa-solid fa-eye-slash", label: loc("ContainerMenu.Hide"), run: () => setMasked(b.parent, true, containerSource(b).name) }),
  show: b => ({ icon: "fa-solid fa-eye", label: loc("ContainerMenu.Show"), run: () => setMasked(b.parent, false, containerSource(b).name) }),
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
