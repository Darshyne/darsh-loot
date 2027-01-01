/**
 * « Pick on the map » (0.17.0, SPEC §3.12): the GM points at a region, a tile, a door, a light or a token with a click instead of
 * copying a UUID.
 *
 * - `pickOnMap`: used by the trap window (lot 4, runtime/trap-editor.mjs) and by a mechanism's window; `addPickButtons` puts a
 *   button beside a field of a behavior's window (a mechanism's tile).
 * - During the choice, the window is minimised; a left click takes the smallest region (of the viewed level) or tile under the mouse,
 *   a right click or Escape gives up. The listeners are in capture on `window`: the click reaches neither the engine's mouse, nor PIXI, nor the tools.
 */
import { loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { giveUpQuickZones } from "./trap-quick-state.mjs";
import { MECHANISM_ZONE } from "../adapter/zone-behaviors.mjs";
import { tokensAt, seen, regionUnder } from "../adapter/under.mjs";
import { pointSegmentDistance } from "../core/hidden.mjs";

/** Ends the choice waiting on this client with no answer; null: none is waiting. */
let giveUp = null;

/** Another gesture takes the mouse: the choice waiting is given up. */
export const giveUpPick = () => giveUp?.();

/** The fields that designate a place, by behaviour type: field name → accepted document types. */
const PICKS = {
  // Step 13: the tile that shows the lever (the targets of its actions have their own buttons, apps/mechanism-config.mjs).
  [MECHANISM_ZONE]: { "system.tile": ["Tile"] }
};

/** The area of a region or a tile, to prefer the smallest (the plate rather than the room that holds it). */
const area = doc => ((doc.documentName === "Tile") ? (doc.width * doc.height) : (doc.bounds.width * doc.bounds.height));

/** A door, a light, a token under this point (step 13: targets of a mechanism's actions), or null. */
function objectAt(point, types) {
  const scene = canvas.scene;
  const near = 0.4 * scene.grid.size;
  if ( types.includes("Wall") ) {
    let best = null, bestD = near;
    for ( const wall of scene.walls ) {
      if ( !(Number(wall.door) > 0) ) continue;
      const [ax, ay, bx, by] = wall.c;
      const d = pointSegmentDistance(point, { x: ax, y: ay }, { x: bx, y: by });
      if ( d < bestD ) { best = wall; bestD = d; }
    }
    if ( best ) return best;
  }
  if ( types.includes("AmbientLight") ) {
    const light = scene.lights.find(l => Math.hypot(l.x - point.x, l.y - point.y) <= near);
    if ( light ) return light;
  }
  if ( types.includes("Token") ) {
    const token = tokensAt(point, () => true)[0];   // the GM's own tool: every token, the one drawn on top
    if ( token ) return token.document;
  }
  return null;
}

/** What is under this point of the viewed scene, among these types: a door, a light, a token; otherwise the smallest region of the viewed level or tile. */
function placeAt(point, types) {
  const scene = canvas.scene;
  const object = objectAt(point, types);
  if ( object ) return object;
  const found = [];
  if ( types.includes("Region") ) {
    for ( const region of scene.regions ) if ( regionUnder(region, point, { sight: false }) ) found.push(region);
  }
  if ( types.includes("Tile") ) {
    for ( const tile of scene.tiles ) {
      const viewed = !canvas.level || !tile.levels?.size || tile.levels.has(canvas.level.id);
      if ( viewed && tile.object?.bounds?.contains(point.x, point.y) ) found.push(tile);
    }
  }
  return found.sort((a, b) => area(a) - area(b))[0] ?? null;
}

/**
 * Waits for one click on the map (listeners in capture on `window`): the left click's canvas point goes to `choose`, whose answer
 * resolves the promise; a right click or Escape gives up (null). The window `app` steps aside meanwhile.
 * @param {string} prompt          lang key (after `DLO.`) of the notification that says what to click
 * @param {Application|null} app
 * @param {Function} choose        point → answer
 * @param {{ stay?: boolean }} [options]   `stay`: the notification and a crosshair stay until it is over, and a click whose answer is null
 *   does not end it (TRP-172)
 */
function awaitMapClick(prompt, app, choose, { stay=false }={}) {
  giveUp?.();   // one choice at a time
  giveUpQuickZones();
  return new Promise(resolve => {
    const view = canvas.app.view;
    app?.minimize?.();
    const notice = ui.notifications.info(loc(prompt), { permanent: stay });
    if ( stay ) view.classList.add("dlo-picking");
    // On `window`, in capture: before the document's listeners (the engine's mouse, ours), which would take the click for themselves.
    const done = answer => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("contextmenu", block, true);
      window.removeEventListener("keydown", onKey, true);
      giveUp = null;
      if ( stay ) { view.classList.remove("dlo-picking"); notice?.remove?.(); }
      app?.maximize?.();
      resolve(answer);
    };
    giveUp = () => done(null);
    const block = event => {
      if ( event.target !== view ) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onDown = event => {
      if ( event.target !== view ) return;
      block(event);
      if ( event.button !== 0 ) return done(null);
      const answer = choose(canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY })) ?? null;
      if ( (answer !== null) || !stay ) done(answer);
    };
    const onKey = event => {
      if ( event.key !== "Escape" ) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      done(null);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("contextmenu", block, true);
    window.addEventListener("keydown", onKey, true);
  });
}

