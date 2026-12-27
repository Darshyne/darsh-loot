/**
 * The « Which trap? » block of the trap window: a DMG trap or the GM's own, the actor dropped on it, and « Edit » (TRP-116). Kept apart
 * so that apps/trap-editor.mjs stays small: its actions are called with the window as `this`.
 */
import { loc } from "../shared.mjs";
import { setDraftValue } from "../core/trap-draft.mjs";
import { isDmgActor } from "../adapter/trap-carrier.mjs";
import { lockedTrapActor, trapSheetOf } from "../adapter/trap-sheet.mjs";

/** Why « Edit » is not offered (the button's tooltip). */
const LOCKED = { compendium: "TrapEditor.EditStrike.Compendium", copy: "TrapEditor.EditStrike.Copy" };

/** The draft with another trap actor, its activity automatic again; an imported file's DCs no longer win over the new actor's. */
export function chooseActor(app, uuid) {
  app.draft = setDraftValue(setDraftValue(app.draft, "actor", uuid), "activity", "");
  app.imported = [];
  if ( uuid || app.simple?.uuid ) app.simple = null;   // another trap: what the simple form held is dropped (TRP-117, TRP-118)
}

/**
 * The « Edit » button: `{ locked, tip }`, or null without an actor to open. An unlinked trap token's actor is its own copy, premium or not:
 * a change there is this trap's only (TRP-173).
 */
export function editStrikeContext(app, actor) {
  if ( !actor ) return null;
  if ( actor.isToken ) return { locked: false, tip: loc("TrapEditor.EditStrike.TokenTip") };
  const locked = lockedTrapActor(actor);
  return { locked: !!locked, tip: loc(locked ? LOCKED[locked] : "TrapEditor.EditStrike.Tip") };
}

/**
 * The window is drawn again when its trap actor changes (« Edit » opens another window). A stand-in is registered on the actor, not the
 * window: deleting an actor closes every window registered on it, and this one may hold unsaved settings.
 */
export function followActor(app, actor) {
  if ( app.followed === actor ) return;
  if ( app.followed ) delete app.followed.apps[app.id];
  app.followed = (actor && !actor.pack) ? actor : null;
  // A token's or a prototype's own actor gone, so is the trap: nothing left to draw.
  if ( app.followed ) app.followed.apps[app.id] = { render: () => { if ( app.rendered ) app.render(); },
    close: async () => { if ( app.carrier.actor ) return; app.actorCache?.clear(); app.render(); } };
}

/** An actor dropped on the window (sidebar, compendium) becomes the trap actor (TRP-40, « My own trap »). */
export function onDropActor(app, event) {
  const TextEditor = foundry.applications.ux.TextEditor.implementation;
  const data = TextEditor.getDragEventData(event);
  if ( (data?.type !== "Actor") || !data.uuid || app.carrier.actor ) return;
  event.preventDefault();
  event.stopPropagation();
  chooseActor(app, data.uuid);
  app.which = isDmgActor(data.uuid) ? "dmg" : "own";
  app.render();
}

/** « Which trap? »: a DMG trap or the GM's own (nothing is written until « Save »). */
function onWhich(event, target) {
  this.which = target.value;
  this.render();
}

function onRemoveActor() {
  chooseActor(this, null);
  this.render();
}

/** « Edit »: the dnd5e sheet of what the trap launches. */
async function onEditStrike() {
  const { kind, doc, actor: own } = this.carrier;
  const actor = own ? ((kind === "token") ? doc.actor : own) : this.draft.actor ? await fromUuid(this.draft.actor).catch(() => null) : null;
  if ( !actor || editStrikeContext(this, actor).locked ) return;
  trapSheetOf(actor, this.draft.activity).render({ force: true });
}

/** The actions of this part, merged into the window's `DEFAULT_OPTIONS.actions`. */
export const STRIKE_ACTIONS = { which: onWhich, removeActor: onRemoveActor, editStrike: onEditStrike };
