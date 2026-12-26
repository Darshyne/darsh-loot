/**
 * Lot 4c (TRP-42, TRP-68, TRP-69, TRP-72, TRP-74, TRP-98): the single trap window's whole-trap part — the Lock / Unlock button, the
 * trash of the title bar, « Disabled (out of play) », the « Trap / Hazard » list and the « Disarmable » box. All of them are written
 * at once by `actions` (runtime/trap-editor-group.mjs), like « Reset »: they are not in the draft, « Cancel » does not undo them.
 * Kept apart so that apps/trap-editor.mjs stays small: its actions here are called with the window as `this`.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { trapLinked } from "../core/traps.mjs";
import { trapHandle, trapMasked } from "../adapter/trapped.mjs";
import { sourceTile } from "../adapter/trap-origin.mjs";
import { makingSimple } from "./trap-editor-simple.mjs";

/** What « Trap / Hazard » writes again in the draft (core/hazards.mjs `toHazard`, `toTrap`): read back from the carrier after it. */
const VARIANT_PATHS = ["variant", "hidden.enabled", "hidden.found", "minSize", "triggerRegion",
  "source.hidden.enabled", "source.hidden.found"];   // the origin's spotting: lot 3c's setHazard writes it too

/** Those of them the GM may have changed in the window, with the name the warning gives them. */
const UNSAVED_NAMES = { "hidden.enabled": "TrapEditor.Kind.Unsaved.Fields.hidden", "hidden.found": "TrapEditor.Kind.Unsaved.Fields.hidden",
  "source.hidden.enabled": "TrapEditor.Kind.Unsaved.Fields.hidden",
  "source.hidden.found": "TrapEditor.Kind.Unsaved.Fields.hidden", minSize: "TrapEditor.Kind.Unsaved.Fields.minSize", triggerRegion: "TrapEditor.Kind.Unsaved.Fields.triggerRegion" };

/** The key under which the window keeps the banner tile's former image, beside the « Edit on the scene » snapshots. */
export const BANNER_KEY = "banner:";

/** A hazard keeps its former trigger region on the scene, unused (core/hazards.mjs `HAZARD_ONE_AREA`): the window says so. */
function strayTrigger(doc) {
  const uuid = doc.getFlag?.(MODULE_ID, "beforeHazard")?.triggerRegion;
  return !!uuid && (fromUuidSync(uuid, { strict: false })?.documentName === "Region");
}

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
    lockable: !!h && (kind !== "door"),   // TRP-69: a door does not move like a tile
    linked,
    lockLabel: loc(linked ? "TrapEditor.Lock.Unlock" : "TrapEditor.Lock.Lock"),
    lockTip: loc(linked ? "TrapEditor.Lock.TipLinked" : "TrapEditor.Lock.TipFree"),
    // A container goes out of play whole, from its own window and menu; its trap alone is out of play only when a creation left it so
    // (lot 5, TRP-42: a reload before « Save »): then the box is there, to put it back in play.
    maskable: !!h && ((kind !== "container") || (h.trap?.masked === true)),
    container: kind === "container",
    door: kind === "door",   // its out-of-play hint: the door stays visible, only its trap is out of play
    // Lot 5 (TRP-42): a creation's trap is out of play only until « Save », not by the GM's choice: shown as he set it in this window.
    masked: app.created ? (app.createdMasked === true) : (!!h && trapMasked(h)),
    noTrap: noTrapChosen(app),   // TRP-111: the window says so, and why the trap is out of play
    switchable: kind === "zone",
    // Lot 5d (TRP-109): a trap token can be replaced with a zone trap; not one just created, whose « Cancel » removes it.
    convertible: !!h && (kind === "token") && !app.created,
    hazard,
    disarmable: hazard && (doc.system?.disarmable === true),
    strayTrigger: hazard && (kind === "zone") && strayTrigger(doc),
    variants: { trap: loc("TrapZone.Variant.trap"), hazard: loc("TrapZone.Variant.hazard") }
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
  const text = (newTrap(app) || (!!h && trapMasked(h))) ? "TrapEditor.NoTrap.Text" : "TrapEditor.NoTrap.TextInPlay";
  const answer = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "dnd5e2", "das-themed"],
    window: { title: loc("TrapEditor.NoTrap.Title"), icon: "fa-solid fa-triangle-exclamation" },
    // Without a width a dialog takes the room its text asks for: one long line across the whole screen.
    position: { width: 480 },
    // `dnd5e2` hides a dialog's title: the reason is said in the content.
    content: `<p><strong>${foundry.utils.escapeHTML(loc("TrapEditor.NoTrap.Title"))}</strong></p><p>${foundry.utils.escapeHTML(loc(text))}</p>`,
    buttons: [{ action: "back", label: loc("TrapEditor.NoTrap.Back"), icon: "fa-solid fa-arrow-left", default: true },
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
  button.dataset.tooltip = loc("TrapEditor.Trash");
  button.setAttribute("aria-label", loc("TrapEditor.Trash"));
  header.insertBefore(button, close ?? null);
}

