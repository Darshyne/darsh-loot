/**
 * Lot 4b (TRP-76 to TRP-82): the « Area hit » block of the trap window's simple view — one-click layouts drawn as small grids with a
 * legend, « Rotate » and « Length ». The window's side only: the choice lives on the window (`app.area`), the scene side (where a
 * layout starts, the local preview, the writes on « Save ») comes in through `app.actions` (runtime/trap-area.mjs). Kept apart so that
 * apps/trap-editor.mjs stays small.
 */
import { loc } from "../shared.mjs";
import { layoutThumb, layoutRule, clampLength, LAYOUT_LENGTHS, gridKind } from "../core/trap-layouts.mjs";
import { setDraftValue } from "../core/trap-draft.mjs";
import { ATTACK_AREA } from "../core/trap-attack-area.mjs";

/** Label key of each layout (written out, for the translation tests); a hex grid has its own words for the sizes. */
const LABELS = {
  single: "TrapArea.Layout.single", area3: "TrapArea.Layout.area3", area5: "TrapArea.Layout.area5", cross: "TrapArea.Layout.cross",
  ring: "TrapArea.Layout.ring", pit: "TrapArea.Layout.pit", line: "TrapArea.Layout.line", corridor: "TrapArea.Layout.corridor",
  cone: "TrapArea.Layout.cone", custom: "TrapArea.Layout.custom", opener: "TrapArea.Layout.opener",
  openerAround: "TrapArea.Layout.openerAround", front: "TrapArea.Layout.front", frontCone: "TrapArea.Layout.frontCone",
  attack: "TrapAttack.Layout", sides: "TrapArea.Layout.sides", around3: "TrapArea.Layout.around3", around5: "TrapArea.Layout.around5"
};
const HEX_LABELS = { single: "TrapArea.Hex.single", area3: "TrapArea.Hex.area3", area5: "TrapArea.Hex.area5",
  around3: "TrapArea.Hex.around3", around5: "TrapArea.Hex.around5" };
const UNITS = { line: "TrapArea.Length.line", corridor: "TrapArea.Length.corridor", cone: "TrapArea.Length.cone",
  front: "TrapArea.Length.front", frontCone: "TrapArea.Length.frontCone" };
const OBJECTS = { container: { front: "TrapArea.Object.container.front", around: "TrapArea.Object.container.around" },
  door: { front: "TrapArea.Object.door.front", around: "TrapArea.Object.door.around" } };
const BLOCKED = { trigger: "TrapArea.Blocked.trigger", scene: "TrapArea.Blocked.scene", shared: "TrapArea.Blocked.shared" };

/** Reads, once, what the block may show; the layout the trap has now is the starting choice. */
export function initArea(app) {
  app.areaInfo = app.actions.areaInfo?.() ?? null;
  app.area = app.areaInfo?.current ? { ...app.areaInfo.current } : null;
  app.areaStart = JSON.stringify(app.area);
}

/** The layout chosen, if it differs from the one the trap had when the window opened (what « Save » writes). */
export function areaChanged(app) {
  return (app.area && (JSON.stringify(app.area) !== app.areaStart)) ? { ...app.area } : null;
}

