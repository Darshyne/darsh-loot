/**
 * TRP-226: a trap's sound that goes on, cut while the trap goes on striking — from the right-click menu of its square or of its token. The
 * GM cuts it for everyone, until they put it back or rearm the trap (kept in the trap, `soundCut`). A player cuts it for themself, for a
 * trap they see, on their client until it reloads. Its image goes on. The silence, or the sound that comes back, is heard at once by those
 * it concerns; the one who cut it is told.
 */
import { loc, log, sentence } from "../shared.mjs";
import { route } from "./router.mjs";
import { trapMenuEntry } from "../core/trap-menu-entry.mjs";
import { GROUND_MENU_HOOK, TOKEN_MENU_HOOK } from "../adapter/engine.mjs";
import { tokenHolds } from "../adapter/under.mjs";
import { effectFiles } from "../core/trap-effects.mjs";
import { isGoneOff } from "./trap-images.mjs";
import { tokenState, tokenTrap } from "./trap-token-state.mjs";

/** The traps whose sound this user cut for themself: their tokens' uuids. */
const mine = new Set();
const listeners = [];
/** Called on this client when its user cuts a sound for themself, or puts it back. */
export const onOwnCut = fn => { listeners.push(fn); };

/** Is this trap's sound cut here, by the GM or by this user? */
export const isSoundCut = h => (h.trap.soundCut === true) || mine.has(h.token.uuid);

/** Would a sound of this trap be going on now, cut or not? */
function sounds(h) {
  const { trap, zone } = effectFiles(h.trap, { loop: true });
  return !!(trap.sound || zone.sound) && isGoneOff(h, tokenState(h));
}

const entry = (cut, label, run) => ({ icon: cut ? "fa-solid fa-volume-high" : "fa-solid fa-volume-xmark", label: loc(label), run });

/** The GM's: for everyone. Among the trap's own entries, which are marked as such together (runtime/traps.mjs `gmTrapEntries`). */
export function gmSoundEntries(h) {
  const cut = h.trap.soundCut === true;
  if ( !cut && !sounds(h) ) return [];
  return [entry(cut, cut ? "TrapSound.Restore" : "TrapSound.Cut", async () => {
    try { await h.update({ soundCut: !cut }); }
    catch(err) {
      log.warn("trap sound cut:", err.message);
      return void ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    }
    ui.notifications.info(sentence(loc(cut ? "TrapSound.RestoreDone" : "TrapSound.CutDone", { name: h.name || loc("TrapZone.ThisTrap") })));
  })];
}

/** A player's: for themself. None when the GM cut it already. */
function playerSoundEntries(token) {
  const h = tokenTrap(token);
  if ( !h || h.trap.soundCut || !sounds(h) ) return [];
  const cut = mine.has(token.uuid);
  return [trapMenuEntry(entry(cut, cut ? "TrapSound.RestoreMine" : "TrapSound.CutMine", () => {
    if ( cut ) mine.delete(token.uuid);
    else mine.add(token.uuid);
    for ( const fn of listeners ) fn();
    ui.notifications.info(loc(cut ? "TrapSound.RestoreMineDone" : "TrapSound.CutMineDone"));
  }))];
}

/** The square's menu, which the Core gives a player who has a token in hand: the traps they see there. */
function onSquare(entries, { point }={}) {
  if ( game.user.isGM || !point || !canvas.scene ) return;
  for ( const token of canvas.scene.tokens ) {
    if ( token.object?.visible && tokenHolds(token.object, point) ) entries.push(...playerSoundEntries(token));
  }
}

/** The token's own menu, where the Core offers this player one. */
function onToken(entries, { target }={}) {
  const token = target?.document ?? target;
  if ( !game.user.isGM && token?.object?.visible ) entries.push(...playerSoundEntries(token));
}

export function registerTrapSoundCut() {
  route(GROUND_MENU_HOOK, "menu: cut a trap's sound for oneself", onSquare);
  route(TOKEN_MENU_HOOK, "menu: cut a trap's sound for oneself, on its token", onToken);
}
