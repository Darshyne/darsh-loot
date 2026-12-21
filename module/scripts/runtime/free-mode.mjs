/**
 * Free mode, the GM's per-scene choice (lot 6, OBJ-42): a field in the scene's configuration window (Grid tab), saved with the scene as
 * `flags.darsh-loot.freeMode` — « World setting », « Automatic », « Always », « Never ». The rules: core/free-mode.mjs; reading them
 * from documents: adapter/free-mode.mjs.
 */
import { MODULE_ID, loc, setting } from "../shared.mjs";
import { route } from "./router.mjs";
import { FREE_MODES, FREE_MODE_DEFAULT, freeModeChoice } from "../core/free-mode.mjs";
import { FREE_MODE_FLAG } from "../adapter/free-mode.mjs";
import { registerFreeTrapInit } from "./free-trap.mjs";

/** The label of a choice (the world setting's labels). */
const LABELS = { auto: "Settings.FreeMode.Auto", always: "Settings.FreeMode.Always", never: "Settings.FreeMode.Never" };
const L = key => loc(LABELS[key]);

/** Adds the field to the Grid tab of the scene's configuration window (GM only; Foundry saves it with the form). */
function onRenderSceneConfig(app, html) {
  if ( !game.user.isGM ) return;
  const root = (html instanceof HTMLElement) ? html : app.element;
  if ( !root || root.querySelector(`.${MODULE_ID}-free-mode`) ) return;
  const tab = root.querySelector('.tab[data-tab="grid"]');
  if ( !tab ) return;
  const value = app.document?.getFlag(MODULE_ID, FREE_MODE_FLAG) ?? FREE_MODE_DEFAULT;
  const esc = text => foundry.utils.escapeHTML(String(text ?? ""));
  const option = (key, label) => `<option value="${key}" ${(value === key) ? "selected" : ""}>${esc(label)}</option>`;
  const world = loc("FreeMode.SceneDefault", { choice: L(freeModeChoice(null, setting("freeModeDefault"))) });
  const group = root.ownerDocument.createElement("div");
  group.className = `form-group ${MODULE_ID}-free-mode`;
  group.innerHTML = `
    <label>${esc(loc("FreeMode.SceneField"))}</label>
    <div class="form-fields"><select name="flags.${MODULE_ID}.${FREE_MODE_FLAG}">
      ${option(FREE_MODE_DEFAULT, world)}${FREE_MODES.map(key => option(key, L(key))).join("")}</select></div>
    <p class="hint">${esc(loc("FreeMode.SceneHint"))}</p>`;
  (tab.querySelector("fieldset") ?? tab).append(group);
}

/** At `init`: the GM-side query of a trapped container opened in free mode (TRP-58). */
export function registerFreeModeInit() {
  registerFreeTrapInit();
}

export function registerFreeMode() {
  route("renderSceneConfig", "free mode field", onRenderSceneConfig);
}