/** One thumbnail: its label (with its length and the object's name), its small grid, chosen or not. */
function thumbContext(app, layout) {
  const info = app.areaInfo;
  const chosen = app.area?.id === layout.id;
  const length = chosen ? app.area.length : layout.length?.default;
  const rotation = chosen ? app.area.rotation : info.rotations[0];
  const objects = OBJECTS[info.carrier];
  const obj = objects ? loc(layout.id.startsWith("around") ? objects.around : objects.front) : "";
  const key = ((gridKind(app.carrier.scene?.grid.type) === "hex") && HEX_LABELS[layout.id]) || LABELS[layout.id];
  const thumb = layoutThumb(layout.id, { carrier: info.carrier, rotation, length });
  const size = thumb ? Math.max(5, Math.min(11, Math.floor(70 / Math.max(thumb.cols, thumb.cells.length / thumb.cols)))) : 0;
  return { id: layout.id, chosen, disabled: !!info.blocked && (layout.rule === "region"), label: loc(key, { n: length ?? "", obj }), thumb, size,
    icon: { custom: "fa-solid fa-pen-ruler", [ATTACK_AREA]: "fa-solid fa-bolt" }[layout.id] ?? "" };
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

/** The block's context, or null when the carrier has none (a prototype token: no scene). */
export function areaContext(app) {
  const info = app.areaInfo;
  if ( !info ) return null;
  const id = app.area?.id;
  const chosen = info.layouts.find(l => l.id === id);
  return {
    blocked: info.blocked ? loc(BLOCKED[info.blocked]) : "",
    layouts: info.layouts.map(l => thumbContext(app, l)),
    canRotate: !!chosen?.rotates && (info.rotations.length > 1),
    length: chosen?.length ? { value: app.area.length, min: chosen.length.min, max: chosen.length.max, unit: loc(UNITS[id]) } : null,
    aroundHint: id === "openerAround",
    // A region counts a creature by its centre; « the opener and their neighbours » counts the squares stood on (its own hint).
    centreHint: chosen?.rule === "region",
    opener: ["container", "door"].includes(info.carrier),
    attack: attackContext(app)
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
  app.actions.preview?.(app.draft, areaChanged(app));
}

/** Lot 4d, option A: a file's layout (already checked against this window) taken as if its thumbnail was clicked; « Save » draws it. */
export function importedArea(app, area) {
  app.area = { ...area };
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
export function resyncArea(app, { areaEdited=false }={}) {
  if ( !app.areaInfo || (areaChanged(app) && !areaEdited) ) return;
  initArea(app);
  showChoice(app);
}

/**
 * A thumbnail clicked. « Other shape » opens the advanced view on the effect area card; « only the opener » and « the opener and
 * their neighbours » set the draft's effect mode and clear its effect area (TRP-82); any other layout is shown, written on « Save ».
 */
export function chooseLayout(app, id) {
  const info = app.areaInfo;
  if ( !info || (info.blocked && (layoutRule(id) === "region")) ) return;
  if ( layoutRule(id) === "custom" ) {
    app.changeTab("advanced", "view");
    app.element.querySelector('fieldset[data-card="area"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const keep = app.area?.id === id;
  app.area = { id, rotation: keep ? app.area.rotation : info.rotations[0], length: keep ? app.area.length : (LAYOUT_LENGTHS[id]?.default ?? null) };
  // TRP-157: the token's own choice; leaving it for a preset finds the effect area the trap had.
  if ( id === ATTACK_AREA ) app.draft = setDraftValue(setDraftValue(app.draft, "effectOn", ATTACK_AREA), "effectRegion", null);
  else if ( info.carrier === "token" ) app.draft = setDraftValue(setDraftValue(app.draft, "effectOn", app.initial.effectOn), "effectRegion", app.initial.effectRegion);
  else if ( layoutRule(id) !== "region" ) app.draft = setDraftValue(setDraftValue(app.draft, "effectMode", id), "effectRegion", null);
  else if ( info.carrier === "container" || info.carrier === "door" ) app.draft = setDraftValue(app.draft, "effectMode", "opener");
  refresh(app);
}

/** « Rotate »: a quarter turn clockwise, among the rotations this carrier has (a door: across its wall only). */
export function rotateLayout(app) {
  const rotations = app.areaInfo?.rotations ?? [];
  if ( !app.area || (rotations.length < 2) ) return;
  const k = rotations.indexOf(app.area.rotation);
  app.area = { ...app.area, rotation: rotations[(k + 1) % rotations.length] };
  refresh(app);
}

/** « Length » typed: kept inside the layout's bounds (TRP-80), the field shows the value kept. */
export function setLayoutLength(app, value) {
  if ( !app.area ) return;
  app.area = { ...app.area, length: clampLength(app.area.id, value) };
  refresh(app);
}
