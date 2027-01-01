/**
 * Lot 4b (TRP-76 to TRP-82): the « Area hit » block of the trap window's simple view — one-click layouts drawn as small grids with a
 * legend, « Rotate » and « Length ». The window's side only: the choice lives on the window (`app.area`), the scene side (where a
 * layout starts, the local preview, the writes on « Save ») comes in through `app.actions` (runtime/trap-area.mjs). Kept apart so that
 * apps/trap-editor.mjs stays small.
 *
 * TRP-156: a trap token has the same block twice, for its trigger and for its effect area. The effect's choice lives on the window, the
 * trigger's on `app.triggerZone`, with the same three fields; every function takes the part (« effect » by default).
 */
import { loc } from "../shared.mjs";
import { layoutThumb, layoutRule, rotationsFor, clampLength, LAYOUT_LENGTHS, gridKind } from "../core/trap-layouts.mjs";
import { setDraftValue } from "../core/trap-draft.mjs";
import { partField } from "../core/trap-token.mjs";
import { ATTACK_AREA } from "../core/trap-attack-area.mjs";

/** Label key of each layout (written out, for the translation tests); a hex grid has its own words for the sizes. */
export const LAYOUT_LABELS = {
  single: "TrapArea.Layout.single", area3: "TrapArea.Layout.area3", area5: "TrapArea.Layout.area5", cross: "TrapArea.Layout.cross",
  ring: "TrapArea.Layout.ring", pit: "TrapArea.Layout.pit", line: "TrapArea.Layout.line", corridor: "TrapArea.Layout.corridor",
  cone: "TrapArea.Layout.cone", custom: "TrapArea.Layout.custom", opener: "TrapArea.Layout.opener",
  tile: "TrapArea.Layout.tile", openerAround: "TrapArea.Layout.openerAround", front: "TrapArea.Layout.front", frontCone: "TrapArea.Layout.frontCone",
  attack: "TrapAttack.Layout", sides: "TrapArea.Layout.sides", around3: "TrapArea.Layout.around3", around5: "TrapArea.Layout.around5"
};
const HEX_LABELS = { single: "TrapArea.Hex.single", area3: "TrapArea.Hex.area3", area5: "TrapArea.Hex.area5",
  around3: "TrapArea.Hex.around3", around5: "TrapArea.Hex.around5" };
/**
 * TRP-169: a trap token's two questions, « Goes off » and « Hits », each a sentence to finish. The ready-made shapes come under them:
 * they are ways to draw the zone. In display order: `[layout, icon, label, hint]`; « custom » is the drawn zone.
 */
const TOKEN_CHOICES = {
  trigger: [["single", "fa-solid fa-square", "TrapToken.When.cells", "TrapToken.When.cellsHint"],
    ["custom", "fa-solid fa-draw-polygon", "TrapToken.When.zone", "TrapToken.When.zoneHint"]],
  effect: [["opener", "fa-solid fa-person-falling-burst", "TrapToken.Hits.opener", "TrapToken.Hits.openerHint"],
    ["single", "fa-solid fa-square", "TrapToken.Hits.cells", "TrapToken.Hits.cellsHint"],
    ["custom", "fa-solid fa-draw-polygon", "TrapToken.Hits.zone", "TrapToken.Hits.zoneHint"],
    [ATTACK_AREA, "fa-solid fa-bolt", "TrapToken.Hits.attack", "TrapToken.Hits.attackHint"]]
};
/** What stands for a layout with no squares to draw. */
const ICONS = { custom: "fa-solid fa-pen-ruler" };
export const LENGTH_UNITS = { line: "TrapArea.Length.line", corridor: "TrapArea.Length.corridor", cone: "TrapArea.Length.cone",
  front: "TrapArea.Length.front", frontCone: "TrapArea.Length.frontCone" };
const OBJECTS = { container: { front: "TrapArea.Object.container.front", around: "TrapArea.Object.container.around" },
  door: { front: "TrapArea.Object.door.front", around: "TrapArea.Object.door.around" } };
const BLOCKED = { trigger: "TrapArea.Blocked.trigger", scene: "TrapArea.Blocked.scene", shared: "TrapArea.Blocked.shared" };

/** Where a part's choice lives: `{ areaInfo, area, areaStart, zoneWanted }` (the last: « in the drawn zone » answered, no zone yet, TRP-189). */
const zoneOf = (app, part) => ((part === "trigger") ? (app.triggerZone ?? {}) : app);
/** The rotations « Rotate » goes through for this layout (TRP-192: one per square around the token for « a single tile »). */
const turnsOf = (info, id) => rotationsFor(id, info.rotations, info.footprint);
/** What a layout writes for this carrier (a trap token's « square alone » writes no region). */
const ruleOf = (info, id) => info.layouts.find(l => l.id === id)?.rule ?? layoutRule(id);

