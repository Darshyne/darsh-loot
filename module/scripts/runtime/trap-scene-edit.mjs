/**
 * Lot 4 (TRP-41, TRP-42), TRP-134: « Edit the regions » and « Edit the image » from the trap window. No hand-made handles: the window
 * steps aside, the view pans to the elements, the core's layer is activated with its select tool and the first one is controlled. A
 * new trap's trigger and source share one square, its area lies under them: a click on the scene only reaches the one on top, so the
 * bar has a button for each region, which selects it (the core draws the selected one above the others). One at a time: the core
 * drags every selected region, and a grouped trap follows by itself. The GM moves or reshapes with the core's own gestures, then
 * « Done » brings the window back. Those gestures write for real, and a locked trap moves as one
 * block (lot 3b, runtime/follow.mjs): the window keeps what every element of the trap was before the edit starts, and « Cancel » (or
 * closing the window, even in the middle of an edit) writes it back (`revertScene`). A world reload in the middle of an edit keeps it.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { NO_FOLLOW } from "./follow.mjs";
import { giveUpQuickZones } from "./trap-quick-state.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { describeTrap } from "../adapter/trap-group.mjs";
import { BANNER_KEY, groupContext } from "../apps/trap-editor-group.mjs";

/** What « Cancel » writes back, per kind of element: its place and shape, nothing of its behaviors nor flags, but for the template its shape came from. */
const KEPT = {
  Region: ["shapes", "elevation", "levels"],
  Tile: ["x", "y", "width", "height", "rotation", "elevation", "levels"],
  Token: ["x", "y", "elevation", "level"],
  Wall: ["c"]
};

/** The scene documents of the trap (lot 3a's block: regions, tiles, door, token), the edited elements first. */
function groupOf(carrierDoc, edited) {
  const h = trapHandle(carrierDoc);
  const uuids = new Set(edited);
  for ( const e of (h ? describeTrap(h).elements : []) ) {
    uuids.add(e.uuid);
    if ( e.parent ) uuids.add(e.parent);
  }
  return [...uuids].map(u => fromUuidSync(u, { strict: false })).filter(doc => doc && KEPT[doc.documentName]);
}

/** The edit under way, if any: its window and how to end it (« Done », or the window closed). */
let current = null;

/** Is an edit on the scene under way on this client? */
export const sceneEditOpen = () => !!current;

/** The bar's button that selects one element, named and coloured as its part of the window. */
function selectButton({ uuid, role, label }) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.role = role;
  button.dataset.uuid = uuid;
  button.append(label);
  button.addEventListener("click", () => fromUuidSync(uuid, { strict: false })?.object?.control({ releaseOthers: true }));
  return button;
}

/**
 * TRP-194: « Group » / « Ungroup » on the bar: the state in words, then the button that says what a click does, written at once like
 * the window's own. Empty when there is nothing to group, or nothing to ungroup (a chest, a door: TRP-175).
 */
function groupTool(app) {
  const box = document.createElement("span");
  box.className = "dlo-scene-edit-group";
  const draw = () => {
    const { lockable, linked, lockTip } = groupContext(app);
    box.replaceChildren();
    box.hidden = !lockable;
    if ( !lockable ) return;
    const state = document.createElement("span"), button = document.createElement("button");
    state.append(loc(linked ? "TrapEditor.Lock.StateLinked" : "TrapEditor.Lock.StateFree"));
    button.type = "button";
    button.dataset.tooltip = lockTip;
    button.innerHTML = `<i class="fa-solid ${linked ? "fa-object-ungroup" : "fa-object-group"}" inert></i> `;
    button.append(loc(linked ? "TrapEditor.Lock.UnlockShort" : "TrapEditor.Lock.LockShort"));
    button.addEventListener("click", async () => {
      button.disabled = true;
      await app.actions.lock?.(!linked);
      draw();
    });
    box.append(state, button);
  };
  draw();
  return box;
}

/** The bar shown on the scene while the GM edits (main-page UI, outside any window). Resolves true on « Done », false if stopped. */
function doneBar(app, elements) {
  return new Promise(resolve => {
    const bar = document.createElement("div");
    bar.className = "dlo-loot dlo-scene-edit-bar";
    const text = document.createElement("span");
    text.textContent = loc("TrapEditor.SceneEdit.Prompt");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dlo-scene-edit-done";
    button.innerHTML = `<i class="fa-solid fa-check" inert></i> `;
    button.append(loc("TrapEditor.SceneEdit.Done"));
    const finish = done => { bar.remove(); current = null; resolve(done); };
    button.addEventListener("click", () => finish(true));
    bar.append(text, ...((elements.length > 1) ? elements.map(selectButton) : []), groupTool(app), button);
    document.body.append(bar);
    current = { app, finish };
  });
}

