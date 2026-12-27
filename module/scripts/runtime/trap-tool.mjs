/**
 * TRP-137: a « Create a hazard » button among the regions tools (left bar), GM only. One click on the button, then one click on a square
 * of the viewed scene: the hazard is made there, on the viewed level, and its window opens (runtime/trap-gesture.mjs). A right click or
 * Escape gives up. The button releases at once (`button: true`): no mode that stays on (decision 5). No button creates a trap (TRP-164).
 * A button tool is not a drawing tool: the regions layer draws nothing on that click (core `_canDragLeftStart` wants a creation tool),
 * and the click itself is taken in capture by `pickPoint` (runtime/pick.mjs).
 */
import { log } from "../shared.mjs";
import { route } from "./router.mjs";
import { pickPoint } from "./pick.mjs";
import { createAndOpen } from "./trap-gesture.mjs";

export const HAZARD_TOOL = "das-create-hazard";

let picking = false;

/** The button: wait for a square, then make the hazard there. A second click while waiting does nothing. */
export async function createHazardFromTool() {
  if ( !game.user.isGM || picking ) return null;
  picking = true;
  try {
    const point = await pickPoint("TrapTool.PromptHazard");
    return point ? await createAndOpen({ point, level: canvas.level?.id ?? null, hazard: true }) : null;
  } finally { picking = false; }
}

function sceneControls(controls) {
  const regions = controls.regions;
  if ( !regions?.tools || !game.user?.isGM ) return;
  const last = Math.max(0, ...Object.values(regions.tools).map(t => t.order ?? 0));
  regions.tools[HAZARD_TOOL] = { name: HAZARD_TOOL, order: last + 1, icon: "fa-solid fa-biohazard", title: "DLO.TrapTool.TitleHazard",
    button: true, visible: true, onChange: () => { createHazardFromTool().catch(err => log.warn("trap tool:", err.message)); } };
}

/** At `init`: the scene controls are first built before `ready`. */
export function registerTrapToolInit() {
  route("getSceneControlButtons", "regions tool: Create a hazard", sceneControls);
}
