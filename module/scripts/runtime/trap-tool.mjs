/**
 * Lot 5b (TRP-46): a « Create a trap » button among the regions tools (left bar), GM only. One click on the button, then one click on a
 * square of the viewed scene: a trap is made there, on the viewed level, and its window opens (runtime/trap-gesture.mjs). A right click
 * or Escape gives up. The button releases at once (`button: true`): no mode that stays on (decision 5).
 * A button tool is not a drawing tool: the regions layer draws nothing on that click (core `_canDragLeftStart` wants a creation tool),
 * and the click itself is taken in capture by `pickPoint` (runtime/pick.mjs).
 */
import { log } from "../shared.mjs";
import { route } from "./router.mjs";
import { pickPoint } from "./pick.mjs";
import { createAndOpen } from "./trap-gesture.mjs";

export const TRAP_TOOL = "das-create-trap";

let picking = false;

/** The button: wait for a square, then make the trap there. A second click while waiting does nothing. */
export async function createTrapFromTool() {
  if ( !game.user.isGM || picking ) return null;
  picking = true;
  try {
    const point = await pickPoint("TrapTool.Prompt");
    return point ? await createAndOpen({ point, level: canvas.level?.id ?? null }) : null;
  } finally { picking = false; }
}

function sceneControls(controls) {
  const regions = controls.regions;
  if ( !regions?.tools || !game.user?.isGM ) return;
  const last = Math.max(0, ...Object.values(regions.tools).map(t => t.order ?? 0));
  regions.tools[TRAP_TOOL] = { name: TRAP_TOOL, order: last + 1, icon: "fa-solid fa-burst", title: "DLO.TrapTool.Title",
    button: true, visible: true, onChange: () => { createTrapFromTool().catch(err => log.warn("trap tool:", err.message)); } };
}

/** At `init`: the scene controls are first built before `ready`. */
export function registerTrapToolInit() {
  route("getSceneControlButtons", "regions tool: Create a trap", sceneControls);
}
