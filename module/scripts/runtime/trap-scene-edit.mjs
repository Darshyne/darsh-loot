/**
 * Lot 4 (TRP-41, TRP-42, TRP-63): « Edit on the scene » from the trap window. No hand-made handles: the window steps aside, the view
 * pans to the element, the core's layer is activated with its select tool and the element is controlled; the GM moves or reshapes it
 * with the core's own gestures, then « Done » brings the window back. Those gestures write for real, and a locked trap moves as one
 * block (lot 3b, runtime/follow.mjs): the window keeps what every element of the trap was before the edit starts, and « Cancel » (or
 * closing the window, even in the middle of an edit) writes it back (`revertScene`). A world reload in the middle of an edit keeps it.
 */
import { loc, log } from "../shared.mjs";
import { NO_FOLLOW } from "./follow.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { describeTrap } from "../adapter/trap-group.mjs";
import { BANNER_KEY } from "../apps/trap-editor-group.mjs";

/** What « Cancel » writes back, per kind of element: its place and shape, nothing of its behaviors or flags. */
const KEPT = {
  Region: ["shapes", "elevation", "levels"],
  Tile: ["x", "y", "width", "height", "rotation", "elevation", "levels"],
  Token: ["x", "y", "elevation", "level"],
  Wall: ["c"]
};

/** The scene documents of the trap (lot 3a's block: regions, tiles, door, token), the edited element first. */
function groupOf(carrierDoc, uuid) {
  const h = trapHandle(carrierDoc);
  const uuids = new Set([uuid]);
  for ( const e of (h ? describeTrap(h).elements : []) ) {
    uuids.add(e.uuid);
    if ( e.parent ) uuids.add(e.parent);
  }
  return [...uuids].map(u => fromUuidSync(u, { strict: false })).filter(doc => doc && KEPT[doc.documentName]);
}

/** The edit under way, if any: its window and how to end it (« Done », or the window closed). */
let current = null;

/** The bar shown on the scene while the GM edits (main-page UI, outside any window). Resolves true on « Done », false if stopped. */
function doneBar(app) {
  return new Promise(resolve => {
    const bar = document.createElement("div");
    bar.className = "dlo-loot dlo-scene-edit-bar";
    const text = document.createElement("span");
    text.textContent = loc("TrapEditor.SceneEdit.Prompt");
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = `<i class="fa-solid fa-check" inert></i> `;
    button.append(loc("TrapEditor.SceneEdit.Done"));
    const finish = done => { bar.remove(); current = null; resolve(done); };
    button.addEventListener("click", () => finish(true));
    bar.append(text, button);
    document.body.append(bar);
    current = { app, finish };
  });
}

/** The trap window closes in the middle of an edit: the bar goes, the edit ends (the window then puts the elements back). */
export function stopSceneEdit(app) {
  if ( current?.app === app ) current.finish(false);
}

/**
 * Edits one element of the trap on the scene.
 * @param {foundry.abstract.Document} carrierDoc  the trap's carrier (behavior, wall, token)
 * @param {string} uuid  a region or a tile of the scene shown
 * @param {ApplicationV2} app  the trap window (minimized meanwhile)
 * @param {function(Map<string, object>)} keep  given, before anything moves, what each element of the trap was (UUID → `toObject()`)
 * @returns {Promise<boolean>} true when the GM clicked « Done », false when it could not be edited or the window was closed
 */
export async function editOnScene(carrierDoc, uuid, app, keep) {
  const doc = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  if ( !doc?.object || !["Region", "Tile"].includes(doc.documentName) ) return false;
  if ( doc.parent !== canvas.scene ) {
    ui.notifications.warn(loc("TrapEditor.Element.OtherScene"));
    return false;
  }
  if ( current ) current.finish(false);
  keep(new Map(groupOf(carrierDoc, uuid).map(d => [d.uuid, d.toObject()])));
  await app.minimize();
  const previous = canvas.activeLayer;
  const layer = (doc.documentName === "Tile") ? canvas.tiles : canvas.regions;
  layer.activate((doc.documentName === "Region") ? { tool: "select" } : {});
  const { x, y, width, height } = doc.object.bounds;
  await canvas.animatePan({ x: x + (width / 2), y: y + (height / 2) });
  doc.object.control({ releaseOthers: true });
  const done = await doneBar(app);
  doc.object?.release();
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
 * « Cancel » after « Edit on the scene »: each edited element gets back its place and shape (without the lot 3b follow).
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
    if ( !Object.keys(changes).length ) continue;
    try { await doc.update(changes, { ...NO_FOLLOW }); }
    catch(err) { log.warn("trap editor: could not put back", uuid, err.message); }
  }
}
