/**
 * The one state of a trap token, written (TRP-147, TRP-161): the menu, the GM's eye on the token and the six states of its status
 * panel all come through here. The states are no statuses of the system: they are read from the trap (core/trap-token-state.mjs), shown
 * by runtime/trap-token-look.mjs, and added to the panel of a trap token alone — `CONFIG.statusEffects` is left as it is, so no
 * creature is offered them and the immunities of an object (TRP-33) have nothing to refuse.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route, routeClaim } from "./router.mjs";
import { trapHandle, isTrapToken, trapMasked } from "../adapter/trapped.mjs";
import { armedAt } from "../core/traps.mjs";
import { effectOnOf } from "../core/trap-token.mjs";
import { TRAP_STATES, trapStateOf, stateChanges, stateConsequences, afterUntick, knownOf } from "../core/trap-token-state.mjs";
import { maskTrapGroup } from "./trap-mask.mjs";

const TRAP = `flags.${MODULE_ID}.trap`;
export const stateIcon = state => `modules/${MODULE_ID}/assets/icons/traps/${state.icon}.png`;
export const stateLabel = state => loc(`TrapToken.State.${state.id}`);

/** The handle of a trap token of section 12, or null (any other token, a trap token of 0.17). */
export function tokenTrap(token) {
  return (isTrapToken(token) && effectOnOf(token.getFlag(MODULE_ID, "trap"))) ? trapHandle(token) : null;
}

/** The state of a trap token (`TRAP_STATES`). */
export function tokenState(h) {
  const id = trapStateOf({ masked: trapMasked(h), known: knownOf(h.hidden), armed: armedAt(h.trap, game.time.worldTime), trap: h.trap });
  return TRAP_STATES.find(s => s.id === id);
}

/** Put the trap in this state. Out of play, it comes back into play first, whole. */
export async function setTrapState(h, id) {
  if ( !game.user.isGM || !h ) return;
  if ( id === "out" ) return maskTrapGroup(h, true);
  if ( trapMasked(h) ) await maskTrapGroup(h, false);
  const live = (id === "hidden") || (id === "spotted");   // rearmed: its sound is no longer cut (TRP-226)
  await h.update({ ...stateChanges(id, h.trap, game.time.worldTime), ...((live && h.trap.soundCut) ? { soundCut: false } : {}) });
  log.info(`trap ${h.name}: now ${id}`);
}

const refused = err => { log.warn("trap state:", err.message); ui.notifications.warn(loc("Notice.Refused", { reason: err.message })); };

/** The eye and « spotted » in one write, whoever updates. Writing out of play is runtime/trap-mask.mjs's. */
function onPreUpdateToken(token, changes, options) {
  if ( options?.dloTrapMask || options?.dloTrapDelete || options?.isUndo ) return;
  const h = tokenTrap(token);
  if ( !h ) return;
  const wanted = foundry.utils.getProperty(changes, TRAP) ?? {};
  if ( trapMasked(h) ) {
    // The eye opened on a trap out of play: back in play and shown, rather than a token the players see and that does nothing.
    if ( (changes.hidden !== false) || !game.user.isGM ) return;
    setTrapState(h, "spotted").catch(refused);
    return false;
  }
  const { trap, shown } = stateConsequences(token.getFlag(MODULE_ID, "trap"), wanted, changes.hidden);
  for ( const [path, value] of Object.entries(trap) ) foundry.utils.setProperty(changes, `${TRAP}.${path}`, value);
  if ( shown === null ) return;
  changes.hidden = !shown;
  foundry.utils.setProperty(changes, `flags.${MODULE_ID}.trapShown`, shown);
}

/** The six states at the head of the status panel of a trap token, for the GM: the present one lit, a click changes the trap for real. */
function onRenderTokenHUD(app, element) {
  const h = game.user.isGM ? tokenTrap(app.document) : null;
  const palette = h ? element.querySelector(".status-effects") : null;
  if ( !palette ) return;
  const now = tokenState(h).id;
  palette.querySelectorAll("[data-dlo-state]").forEach(e => e.remove());
  palette.prepend(...TRAP_STATES.map(state => {
    const img = document.createElement("img");
    img.src = stateIcon(state);
    img.className = `effect-control${(state.id === now) ? " active" : ""}`;
    img.alt = stateLabel(state);
    img.dataset.dloState = state.id;
    img.dataset.tooltipText = stateLabel(state);
    img.addEventListener("click", event => {
      event.stopPropagation();
      onTick(app, state.id).catch(refused);
    });
    return img;
  }));
}

async function onTick(app, id) {
  const h = tokenTrap(app.document);
  if ( !h ) return;
  await setTrapState(h, (tokenState(h).id === id) ? afterUntick(id, knownOf(h.hidden)) : id);
  if ( app.rendered ) await app.render();
}

export function registerTrapTokenState() {
  routeClaim("preUpdateToken", "trap token: hidden and spotted are one", onPreUpdateToken);
  route("renderTokenHUD", "trap token: its states", onRenderTokenHUD);
}
