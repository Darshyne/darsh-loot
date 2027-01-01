/**
 * Lot 3b (TRP-08): the GM's « Group / Ungroup the trap's elements » entry (« Lock / Unlock » until TRP-122: clearer, owner 2026-12-26), added to the trap entries of the right-click menu (runtime/traps.mjs
 * `gmTrapEntries`, which already shows nothing to a player).
 *
 * Locked (the default): its token, or its container, takes its zones along, a zone moves alone (TRP-216, TRP-219); in a trap of zones only,
 * moving one element moves the others (TRP-221) — runtime/follow.mjs. Unlocked: each moves alone. Locking again keeps the offsets of the
 * moment: nothing to store, the offset is where the elements are. A door never moves (TRP-85): its effect area follows its source.
 *
 * A GM gesture with nothing for the players to see: a notification to the GM, no sound.
 */
import { loc, log, sentence } from "../shared.mjs";
import { trapLinked, carrierGroups } from "../core/traps.mjs";
import { areaFollows } from "../core/trap-group.mjs";
import { describeTrap } from "../adapter/trap-group.mjs";

/** The grouping entry of a trap handle (adapter/trapped.mjs), none for a grouped chest or door (TRP-175); a trap token's is in its window (TRP-169). */
export function lockTrapEntries(h) {
  const linked = trapLinked(h.trap);
  if ( linked && carrierGroups(h.kind) ) return [];
  return [{
    icon: linked ? "fa-solid fa-object-ungroup" : "fa-solid fa-object-group",
    label: loc(linked ? "TrapMenu.Unlock" : "TrapMenu.Lock"),
    run: () => setTrapLinked(h, !linked)
  }];
}

/** What « Group » just did, by what leads the trap (core/trap-group.mjs `leaderOf`). */
const LOCK_DONE = { token: "TrapMenu.LockDoneToken", container: "TrapMenu.LockDoneContainer", door: "TrapMenu.LockDoneDoor", zone: "TrapMenu.LockDone" };

/** The words of « Group »: a chest without an effect area, a door without a source: nothing follows, nothing more is said. */
const lockDone = h => ((carrierGroups(h.kind) && !areaFollows(describeTrap(h))) ? "TrapMenu.LockDoneAlone" : LOCK_DONE[h.kind]);

/** Lock or unlock a trap; the GM is told what it changes. True when written, false when refused (the GM is told why). */
export async function setTrapLinked(h, linked) {
  try {
    await h.update({ linked });
  } catch(err) {
    log.warn("trap lock:", err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    return false;
  }
  const name = h.name || loc("TrapZone.ThisTrap");
  log.info(`trap ${name}: ${linked ? "locked" : "unlocked"} by the GM`);
  ui.notifications.info(sentence(loc(linked ? lockDone(h) : "TrapMenu.UnlockDone", { name })));
  return true;
}
