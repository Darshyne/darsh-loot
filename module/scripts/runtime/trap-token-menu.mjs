/**
 * The GM's right-click menu of a trap token (TRP-146): what is done to the trap, then its trigger, its effect (and the direction
 * of its shot, TRP-165), its grouping, its lock, its window. The short way; the window is the full one (TRP-156: the zone layouts, the editing on the scene). A trap token of 0.17
 * keeps the former entries (runtime/traps.mjs `gmTrapEntries`).
 *
 * The Core's menu has no submenu: « Trigger » and « Effect » each say what is chosen now and open a small choice. The gestures that
 * live in runtime/traps.mjs are passed in (it imports this file).
 *
 * TRP-160: a dropped trap is locked, with Foundry's own `locked` field. The core then refuses its drag and the Delete key (hence the
 * « Delete » entry here), but its selection rectangle still takes a locked token (client/canvas/placeables/token.mjs `isInteractable`
 * does not read the lock): it is let go here.
 */
import { loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { trapHandle, trapMasked } from "../adapter/trapped.mjs";
import { tokenArea } from "../adapter/trap-attack-area.mjs";
import { partRegion, setTrapPart, drawTrapZone } from "./trap-zones.mjs";
import { shotEntries } from "./trap-shot.mjs";
import { lockTrapEntry } from "./trap-menu.mjs";
import { maskTrapEntries } from "./trap-mask.mjs";
import { deleteTrapEntry } from "./trap-delete.mjs";
import { setTrapState } from "./trap-token-state.mjs";
import { partChoice, partChoices } from "../core/trap-token.mjs";
import { knownOf, sightChanges } from "../core/trap-token-state.mjs";

const CHOICES = {
  cells: { icon: "fa-solid fa-square", label: "TrapToken.Choice.cells" },
  attack: { icon: "fa-solid fa-bolt", label: "TrapToken.Choice.attack" },
  opener: { icon: "fa-solid fa-person-falling-burst", label: "TrapToken.Choice.opener" },
  zone: { icon: "fa-solid fa-draw-polygon", label: "TrapToken.Choice.zone" },
  draw: { icon: "fa-solid fa-pen-ruler", label: "TrapToken.Choice.draw" }
};
const PARTS = {
  trigger: { icon: "fa-solid fa-shoe-prints", entry: "TrapToken.MenuTrigger", title: "TrapToken.Part.trigger", hint: "TrapToken.TriggerHint" },
  effect: { icon: "fa-solid fa-bullseye", entry: "TrapToken.MenuEffect", title: "TrapToken.Part.effect", hint: "TrapToken.EffectHint" }
};

/** What this part is now: `cells`, `opener`, `attack` or `zone`. */
const chosen = (h, part) => partChoice(part, h.trap.effectOn, !!partRegion(h, part));

/** The small choice of one part. Nothing is written when it is closed. */
export async function askTrapPart(h, part) {
  const now = chosen(h, part);
  const title = loc(PARTS[part].title);
  const attack = (now === "attack") || !!tokenArea(h.token, h.trap.activity);   // TRP-157: offered when its attack has an area
  const buttons = partChoices(part, attack).map(id => ({ action: id, icon: CHOICES[id].icon, label: loc(CHOICES[id].label), default: id === now }));
  // dnd5e's class hides a dialog's title bar text: the title is said again in the content.
  const content = document.createElement("div");
  const head = document.createElement("h3"), state = document.createElement("p"), hint = document.createElement("p");
  head.textContent = `${title} — ${h.name}`;
  state.textContent = loc("TrapToken.Now", { choice: loc(CHOICES[now].label) });
  hint.className = "hint";
  hint.textContent = loc(PARTS[part].hint);
  content.append(head, state, hint);
  const answer = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "dnd5e2", "das-themed", "dlo-trap-choice"], window: { title, icon: PARTS[part].icon },
    position: { width: 400 }, content, buttons, rejectClose: false
  });
  if ( !answer || !h.scene.tokens.has(h.token.id) ) return;
  try {
    if ( answer === "draw" ) await drawTrapZone(h, part);
    else if ( answer !== now ) await setTrapPart(h, part, answer);
  } catch(err) {
    log.warn(`trap ${part}:`, err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
  }
}

const partEntry = (h, part) => ({ icon: PARTS[part].icon, label: loc(PARTS[part].entry, { choice: loc(CHOICES[chosen(h, part)].label) }),
  run: () => askTrapPart(h, part) });

/** Shown to the players, or hidden from them; out of play, the way back into play instead. */
function sightEntries(h) {
  if ( trapMasked(h) ) return maskTrapEntries(h);
  const known = knownOf(h.hidden);
  return [{ icon: known ? "fa-solid fa-eye-slash" : "fa-solid fa-eye", label: loc(known ? "TrapToken.Hide" : "TrapToken.Show"),
    run: () => h.update(sightChanges(!known)) }];
}

/** TRP-147: disarmed without a roll, or destroyed; « Reset » undoes both. */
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
    ...(h.trap.destroyed ? [] : [{ icon: "fa-solid fa-burst", label: loc("TrapMenu.Fire"), title: loc("TrapMenu.FireTip"), run: event => fire(h, event) }]),
    { icon: "fa-solid fa-rotate-left", label: loc("TrapMenu.Reset"), run: () => reset(h) }
  ];
  entries.push(...endEntries(h), ...sightEntries(h), partEntry(h, "trigger"), partEntry(h, "effect"), ...shotEntries(h));   // TRP-165: next to the effect it aims
  if ( partRegion(h, "trigger") || partRegion(h, "effect") ) entries.push(lockTrapEntry(h));   // nothing to group without a zone
  entries.push(lockEntry(h), { icon: "fa-solid fa-gear", label: loc("TrapMenu.Configure"), run: () => settings(h) }, deleteTrapEntry(h));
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