/** Is « in the drawn zone » this part's answer: a region, a template not saved yet, or the answer alone (TRP-189)? */
const isZone = zone => !!zone.zoneWanted || (zone.area ? (ruleOf(zone.areaInfo, zone.area.id) === "region") : !!zone.areaInfo?.region);

/** TRP-189: the parts answered « in the drawn zone » with neither a region nor a template: « Save » is refused. */
export const zonesMissing = app => ["trigger", "effect"].filter(part => zoneOf(app, part).zoneWanted);

/** Reads what the block may show; the layout the trap has now is the starting choice. */
function readZone(app, part) {
  const zone = zoneOf(app, part);
  zone.areaInfo = app.actions.areaInfo?.(part) ?? null;
  zone.area = zone.areaInfo?.current ? { ...zone.areaInfo.current } : null;
  zone.areaStart = JSON.stringify(zone.area);
  zone.zoneWanted = false;
}

export function initArea(app) {
  readZone(app, "effect");
  app.triggerZone = {};
  if ( app.areaInfo?.carrier === "trapToken" ) readZone(app, "trigger");
}

/** The layout chosen, if it differs from the one the trap had when the window opened (what « Save » writes). */
export function areaChanged(app, part="effect") {
  const zone = zoneOf(app, part);
  return (zone.area && (JSON.stringify(zone.area) !== zone.areaStart)) ? { ...zone.area } : null;
}

/** One thumbnail: its label (with its length and the object's name), its small grid, chosen or not. */
function thumbContext(app, layout, zone) {
  const info = zone.areaInfo;
  const chosen = zone.area?.id === layout.id;
  const length = chosen ? zone.area.length : layout.length?.default;
  const rotation = chosen ? zone.area.rotation : info.rotations[0];
  const objects = OBJECTS[info.carrier];
  const obj = objects ? loc(layout.id.startsWith("around") ? objects.around : objects.front) : "";
  const key = ((gridKind(app.carrier.scene?.grid.type) === "hex") && HEX_LABELS[layout.id]) || LAYOUT_LABELS[layout.id];
  const icon = ICONS[layout.id];
  const thumb = layoutThumb(layout.id, { carrier: info.carrier, rotation, length }, (layout.id === "tile") ? info.footprint : undefined);
  const size = thumb ? Math.max(5, Math.min(11, Math.floor(70 / Math.max(thumb.cols, thumb.cells.length / thumb.cols)))) : 0;
  return { id: layout.id, chosen, disabled: !!info.blocked && (layout.rule === "region"), label: loc(key, { n: length ?? "", obj }), thumb, size, icon: thumb ? "" : icon };
}

/** TRP-169: the answers of one part of a trap token. */
function choicesContext(part, zone) {
  const drawn = isZone(zone);
  return TOKEN_CHOICES[part].filter(([id]) => zone.areaInfo.layouts.some(l => l.id === id)).map(([id, icon, label, hint]) => ({
    id, icon, label: loc(label), hint: loc(hint),
    chosen: (id === "custom") ? drawn : (!drawn && (zone.area?.id === id)) }));
}

/** TRP-157, TRP-165: what the block says of the attack's own area, when it is chosen: its hint, « Aim » for a line or a cone. */
function attackContext(app) {
  if ( app.area?.id !== ATTACK_AREA ) return null;
  const { found, directional } = app.actions.attackArea?.(app.draft) ?? {};
  return { hint: loc(found ? "TrapAttack.Hint" : "TrapAttack.NoArea"), directional: !!directional, fixed: app.draft.direction !== null,
    aim: (app.draft.direction === null) ? "triggerer" : "fixed", aims: { triggerer: loc("TrapAttack.Aim.triggerer"), fixed: loc("TrapAttack.Aim.fixed") } };
}

/**
 * « Orient the shot… » (TRP-165): the window steps aside while the GM aims on the scene; the direction is kept in the draft, written on
 * « Save ». Given up, nothing changes: the block shows again what it had.
 */
export async function orientShot(app) {
  await app.minimize();
  const direction = await app.actions.orient?.(app.draft) ?? null;
  if ( !app.rendered ) return;
  await app.maximize();
  if ( direction !== null ) app.draft = setDraftValue(app.draft, "direction", direction);
  refresh(app);
}

/** « Aim » chosen: a fixed direction is given at once, on the scene; « whoever sets it off » removes the one it had. */
export function setAim(app, value) {
  if ( value === "fixed" ) return orientShot(app);
  app.draft = setDraftValue(app.draft, "direction", null);
  refresh(app);
}