/**
 * Waits for a click on the map: resolves to the UUID of what was picked, or null when the GM gives up.
 * @param {string[]} types       "Region", "Tile"
 * @param {Application} [app]    the window to minimise while picking
 */
export function pickOnMap(types, app=null) {
  if ( !canvas.ready ) return Promise.resolve(null);
  const prompt = types.includes("Wall") ? "Pick.PromptDoor" : types.includes("AmbientLight") ? "Pick.PromptLight"
    : types.includes("Token") ? "Pick.PromptTrap" : types.includes("Tile") ? "Pick.PromptTile" : "Pick.PromptRegion";
  return awaitMapClick(prompt, app, point => {
    const place = placeAt(point, types);
    if ( !place ) ui.notifications.warn(loc("Pick.Nothing"));
    return place?.uuid ?? null;
  });
}

/**
 * Lot 5b (TRP-46): waits for a click on a square of the viewed scene and gives its canvas point, or null (right click, Escape).
 * @param {string} prompt   lang key (after `DLO.`) of the notification
 * @param {{ stay?: boolean }} [options]   `stay`: the notification and a crosshair stay as long as the choice
 * @param {string} [options.outside]   lang key of what is said of a click outside the scene, which is then no answer
 * @returns {Promise<{x: number, y: number}|null>}
 */
export function pickPoint(prompt, { outside, ...options }={}) {
  if ( !canvas.ready ) return Promise.resolve(null);
  return awaitMapClick(prompt, null, point => {
    if ( outside && !canvas.dimensions.rect.contains(point.x, point.y) ) { ui.notifications.warn(loc(outside)); return null; }
    return { x: Math.round(point.x), y: Math.round(point.y) };
  }, options);
}

/**
 * TRP-172: waits for a click on a creature of the viewed scene. A click beside one says so and goes on waiting; a right click, Escape or
 * another scene gives up (null).
 * @param {string} prompt   lang key (after `DLO.`) of the notification, up as long as the choice
 * @param {(t: Token) => boolean} keep
 * @returns {Promise<Token|null>}
 */
export function pickCreature(prompt, keep) {
  if ( !canvas.ready ) return Promise.resolve(null);
  return awaitMapClick(prompt, null, point => {
    const token = tokensAt(point, t => seen(t) && keep(t))[0] ?? null;
    if ( !token ) ui.notifications.warn(loc("Pick.NoCreature"));
    return token;
  }, { stay: true });
}

/** Is a choice on the map waiting on this client (read by the scenarios)? */
export const pickOpen = () => !!giveUp;

/**
 * Adds a « Choisir sur la carte » button beside each of these form fields. The field receives the chosen UUID (a core
 * `document-tags` field or a text field) and a `change` event.
 */
export function addPickButtons(root, picks, app) {
  for ( const [name, types] of Object.entries(picks) ) {
    const input = root.querySelector(`[name="${name}"]`);
    if ( !input || input.parentElement?.querySelector(`.dlo-pick[data-for="${name}"]`) ) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dlo-pick icon";
    button.dataset.for = name;
    button.dataset.tooltip = loc("Pick.Button");
    button.setAttribute("aria-label", button.dataset.tooltip);
    button.innerHTML = `<i class="fa-solid fa-crosshairs" inert></i>`;
    button.addEventListener("click", async event => {
      event.preventDefault();
      const uuid = await pickOnMap(types, app);
      if ( !uuid ) return;
      try { input.value = uuid; }
      catch(err) { log.warn("pick:", err.message); return; }
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    input.after(button);
  }
}

/**
 * A region behavior's window, at the GM's: the pick buttons of its fields (a mechanism's tile).
 */
function onRenderBehaviorConfig(app, html) {
  if ( !game.user.isGM ) return;
  const picks = PICKS[app.document?.type];
  if ( !picks ) return;
  const root = (html instanceof HTMLElement) ? html : app.element;
  if ( !root ) return;
  addPickButtons(root, picks, app);
}

export function registerPick() {
  route("renderRegionBehaviorConfig", "pick on the map", onRenderBehaviorConfig);
  route("canvasTearDown", "pick on the map: the scene is left", () => giveUp?.());
}
