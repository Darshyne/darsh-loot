/**
 * Lot 4c (TRP-42, TRP-68, TRP-69, TRP-72): the single trap window's whole-trap part — the Lock / Unlock button, the
 * trash of the title bar, « Disabled (out of play) » and a hazard's « Can be disarmed » box. All of them are written
 * at once by `actions` (runtime/trap-editor-group.mjs), like « Rearm the trap »: they are not in the draft, « Cancel » does not undo them.
 * Kept apart so that apps/trap-editor.mjs stays small: its actions here are called with the window as `this`.
 */
import { loc } from "../shared.mjs";
import { trapLinked, carrierGroups } from "../core/traps.mjs";
import { trapHandle, trapMasked } from "../adapter/trapped.mjs";
import { describeTrap } from "../adapter/trap-group.mjs";
import { sourceTile } from "../adapter/trap-origin.mjs";
import { knownOf } from "../core/trap-token-state.mjs";
import { makingSimple } from "./trap-editor-simple.mjs";
import { word } from "./trap-editor-words.mjs";

/** The key under which the window keeps the banner tile's former image, beside the snapshots of the edits on the scene. */
export const BANNER_KEY = "banner:";

/** What a change of state writes at once: « Rearm the trap », and a trap token's six states and « Hidden from the players » (TRP-170). */
const STATE_PATHS = ["armed", "disarmed", "triggeredAt", "hidden.enabled", "hidden.found", "source.hidden.found"];

/**
 * The state fields of the draft follow what was just written, so that « Save » does not write the old state back; the rest of the draft is
 * kept.
 * @param {object|null} fresh   the draft of what the trap is now
 */
export function takeState(app, fresh) {
  if ( !fresh ) return;
  for ( const path of STATE_PATHS ) {
    const value = foundry.utils.getProperty(fresh, path);
    if ( value === undefined ) continue;
    foundry.utils.setProperty(app.initial, path, value);
    foundry.utils.setProperty(app.draft, path, value);
  }
  app.render();
}

/** TRP-138: a hazard is one area, with nothing to group — unless it was converted from a trap and still has other elements. */
const alone = h => (h.trap?.variant === "hazard") && (describeTrap(h).elements.filter(e => e.documentName !== "RegionBehavior").length < 2);

/** TRP-170: a trap token with no zone of its own has nothing to group. */
const unzoned = h => !!h.trap?.effectOn && !h.trap.triggerRegion && !h.trap.effectRegion;

const handleOf = app => (app.carrier.kind === "prototype") ? null : trapHandle(app.carrier.doc);

/**
 * The whole-trap part of the window's context.
 * @param {import("./trap-editor.mjs").TrapEditor} app
 */
export function groupContext(app) {
  const { kind, doc } = app.carrier;
  const h = handleOf(app);
  const linked = !!h && trapLinked(h.trap);
  const hazard = app.draft.variant === "hazard";
  return {
    lockable: !!h && (carrierGroups(kind) ? !linked : (!alone(h) && !unzoned(h))),
    linked,
    states: app.actions?.tokenStates?.() ?? null,   // TRP-170: a trap token has one state, of six
    concealed: !!h && !knownOf(h.hidden),
    lockLabel: loc(linked ? "TrapEditor.Lock.Unlock" : "TrapEditor.Lock.Lock"),
    lockTip: loc(!linked ? "TrapEditor.Lock.TipFree" : (kind === "token") ? "TrapEditor.Lock.TipToken" : "TrapEditor.Lock.TipLinked"),
    // A container goes out of play whole, from its own window and menu; its trap alone is out of play only when a creation left it so
    // (lot 5, TRP-42: a reload before « Save »): then the box is there, to put it back in play.
    maskable: !!h && ((kind !== "container") || (h.trap?.masked === true)),
    container: kind === "container",
    door: kind === "door",   // its out-of-play hint: the door stays visible, only its trap is out of play
    // Lot 5 (TRP-42): a creation's trap is out of play only until « Save », not by the GM's choice: shown as he set it in this window.
    masked: app.created ? (app.createdMasked === true) : (!!h && trapMasked(h)),
    noTrap: noTrapChosen(app),   // TRP-111: the window says so, and why the trap is out of play
    // TRP-154: a zone trap can be converted into a token; not a hazard, nor one just created, whose « Cancel » removes it.
    convertible: !!h && (kind === "zone") && !hazard && !app.created,
    disarmable: hazard && (doc.system?.disarmable === true)
  };
}

/** TRP-111: a trap with nothing to play, its actor not chosen yet (a token or a prototype is its own actor) nor being made (TRP-117). */
export const noTrapChosen = app => !app.carrier.actor && !app.draft.actor && !makingSimple(app) && (app.draft.enabled !== false);

/** A trap this window makes: just created, or « Trapped » just ticked. */
export const newTrap = app => !!app.created || (app.initial.enabled === false);

/**
 * Before « Save » with no trap chosen: the reason, and « Save anyway ». A new trap is then kept out of play; one already in play stays in
 * play (it goes off with nothing to launch: a trap the GM narrates).
 * @returns {Promise<"save"|"hold"|null>}  `hold`: save, a new one out of play; null: the GM goes back to the window
 */