/** TRP-193: « Edit the region » of a trap token's part, or « Draw the region » when its drawn zone has none yet; greyed for any other answer. */
function byHandContext(zone) {
  const on = isZone(zone) && !zone.areaInfo.blocked, draw = on && !!zone.zoneWanted;
  return { off: !on, missing: draw, label: loc(draw ? "TrapToken.Zone.Draw" : "TrapToken.Zone.Edit"),
    tip: loc(!on ? "TrapToken.Zone.OffTip" : draw ? "TrapToken.Zone.DrawTip" : "TrapToken.Zone.EditTip") };
}

/** The block's context, or null when the carrier has none (a prototype token: no scene). */
export function areaContext(app, part="effect") {
  const zone = zoneOf(app, part), info = zone.areaInfo;
  if ( !info ) return null;
  const id = zone.area?.id;
  const token = info.carrier === "trapToken";
  const chosen = info.layouts.find(l => l.id === id);
  return {
    part, token,
    legend: loc(!token ? "TrapArea.Legend" : (part === "trigger") ? "TrapToken.When.Legend" : "TrapToken.Hits.Legend"),
    choices: token ? choicesContext(part, zone) : null,
    tools: token || (info.layouts.length > 0),
    byHand: token ? byHandContext(zone) : null,
    blocked: info.blocked ? loc(BLOCKED[info.blocked]) : "",
    layouts: info.layouts.filter(l => !token || (l.rule === "region")).map(l => thumbContext(app, l, zone)),
    canRotate: !!chosen?.rotates && (turnsOf(info, id).length > 1),
    length: chosen?.length ? { value: zone.area.length, min: chosen.length.min, max: chosen.length.max, unit: loc(LENGTH_UNITS[id]) } : null,
    aroundHint: id === "openerAround",
    // A region counts a creature by its centre; « the opener and their neighbours » counts the squares stood on (its own hint).
    centreHint: chosen?.rule === "region",
    opener: ["container", "door"].includes(info.carrier),
    attack: (part === "effect") ? attackContext(app) : null
  };
}

/** Lot 4d: the area as « Export » carries it — the layout shown, « custom » for an area not made by a layout, null without the block. */
export function exportedArea(app) {
  if ( !app.areaInfo ) return null;
  return (app.area && (app.area.id !== ATTACK_AREA)) ? { ...app.area } : "custom";   // the attack's own area is not carried (TRP-157)
}

/**
 * The preview on the scene (the GM's client only) exists only for a layout chosen in this window and not saved yet — what « Save »
 * would write (owner, 2026-12-26: nothing shows on the scene that the GM did not just ask for). Back on the layout the trap had when
 * the window opened, or with none chosen, nothing is drawn.
 */
function showChoice(app) {
  app.actions.preview?.(app.draft, areaChanged(app), areaChanged(app, "trigger"));
}

/** Lot 4d, option A: a file's layout (already checked against this window) taken as if its thumbnail was clicked; « Save » draws it. */
export function importedArea(app, area) {
  app.area = { ...area };
  app.zoneWanted = false;
  showChoice(app);
}

/** Shows the choice on the scene and redraws the simple view. */
function refresh(app) {
  showChoice(app);
  app.render({ parts: ["simple"] });
}

/**
 * After the trap's regions were edited by hand on the scene (TRP-140): the layout is read again from what the scene holds now. A
 * trigger or an effect area reshaped by hand no longer « has » the layout it was made with: the window stops naming it, shows nothing
 * of it and « Save » writes nothing of it. A layout chosen in this window and not saved yet stays, its preview following the trigger —
 * unless the effect area itself was edited by hand: the hand edit wins.
 */
export function resyncArea(app, { areaEdited=false, triggerEdited=false }={}) {
  if ( !app.areaInfo ) return;
  if ( app.triggerZone.areaInfo && (triggerEdited || !areaChanged(app, "trigger")) ) readZone(app, "trigger");
  if ( areaEdited || !areaChanged(app) ) readZone(app, "effect");
  showChoice(app);
}

/**
 * A thumbnail clicked. « Other shape » opens the advanced view on the effect area card; « only the opener » and « the opener and
 * their neighbours » set the draft's effect mode and clear its effect area (TRP-82); any other layout is shown, written on « Save ».
 */