/** Redraw what shows the whole-trap state: the banner's pills, the advanced view, the footer's lock. */
const redraw = (app, parts=["header", "advanced", "footer"]) => app.render({ parts });

/** Lock / Unlock (TRP-42). */
async function onLock() {
  const h = handleOf(this);
  if ( !h ) return;
  if ( await this.actions.lock?.(!trapLinked(h.trap)) ) redraw(this);
}

/**
 * The trash (TRP-68). Once the trap is deleted, what the window had changed and kept (« Edit on the scene », the banner image) is put
 * back on what remains of it (a shared slab, a chest), then the window closes.
 */
async function onDeleteTrap() {
  if ( !(await this.actions.trash?.()) ) return;
  if ( this.sceneSnapshots.size ) await this.actions.revert?.(new Map(this.sceneSnapshots));
  this.sceneSnapshots.clear();
  this.close();
}

/** The fields of VARIANT_PATHS changed in the window and not saved, by name (for the warning), or an empty list. */
function unsavedVariantFields(app) {
  const names = new Set();
  for ( const [path, name] of Object.entries(UNSAVED_NAMES) ) {
    const was = foundry.utils.getProperty(app.initial, path);
    const now = foundry.utils.getProperty(app.draft, path);
    if ( JSON.stringify(was ?? null) !== JSON.stringify(now ?? null) ) names.add(name);
  }
  return [...names].map(key => loc(key));
}

/** Before a switch that writes over unsaved fields: the reason, and the GM goes on or stays (suite rule: a refusal can be forced). */
async function switchAnyway(app) {
  const fields = unsavedVariantFields(app);
  if ( !fields.length ) return true;
  return foundry.applications.api.DialogV2.confirm({
    window: { title: loc("TrapEditor.Kind.Unsaved.Title") },
    content: `<p>${foundry.utils.escapeHTML(loc("TrapEditor.Kind.Unsaved.Content", { fields: fields.join(", ") }))}</p>`,
    yes: { label: loc("TrapEditor.Kind.Unsaved.Go") }, no: { label: loc("TrapEditor.Kind.Unsaved.Stay"), default: true },
    rejectClose: false
  });
}

/**
 * A field written at once (`data-apply`): « Disabled (out of play) », « Trap / Hazard », « Disarmable ». After a switch, the draft
 * takes what it wrote (its other fields keep what is being typed) and the whole window is drawn again: the views change with it.
 * @param {HTMLElement} el
 */
export async function applyNow(app, el) {
  const value = (el.type === "checkbox") ? el.checked : el.value;
  if ( el.dataset.apply === "masked" ) {
    // A creation's window: the GM's choice is kept for « Save » (which would otherwise put the trap in play), nothing written now.
    if ( app.created ) app.createdMasked = value === true;
    else await app.actions.outOfPlay?.(value);
    return redraw(app);
  }
  if ( el.dataset.apply === "disarmable" ) {   // only `disarmable`: the hazard's « once per turn » memory stays
    await app.actions.setDisarmable?.(value);
    return redraw(app, ["advanced"]);
  }
  if ( !(await switchAnyway(app)) ) return redraw(app, ["advanced"]);   // stays: the list shows the variant again
  const hazard = value === "hazard";
  const fresh = await app.actions.setVariant?.({ hazard });
  if ( fresh ) {
    for ( const path of VARIANT_PATHS ) {
      const v = foundry.utils.getProperty(fresh, path);
      foundry.utils.setProperty(app.initial, path, foundry.utils.deepClone(v));
      foundry.utils.setProperty(app.draft, path, foundry.utils.deepClone(v));
    }
    if ( hazard ) app.which = "own";   // TRP-74: a hazard is the GM's own until the DMG hazard guide
  }
  app.render();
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

/** « Replace this token with a zone trap… » (TRP-109): asked, and this window closed on a yes, by runtime/trap-convert.mjs. */
async function onConvertToken(event, target) {
  target.disabled = true;
  try { await this.actions.convert?.(); }
  finally { target.disabled = false; }
}

/** The actions of this part, merged into the window's `DEFAULT_OPTIONS.actions`. */
export const GROUP_ACTIONS = { lock: onLock, deleteTrap: onDeleteTrap, changeImage: onChangeImage, convertToken: onConvertToken };
