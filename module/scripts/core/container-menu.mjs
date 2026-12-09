/**
 * The GM's entries on a container or a pile in the Core's ground menu (right click on its cell), in order. Pure: the caller
 * reads the container's state and turns each key into an entry (runtime/container-menu.mjs).
 *
 * - `reveal` / `conceal`: a container with the « hidden, to be found » option — mark it found, or hidden again.
 * - `hide` / `show`: hide the container from the players (its region and its image), or show it again. Not offered while it is
 *   still hidden-to-be-found: that option already hides its image and restores it when found.
 * - `lock` / `unlock`, then `configure` (its settings window) and `region` (its region's configuration).
 *
 * @param {object} state
 * @param {boolean} [state.discovery]     the « hidden, to be found » option is on
 * @param {boolean} [state.found]         found already
 * @param {boolean} [state.regionHidden]  its region is hidden from the players
 * @param {boolean} [state.locked]
 * @returns {string[]}
 */
export function containerGmActions({ discovery=false, found=false, regionHidden=false, locked=false }={}) {
  const out = [];
  if ( discovery ) out.push(found ? "conceal" : "reveal");
  if ( !discovery || found ) out.push(regionHidden ? "show" : "hide");
  out.push(locked ? "unlock" : "lock");
  out.push("configure", "region");
  return out;
}
