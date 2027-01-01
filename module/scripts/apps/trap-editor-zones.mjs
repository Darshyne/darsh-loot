/**
 * TRP-206 (2): « Zones kept on the actor », under the two zone blocks of a placed trap token's window. What the actor carries, and one
 * button that gives it this trap's zones. Written at once, like the trap's state: « Cancel » does not take it back. Greyed, with its
 * reason in full, while a zone of this window is not saved, when there is none anywhere, when nothing would change, or when a shape cannot
 * be carried. Always there on a placed trap: a block that hides without a word is looked for (owner, 2027-01-01).
 */
import { loc } from "../shared.mjs";
import { areaChanged, zonesMissing } from "./trap-editor-area.mjs";

const CARRIED = { none: "TrapToken.Kept.CarriesNone", trigger: "TrapToken.Kept.CarriesTrigger", effect: "TrapToken.Kept.CarriesEffect",
  both: "TrapToken.Kept.CarriesBoth" };
const REASONS = { grid: "TrapToken.Kept.ReasonGrid", hole: "TrapToken.Kept.ReasonHole", shape: "TrapToken.Kept.ReasonShape",
  later: "TrapToken.Kept.ReasonLater" };

/** Has the window a zone « Save » has not written yet, or edits on the scene « Cancel » would take back? */
const zonesUnsaved = app => !!areaChanged(app) || !!areaChanged(app, "trigger") || (zonesMissing(app).length > 0) || (app.drawnParts.size > 0)
  || (app.sceneSnapshots.size > 0) || ["triggerRegion", "effectRegion"].some(key => app.draft[key] !== app.initial[key]);

/** The block's context, or null: no block. */
export function keptZonesContext(app) {
  const state = app.actions?.actorZones?.();
  if ( !state ) return null;
  const { carried, placed, reason, same, name } = state;
  const none = !placed && !carried.length, save = placed || none;
  const why = zonesUnsaved(app) ? "TrapToken.Kept.Unsaved" : reason ? REASONS[reason] : none ? "TrapToken.Kept.NoZone" : same ? "TrapToken.Kept.Same" : null;
  return { carries: loc(CARRIED[(carried.length > 1) ? "both" : (carried[0] ?? "none")], { name }), off: !!why, tip: why ? loc(why) : "",
    icon: save ? "fa-solid fa-floppy-disk" : "fa-solid fa-eraser", label: loc(save ? "TrapToken.Kept.Save" : "TrapToken.Kept.Remove"),
    hint: loc(why ?? (save ? "TrapToken.Kept.SaveHint" : "TrapToken.Kept.RemoveHint")) };
}

async function onKeepZones(event, target) {
  if ( zonesUnsaved(this) ) return;
  target.disabled = true;
  try { await this.actions.keepZones?.(); }
  finally { this.render({ parts: ["simple"] }); }
}

/** Merged into the window's `DEFAULT_OPTIONS.actions` (called with the window as `this`). */
export const ZONES_ACTIONS = { keepZones: onKeepZones };