/** The trap window closes in the middle of an edit: the bar goes, the edit ends (the window then puts the elements back). */
export function stopSceneEdit(app) {
  if ( current?.app === app ) current.finish(false);
}

/** The middle of what these documents cover on the scene. */
function middleOf(docs) {
  const boxes = docs.map(d => d.object.bounds);
  const left = Math.min(...boxes.map(b => b.x)), top = Math.min(...boxes.map(b => b.y));
  return { x: (left + Math.max(...boxes.map(b => b.x + b.width))) / 2, y: (top + Math.max(...boxes.map(b => b.y + b.height))) / 2 };
}

/**
 * Edits the trap's regions, or its image, on the scene.
 * @param {foundry.abstract.Document} carrierDoc  the trap's carrier (behavior, wall, token)
 * @param {{ uuid: string, role: string, label: string }[]} elements  regions, or one tile, of the scene shown; the first is selected
 * @param {ApplicationV2} app  the trap window (minimized meanwhile)
 * @param {function(Map<string, object>)} keep  given, before anything moves, what each element of the trap was (UUID → `toObject()`)
 * @returns {Promise<boolean>} true when the GM clicked « Done », false when it could not be edited or the window was closed
 */
export async function editOnScene(carrierDoc, elements, app, keep) {
  const shown = elements.map(e => ({ ...e, doc: fromUuidSync(e.uuid, { strict: false }) }))
    .filter(e => ["Region", "Tile"].includes(e.doc?.documentName) && (e.doc.parent === canvas.scene) && e.doc.object);
  if ( !shown.length ) {
    ui.notifications.warn(loc("TrapEditor.Element.OtherScene"));
    return false;
  }
  const docs = shown.map(e => e.doc);
  if ( current ) current.finish(false);
  giveUpQuickZones();
  keep(new Map(groupOf(carrierDoc, docs.map(d => d.uuid)).map(d => [d.uuid, d.toObject()])));
  await app.minimize();
  const previous = canvas.activeLayer;
  const layer = (docs[0].documentName === "Tile") ? canvas.tiles : canvas.regions;
  layer.activate({ tool: "select" });
  await canvas.animatePan(middleOf(docs));
  docs[0].object?.control({ releaseOthers: true });
  const done = await doneBar(app, shown);
  for ( const doc of docs ) doc.object?.release();
  previous?.activate();   // back to the layer the GM was on (the tokens, usually)
  if ( done && app.rendered ) await app.maximize();
  return done && app.rendered;
}

/** The banner's image (lot 4c, TRP-93): its tile gets its former image back, unless it changed again since the window set it. */
async function putBackImage(uuid, { src, set }) {
  const tile = fromUuidSync(uuid, { strict: false });
  if ( !tile || (tile.texture.src !== set) || (src === set) ) return;
  try { await tile.update({ "texture.src": src }, { ...NO_FOLLOW }); }
  catch(err) { log.warn("trap editor: could not put back the image of", uuid, err.message); }
}

/**
 * « Cancel » after an edit on the scene: each edited element gets back its place and shape (without the lot 3b follow).
 * @param {Map<string, object>} snapshots  UUID → what the element was before its first edit
 */
export async function revertScene(snapshots) {
  for ( const [uuid, before] of snapshots ) {
    if ( uuid.startsWith(BANNER_KEY) ) { await putBackImage(uuid.slice(BANNER_KEY.length), before); continue; }
    const doc = fromUuidSync(uuid, { strict: false });
    if ( !doc ) continue;
    const now = doc.toObject();
    const changes = {};
    for ( const key of KEPT[doc.documentName] ?? [] ) {
      if ( (key in before) && (JSON.stringify(now[key]) !== JSON.stringify(before[key])) ) changes[key] = before[key];
    }
    const made = `flags.${MODULE_ID}.layout`, former = foundry.utils.getProperty(before, made) ?? null;   // TRP-193
    if ( JSON.stringify(foundry.utils.getProperty(now, made) ?? null) !== JSON.stringify(former) ) changes[made] = former;
    if ( !Object.keys(changes).length ) continue;
    try { await doc.update(changes, { ...NO_FOLLOW }); }
    catch(err) { log.warn("trap editor: could not put back", uuid, err.message); }
  }
}
