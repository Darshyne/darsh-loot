/**
 * The GM's entries on a container or a pile in the Core's ground menu (right click on its cell), in order. Pure: the caller
 * reads the container's state and turns each key into an entry (runtime/container-menu.mjs).
 *
 * - `reveal` / `conceal`: a container set « to discover » — mark it found, or to discover again.
 * - `hide` / `show`: mask it from the players (OBJ-30) or show it again. Offered in every state: masking an object still to
 *   discover keeps the players from finding it, and showing it again leaves it to discover.
 * - `lock` / `unlock`: a pile offers no lock (OBJ-07); a pile already locked in an existing world can still be unlocked (OBJ-08).
 * - `sheet` (OBJ-49): the sheet of the actor that holds its contents, right before the settings of the object itself.
 * - `configure` (its settings window) and `region` (its region's configuration).
 *
 * @param {object} state
 * @param {boolean} [state.discovery]  the « to discover » option is on
 * @param {boolean} [state.found]      found already
 * @param {boolean} [state.masked]     its region is masked from the players (the core's `hidden`)
 * @param {boolean} [state.locked]
 * @param {boolean} [state.pile]       a ground pile (or the end-of-combat chest), not a container
 * @returns {string[]}
 */
export function containerGmActions({ discovery=false, found=false, masked=false, locked=false, pile=false }={}) {
  const out = [];
  if ( discovery ) out.push(found ? "conceal" : "reveal");
  out.push(masked ? "show" : "hide");
  if ( locked ) out.push("unlock");
  else if ( !pile ) out.push("lock");
  out.push("sheet", "configure", "region");
  return out;
}
