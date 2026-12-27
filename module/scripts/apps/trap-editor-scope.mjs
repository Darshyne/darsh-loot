/**
 * TRP-174: « This trap only / Every trap of this kind », asked at « Save » of a trap token's window when a change belongs to the kind of
 * trap and other traps are of that kind. Nothing is asked otherwise.
 */
import { loc } from "../shared.mjs";
import { draftChanges } from "../core/trap-draft.mjs";
import { kindChanges } from "../core/trap-kind.mjs";
import { siblingTraps, simpleTrapOf } from "../adapter/simple-trap-edit.mjs";

/**
 * @param {import("./trap-editor.mjs").TrapEditor} app
 * @param {object|null} simple   what the simple form saves (apps/trap-editor-simple.mjs `checkSimple`)
 * @returns {Promise<"one"|"kind"|null>}  `kind`: the actor and every trap of it; null: the GM goes back to the window
 */
export async function askScope(app, simple) {
  const { kind, doc } = app.carrier, base = (kind === "token") ? doc.baseActor : null;
  if ( !base || doc.isLinked ) return "one";   // a linked token is its actor
  if ( !simple && !Object.keys(kindChanges(draftChanges(kind, app.initial, app.draft))).length ) return "one";
  const known = !!simpleTrapOf(base);
  if ( simple && !known ) return "one";   // the actor holds more than the form: only this token's own copy can take it
  const n = siblingTraps(base, doc.uuid).length;
  if ( !n ) return known ? "kind" : "one";
  const name = foundry.utils.escapeHTML(base.name);
  const answer = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "dnd5e2", "das-themed"],
    window: { title: loc("TrapScope.Title"), icon: "fa-solid fa-clone" },
    position: { width: 480 },
    // `dnd5e2` hides a dialog's title: the question is said in the content.
    content: `<p><strong>${loc("TrapScope.Title")}</strong></p><p>${loc((n === 1) ? "TrapScope.TextOne" : "TrapScope.TextMany", { n, name })}</p>`,
    buttons: [{ action: "one", label: loc("TrapScope.One"), icon: "fa-solid fa-location-dot", default: true },
      { action: "kind", label: loc("TrapScope.Kind"), icon: "fa-solid fa-clone" }],
    rejectClose: false
  });
  return ["one", "kind"].includes(answer) ? answer : null;
}
