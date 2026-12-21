/**
 * Lot 4c (TRP-42, TRP-68, TRP-69, TRP-72, TRP-74, TRP-98): the single trap window's whole-trap part — the Lock / Unlock button, the
 * trash of the title bar, « Disabled (out of play) », the « Trap / Hazard » list and the « Disarmable » box. All of them are written
 * at once by `actions` (runtime/trap-editor-group.mjs), like « Reset »: they are not in the draft, « Cancel » does not undo them.
 * Kept apart so that apps/trap-editor.mjs stays small: its actions here are called with the window as `this`.
 */
import { loc } from "../shared.mjs";
import { trapLinked } from "../core/traps.mjs";
import { trapHandle, trapMasked } from "../adapter/trapped.mjs";

/** What « Trap / Hazard » writes again in the draft (core/hazards.mjs `toHazard`, `toTrap`): read back from the carrier after it. */
const VARIANT_PATHS = ["variant", "hidden.enabled", "hidden.found", "minSize", "triggerRegion"];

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
    maskable: !!h && (kind !== "container"),   // a container goes out of play whole, from its own window and menu
    masked: !!h && trapMasked(h),
    switchable: kind === "zone",
    hazard,
    disarmable: hazard && (doc.system?.disarmable === true),
    variants: { trap: loc("TrapZone.Variant.trap"), hazard: loc("TrapZone.Variant.hazard") }
  };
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

/** The trash (TRP-68): deleted, the window closes without putting anything back. */
async function onDeleteTrap() {
  if ( !(await this.actions.trash?.()) ) return;
  this.sceneSnapshots.clear();
  this.close();
}

/**
 * A field written at once (`data-apply`): « Disabled (out of play) », « Trap / Hazard », « Disarmable ». After a switch, the draft
 * takes what it wrote (its other fields keep what is being typed) and the whole window is drawn again: the views change with it.
 * @param {HTMLElement} el
 */
export async function applyNow(app, el) {
  const value = (el.type === "checkbox") ? el.checked : el.value;
  if ( el.dataset.apply === "masked" ) {
    await app.actions.outOfPlay?.(value);
    return redraw(app);
  }
  const hazard = (el.dataset.apply === "variant") ? (value === "hazard") : true;
  const disarmable = (el.dataset.apply === "disarmable") ? value : false;
  const fresh = await app.actions.setVariant?.({ hazard, disarmable });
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
 * TRP-93: a click on the banner's image when the origin is a tile — the core's file picker, then the tile takes the image at once;
 * « Cancel » (or the cross) puts the old one back, « Save » keeps it.
 */
function onChangeImage() {
  const uuid = this.draft.source?.uuid;
  const tile = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  if ( tile?.documentName !== "Tile" ) return;
  const keep = before => { for ( const [key, data] of before ) if ( !this.sceneSnapshots.has(key) ) this.sceneSnapshots.set(key, data); };
  const FilePicker = foundry.applications.apps.FilePicker.implementation;
  const picker = new FilePicker({ type: "imagevideo", current: tile.texture.src,
    callback: async src => { if ( await this.actions.setOriginImage?.(uuid, src, keep) ) redraw(this, ["header"]); } });
  picker.render({ force: true });
}

/** The actions of this part, merged into the window's `DEFAULT_OPTIONS.actions`. */
export const GROUP_ACTIONS = { lock: onLock, deleteTrap: onDeleteTrap, changeImage: onChangeImage };
