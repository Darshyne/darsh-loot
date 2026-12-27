/**
 * TRP-133, TRP-134 (owner, 2026-12-26): the row of buttons at the top of the advanced view — « Group / Ungroup the elements », « Edit
 * the regions », « Edit the image » — in place of the buttons each part carried. What each one acts on is read from the window's draft;
 * one with nothing to act on is greyed, the reason in its tooltip. The gestures themselves are `actions` (runtime/trap-scene-edit.mjs).
 */
import { loc } from "../shared.mjs";
import { sourceTile } from "../adapter/trap-origin.mjs";
import { word } from "./trap-editor-words.mjs";
import { drawPart, layChosen, resyncArea, zonesMissing } from "./trap-editor-area.mjs";

/** The name of each part, as on its card. */
const PARTS = Object.freeze({ trigger: "TrapEditor.Card.Trigger", origin: "TrapEditor.Card.Origin", area: "TrapEditor.Card.Area" });

const placed = uuid => (uuid ? fromUuidSync(uuid, { strict: false }) : null);

/**
 * The trap's regions as the draft names them, in the order of events, and its origin's image. A region with two parts (« The square
 * alone », a hazard's area) is listed once. A chest's own region is the chest, a trap token's squares are the token: neither is listed.
 * @param {{ carrier: object, draft: object }} app
 * @returns {{ regions: { doc: RegionDocument, roles: string[] }[], image: TileDocument|null }}
 */
export function sceneElements({ carrier, draft }) {
  const zone = carrier.kind === "zone";
  const own = zone ? carrier.doc.region : null;
  const origin = placed(draft.source.uuid);
  const parts = [["trigger", (draft.variant === "hazard") ? null : (placed(draft.triggerRegion) ?? own)], ["origin", origin],
    ["area", zone ? own : placed(draft.effectRegion)]];
  const regions = new Map();
  for ( const [role, doc] of parts ) {
    if ( doc?.documentName !== "Region" ) continue;
    if ( regions.has(doc) ) regions.get(doc).roles.push(role);
    else regions.set(doc, { doc, roles: [role] });
  }
  return { regions: [...regions.values()], image: sourceTile(origin) };
}

/** Why these elements cannot be edited on the scene now, as a lang key, or null: none, or none of them on the scene shown. */
function refusal(docs, none) {
  if ( !docs.length ) return none;
  return docs.some(d => (d.parent === canvas.scene) && d.object) ? null : "TrapEditor.Element.OtherScene";
}

/**
 * The two scene buttons of the row, or null for a prototype (a model: nothing of it is on a scene). A hazard has no image of its own
 * (TRP-138), a trap token is its own image (TRP-156): its button is there only for one converted from a trap that had one.
 * @returns {{ regions: { locked: boolean, tip: string }, image: { locked: boolean, tip: string }|null }|null}
 */
export function sceneToolsContext(app) {
  if ( app.carrier.kind === "prototype" ) return null;
  const { regions, image } = sceneElements(app);
  const button = (reason, tip) => ({ locked: !!reason, tip: reason ? loc(reason) : tip });
  return {
    regions: button(refusal(regions.map(r => r.doc), "TrapEditor.SceneEdit.NoRegion"), app.draft.effectOn ? loc("TrapToken.RegionsTip") : word(app.draft, "regionsTip")),
    image: (!image && ((app.draft.variant === "hazard") || app.draft.effectOn)) ? null
      : button(refusal(image ? [image] : [], "TrapEditor.SceneEdit.NoImage"), loc("TrapEditor.SceneEdit.ImageTip"))
  };
}

/** The core's gestures, then « Done »; what the trap's elements were is kept for « Cancel » (TRP-95). */
async function edit(app, elements) {
  const keep = before => { for ( const [key, data] of before ) if ( !app.sceneSnapshots.has(key) ) app.sceneSnapshots.set(key, data); };
  const shapes = role => JSON.stringify(sceneElements(app).regions.find(r => r.roles.includes(role))?.doc.toObject().shapes ?? null);
  const before = { area: shapes("area"), trigger: shapes("trigger") };
  const edited = await app.actions.editOnScene?.(elements, app, keep);
  resyncArea(app, { areaEdited: shapes("area") !== before.area, triggerEdited: shapes("trigger") !== before.trigger });   // a hand edit ends the layout the area was made with (TRP-140)
  if ( edited ) app.render();
}

function onEditRegions() {
  const { regions } = sceneElements(this);
  return edit(this, regions.map(({ doc, roles }) => ({ uuid: doc.uuid, role: roles[0], label: roles.map(r => loc(PARTS[r])).join(" · ") })));
}

function onEditImage() {
  const { image } = sceneElements(this);
  return image ? edit(this, [{ uuid: image.uuid, role: "origin", label: "" }]) : null;
}

/** TRP-193: « Edit the region » of one part, from its block: that region alone (a template not saved yet is laid first), or a first one drawn. */
async function onZoneByHand(event, target) {
  const { part } = target.dataset, role = (part === "trigger") ? "trigger" : "area";
  if ( zonesMissing(this).includes(part) ) return drawPart(this, part);
  target.disabled = true;   // a second click while the template is laid would lay it twice
  try {
    if ( await layChosen(this, part) ) await edit(this, [{ uuid: this.actions.areaInfo(part).region, role, label: loc(PARTS[role]) }]);
  } finally { target.disabled = false; }
}

/** The actions of this part, merged into the window's `DEFAULT_OPTIONS.actions` (called with the window as `this`). */
export const SCENE_ACTIONS = { editRegions: onEditRegions, editImage: onEditImage, zoneByHand: onZoneByHand };