export function chooseLayout(app, id, part="effect") {
  const zone = zoneOf(app, part), info = zone.areaInfo;
  if ( !info || (info.blocked && (layoutRule(id) === "region") && (ruleOf(info, id) === "region")) ) return;
  if ( info.carrier === "trapToken" ) return chooseTokenLayout(app, id, part);
  if ( layoutRule(id) === "custom" ) {
    app.changeTab("advanced", "view");
    app.element.querySelector('fieldset[data-card="area"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const keep = app.area?.id === id;
  app.area = { id, rotation: keep ? app.area.rotation : info.rotations[0], length: keep ? app.area.length : (LAYOUT_LENGTHS[id]?.default ?? null) };
  if ( layoutRule(id) !== "region" ) app.draft = setDraftValue(setDraftValue(app.draft, "effectMode", id), "effectRegion", null);
  else if ( info.carrier === "container" || info.carrier === "door" ) app.draft = setDraftValue(app.draft, "effectMode", "opener");
  refresh(app);
}

/**
 * TRP-156, a trap token's two parts: « its squares », « whoever sets it off » and « the attack's own area » (TRP-157) take the part's
 * region off the draft; any other layout is written on « Save », on the region the part has or on a new one. « In the drawn zone »
 * (TRP-189) is an answer like the others: it opens nothing, on the scene nor in the window.
 */
function chooseTokenLayout(app, id, part) {
  const zone = zoneOf(app, part), info = zone.areaInfo, rule = ruleOf(info, id), field = partField(part);
  if ( rule === "custom" ) return chooseZone(app, part);
  const keep = zone.area?.id === id;
  zone.area = { id, rotation: keep ? zone.area.rotation : info.rotations[0], length: keep ? zone.area.length : (LAYOUT_LENGTHS[id]?.default ?? null) };
  zone.zoneWanted = false;
  // The region the part has now is the one reshaped: a « no region » clicked before is taken back.
  app.draft = setDraftValue(app.draft, field, (rule === "region") ? (app.actions.areaInfo?.(part)?.region ?? null) : null);
  if ( (part === "effect") && (rule !== "region") ) app.draft = setDraftValue(app.draft, "effectOn", rule);
  refresh(app);
}

/** TRP-189: « in the drawn zone ». The region the part has is its region again; with none, one is still to be drawn, or a template chosen. */
function chooseZone(app, part) {
  const zone = zoneOf(app, part);
  if ( isZone(zone) ) return;
  const region = app.actions.areaInfo?.(part)?.region ?? null;
  if ( region ) readZone(app, part);
  else Object.assign(zone, { area: null, zoneWanted: true });
  app.draft = setDraftValue(app.draft, partField(part), region);
  if ( part === "effect" ) app.draft = setDraftValue(app.draft, "effectOn", app.initial.effectOn);
  refresh(app);
}

/** The zone drawn is on the scene at once, like any edit made there; « Cancel » takes it back (`actions.undoDraw`). */
export async function drawPart(app, part) {
  await app.minimize();
  const uuid = await app.actions.drawZone?.(part);
  if ( !app.rendered ) return;
  await app.maximize();
  if ( !uuid ) return;
  app.drawnParts.add(part);
  app.draft = setDraftValue(app.draft, partField(part), uuid);
  readZone(app, part);
  showChoice(app);
  app.render();
}

/**
 * TRP-193: a template chosen and not saved is laid on the scene before it is edited by hand. What the part's region was is kept for
 * « Cancel », a region made here goes with it. True when the part has a region to edit.
 */
export async function layChosen(app, part) {
  const area = areaChanged(app, part), former = app.actions.areaInfo?.(part)?.region;
  if ( !area ) return !!former;
  const before = former ? fromUuidSync(former, { strict: false })?.toObject() : null;
  const uuid = await app.actions.layZone?.(app.draft, area, part);
  if ( !uuid ) return false;
  if ( !before ) app.drawnParts.add(part);
  else if ( !app.sceneSnapshots.has(former) ) app.sceneSnapshots.set(former, before);
  app.draft = setDraftValue(app.draft, partField(part), uuid);
  readZone(app, part);
  showChoice(app);
  return true;
}

/** « Rotate »: a quarter turn clockwise (one square around the token for « a single tile »), among the rotations this carrier has (a door: across its wall only). */
export function rotateLayout(app, part="effect") {
  const zone = zoneOf(app, part), rotations = (zone.area && zone.areaInfo) ? turnsOf(zone.areaInfo, zone.area.id) : [];
  if ( rotations.length < 2 ) return;
  const k = rotations.indexOf(zone.area.rotation);
  zone.area = { ...zone.area, rotation: rotations[(k + 1) % rotations.length] };
  refresh(app);
}

/** « Length » typed: kept inside the layout's bounds (TRP-80), the field shows the value kept. */
export function setLayoutLength(app, value, part="effect") {
  const zone = zoneOf(app, part);
  if ( !zone.area ) return;
  zone.area = { ...zone.area, length: clampLength(zone.area.id, value) };
  refresh(app);
}
