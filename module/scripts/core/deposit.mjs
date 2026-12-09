/**
 * Players' deposit (2026-12-06, Virlix on Discord, user's decision): a player puts items or coins of their own character into a
 * container placed on the map — a stash, a vault, a floor chest. Switched on by the GM: the world setting `playerDeposit`
 * (« off », the default; « marked »: only the containers whose « Players' deposit » box is ticked; « all »: every container).
 * Pure.
 */

/** The choices of the world setting. */
export const DEPOSIT_MODES = Object.freeze(["off", "marked", "all"]);

/**
 * May this container receive a deposit?
 * @param {{ mode: string, marked: boolean, pile: boolean, dropOn: boolean, byGM: boolean }} state
 *   mode: the world setting; marked: the container's own box; pile: a ground pile (adapter/drop.mjs) — it takes what is laid
 *   down whenever the « drop on the map » gesture is on (`dropOn`), the same thing as dropping the item onto it; byGM: the GM's
 *   own gesture, never held back.
 */
export function canDeposit({ mode, marked=false, pile=false, dropOn=true, byGM=false }) {
  if ( byGM ) return true;
  if ( pile ) return !!dropOn;
  if ( mode === "all" ) return true;
  if ( mode === "marked" ) return !!marked;
  return false;
}