export async function checkNoTrap(app) {
  if ( !noTrapChosen(app) ) return "save";
  const h = handleOf(app);
  const text = (newTrap(app) || (!!h && trapMasked(h))) ? "noneText" : "noneInPlay";
  const answer = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "dnd5e2", "das-themed"],
    window: { title: word(app.draft, "noneTitle"), icon: "fa-solid fa-triangle-exclamation" },
    // Without a width a dialog takes the room its text asks for: one long line across the whole screen.
    position: { width: 480 },
    // `dnd5e2` hides a dialog's title: the reason is said in the content.
    content: `<p><strong>${foundry.utils.escapeHTML(word(app.draft, "noneTitle"))}</strong></p><p>${foundry.utils.escapeHTML(word(app.draft, text))}</p>`,
    buttons: [{ action: "back", label: word(app.draft, "noneBack"), icon: "fa-solid fa-arrow-left", default: true },
      { action: "hold", label: loc("TrapEditor.NoTrap.Save"), icon: "fa-solid fa-floppy-disk" }],
    rejectClose: false
  });
  return (answer === "hold") ? "hold" : null;
}

/** The trash of the title bar (TRP-68), beside the close button; only when there is a trap on the scene to delete. */
export function addTrashButton(app, frame) {
  if ( !handleOf(app) ) return;
  const header = frame.querySelector(".window-header");
  const close = header?.querySelector('[data-action="close"]');
  if ( !header ) return;
  const button = frame.ownerDocument.createElement("button");
  button.type = "button";
  button.className = "header-control icon fa-solid fa-trash dlo-trap-trash";
  button.dataset.action = "deleteTrap";
  button.dataset.tooltip = word(app.draft, "trash");
  button.setAttribute("aria-label", button.dataset.tooltip);
  header.insertBefore(button, close ?? null);
}

/** Redraw what shows the whole trap: by default the banner's pills and the advanced view's row of buttons. */
const redraw = (app, parts=["header", "advanced"]) => app.render({ parts });

/** Lock / Unlock (TRP-42). */
async function onLock() {
  const h = handleOf(this);
  if ( !h ) return;
  if ( await this.actions.lock?.(!trapLinked(h.trap)) ) redraw(this);
}

/**
 * The trash (TRP-68). Once the trap is deleted, what the window had changed and kept (the edits on the scene, the banner image) is put
 * back on what remains of it (a shared slab, a chest), then the window closes.
 */
async function onDeleteTrap() {
  if ( !(await this.actions.trash?.()) ) return;
  if ( this.sceneSnapshots.size ) await this.actions.revert?.(new Map(this.sceneSnapshots));
  this.sceneSnapshots.clear();
  this.close();
}

/**
 * A field written at once (`data-apply`): « Disabled (out of play) », and a hazard's « Can be disarmed » (that field alone: its « once
 * per turn » memory stays).
 * @param {HTMLElement} el
 */
export async function applyNow(app, el) {
  const value = el.checked;
  if ( el.dataset.apply === "masked" ) {
    // A creation's window: the GM's choice is kept for « Save » (which would otherwise put the trap in play), nothing written now.
    if ( app.created ) app.createdMasked = value;
    else await app.actions.outOfPlay?.(value);
    return redraw(app, ["header", "simple"]);
  }
  if ( el.dataset.apply === "concealed" ) return takeState(app, await app.actions.setSight?.(!value));
  await app.actions.setDisarmable?.(value);
  redraw(app, ["advanced"]);
}

/**
 * TRP-93: a click on the banner's image when the origin is a tile, or a region with its image (TRP-129) — the core's file picker, then the tile takes the image at once;
 * « Cancel » (or the cross) puts the old one back, « Save » keeps it.
 */
function onChangeImage() {
  const origin = this.draft.source?.uuid ? fromUuidSync(this.draft.source.uuid, { strict: false }) : null;
  const tile = sourceTile(origin);
  if ( !tile ) return;
  const uuid = tile.uuid;
  const key = BANNER_KEY + uuid;
  const FilePicker = foundry.applications.apps.FilePicker.implementation;
  const picker = new FilePicker({ type: "imagevideo", current: tile.texture.src, callback: async src => {
    const before = await this.actions.setOriginImage?.(uuid, src);
    if ( before === undefined || before === null ) return;
    // Only this tile's image, and only what this window set: « Cancel » puts it back unless it changed again meanwhile.
    this.sceneSnapshots.set(key, { src: this.sceneSnapshots.get(key)?.src ?? before, set: src });
    redraw(this, ["header"]);
  } });
  picker.render({ force: true });
}

/** « Convert into a trap token… » (TRP-154): asked, and this window closed on a yes, by runtime/trap-to-token.mjs. */
async function onConvertToken(event, target) {
  target.disabled = true;
  try { await this.actions.convert?.(); }
  finally { target.disabled = false; }
}

/** TRP-170: one of the six states of a trap token, as on its status panel. */
async function onTokenState(event, target) {
  takeState(this, await this.actions.setState?.(target.dataset.state));
}

/** The actions of this part, merged into the window's `DEFAULT_OPTIONS.actions`. */
export const GROUP_ACTIONS = { lock: onLock, deleteTrap: onDeleteTrap, changeImage: onChangeImage, convertToken: onConvertToken, tokenState: onTokenState };
