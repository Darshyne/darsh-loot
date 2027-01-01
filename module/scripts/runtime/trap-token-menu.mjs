/**
 * The GM's right-click menu of a trap token (TRP-146, TRP-169): the gestures of play only — set off, rearm, disarm, destroy, show or hide,
 * in or out of play, its sound cut (TRP-226), the direction of its shot (TRP-165), its lock, its settings, delete. Where it goes off, whom it hits and the
 * grouping of its zones are settings: the trap window holds them (apps/trap-editor-area.mjs). A trap token of 0.17 keeps the former
 * entries (runtime/traps.mjs `gmTrapEntries`). The gestures that live in runtime/traps.mjs are passed in (it imports this file).
 *
 * TRP-160: a dropped trap is locked, with Foundry's own `locked` field. The core then refuses its drag and the Delete key (hence the
 * « Delete » entry here), but its selection rectangle still takes a locked token (client/canvas/placeables/token.mjs `isInteractable`
 * does not read the lock): it is let go here.
 */
import { loc } from "../shared.mjs";
import { route } from "./router.mjs";
import { trapHandle, trapMasked } from "../adapter/trapped.mjs";
import { shotEntries } from "./trap-shot.mjs";
import { maskTrapEntries } from "./trap-mask.mjs";
import { deleteTrapEntry } from "./trap-delete.mjs";
import { zoneCopyEntries } from "./trap-to-token-back.mjs";
import { gmSoundEntries } from "./trap-sound-cut.mjs";
import { setTrapState } from "./trap-token-state.mjs";
import { knownOf, sightChanges } from "../core/trap-token-state.mjs";

/** Shown to the players, or hidden from them — nothing to show or hide out of play —, then in or out of play. */
function sightEntries(h) {
  if ( trapMasked(h) ) return maskTrapEntries(h);
  const known = knownOf(h.hidden);
  return [{ icon: known ? "fa-solid fa-eye-slash" : "fa-solid fa-eye", label: loc(known ? "TrapToken.Hide" : "TrapToken.Show"),
    run: () => h.update(sightChanges(!known)) }, ...maskTrapEntries(h)];
}

/** TRP-147: disarmed without a roll, or destroyed; « Rearm » undoes both. */
function endEntries(h) {
  const out = [];
  if ( !h.trap.disarmed ) out.push({ icon: "fa-solid fa-screwdriver-wrench", label: loc("TrapMenu.GmDisarm"), run: async () => {
    await setTrapState(h, "disarmed");
    ui.notifications.info(loc("TrapZone.Disarmed"));
  } });
  if ( !h.trap.destroyed ) out.push({ icon: "fa-solid fa-hammer", label: loc("TrapToken.Destroy"), run: () => setTrapState(h, "destroyed") });
  return out;
}

/** TRP-160: the token's own lock, to move the trap. */
function lockEntry(h) {
  const locked = h.token.locked;
  return { icon: locked ? "fa-solid fa-lock-open" : "fa-solid fa-lock", label: loc(locked ? "TrapToken.Unlock" : "TrapToken.Lock"),
    run: () => h.token.update({ locked: !locked }) };
}

/**
 * The entries of a trap token (never a player's: `gmTrapEntries` answers for it).
 * @param {object} h  adapter/trapped.mjs handle, of a token with an `effectOn`
 * @param {{ fire: Function, reset: Function, settings: Function }} gestures  each given the handle
 */
export function trapTokenEntries(h, { fire, reset, settings }) {
  const entries = [
    // TRP-153: a destroyed trap does not go off by itself; one that explodes as it breaks is set off here, by hand.
    ...((h.trap.destroyed && !h.trap.destructible) ? [] : [{ icon: "fa-solid fa-burst", label: loc("TrapMenu.Fire"), title: loc("TrapMenu.FireTip"), run: event => fire(h, event) }]),
    { icon: "fa-solid fa-rotate-left", label: loc("TrapMenu.Reset"), run: () => reset(h) }
  ];
  entries.push(...gmSoundEntries(h), ...endEntries(h), ...sightEntries(h), ...shotEntries(h), lockEntry(h), { icon: "fa-solid fa-gear", label: loc("TrapMenu.Configure"), run: () => settings(h) },
    ...zoneCopyEntries(h), deleteTrapEntry(h));
  return entries;
}

/** The selection rectangle's drop (the core's state while it selects) let go of a locked trap; a click still takes it. */
function onControl(token, controlled) {
  const mouse = canvas.mouseInteractionManager;
  if ( !controlled || !game.user.isGM || !token.document.locked || !mouse || (mouse.state !== mouse.states.DROP) ) return;
  if ( trapHandle(token.document)?.trap.effectOn ) token.release();
}

export function registerTrapTokenMenu() {
  route("controlToken", "trap token: a locked one is not taken by the selection rectangle", onControl);
}
