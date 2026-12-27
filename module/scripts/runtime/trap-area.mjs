/**
 * Lot 4b (TRP-76 to TRP-82): the « Area hit » block of the trap window, on the scene side. Where a layout starts (the trigger's square,
 * or the container's / door's square with the opener next to it), which layout the trap has now, a local preview while the window is
 * open (the GM's client only, never a document), and the writes on « Save », inside the window's operation (undone with it).
 *
 * The layouts themselves are pure (core/trap-layouts.mjs). What is written: the shapes of the effect area region — the zone's own
 * region when its trigger is elsewhere or it is a hazard (one area), else a region of its own made for it (container, door, token),
 * marked `flags.darsh-loot.layout` (the layout and the footprint it started from). « Only the opener » and « the opener and their
 * neighbours » write no region (TRP-82). A region that is not the trap's alone is never reshaped (review of lot 4b, point 3).
 *
 * Undo (review of lot 4b, point 4 and second pass, A): every write here stays out of the core's Ctrl+Z history (`isUndo`) — the
 * creation, the reshape, the removal — and so does the carrier's own update in the same « Save » (runtime/trap-editor.mjs): in the
 * history, Ctrl+Z on the Walls or Tokens layer would empty the trap's link and leave its red region on the scene, owned by nobody.
 * The window's operation only rolls these writes back when the « Save » fails part way; once it succeeds, an area change is NOT
 * undoable (accepted: lay out again, or pick « Only the opener »).
 * Not here yet: splitting a zone whose trigger is its own region (lot 3c's shape function does it): its block says so.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { PREFIX } from "../core/trap-draft.mjs";
import { layoutsFor, layoutShapes, layoutCells, layoutRule, doorRotations, doorAnchorPoint, sameShapes, clampLength,
  footprintOf, regionShared, CONE_ANGLE } from "../core/trap-layouts.mjs";
import { autoRegionOf, trapHandle, trapMasked } from "../adapter/trapped.mjs";
import { trapsOfElement, outsideUsers } from "../adapter/trap-group.mjs";
import { NO_FOLLOW } from "./follow.mjs";
import { partRegion, ownZone, disposable } from "./trap-zones.mjs";
import { partField, partChoice } from "../core/trap-token.mjs";
import { ATTACK_AREA, ATTACK_LAYOUT } from "../core/trap-attack-area.mjs";
import { attackAreaInfo } from "./trap-attack-area.mjs";
import { refreshShotArrows } from "./trap-shot.mjs";
import { pieceCss, FORMER_AREA_COLORS, TRAP_PIECE_COLORS } from "../core/trap-draw.mjs";

/** The colour of an effect area made here: the effect area's, orange (TRP-122). */
const AREA_COLOR = pieceCss("area");

/** Out of the core's Ctrl+Z history: the window's operation undoes these writes (see above). */
const OUT_OF_HISTORY = Object.freeze({ isUndo: true });

/** The layout that stands for each choice of a trap token without a region (core/trap-token.mjs `partChoice`). */
const LAYOUT_OF = Object.freeze({ cells: "single", opener: "opener", [ATTACK_AREA]: ATTACK_AREA });
const NO_REGION = new Set(Object.values(LAYOUT_OF));

/** writeArea when nothing is written. */
const NOTHING = Object.freeze({ changes: {}, wrote: false });

const uuidDoc = uuid => (uuid ? fromUuidSync(uuid, { strict: false }) : null);
const coneAngle = () => Number(CONFIG.MeasuredTemplate?.defaults?.angle) || CONE_ANGLE;

/** The layouts' carrier: a hazard has the zone's layouts; a prototype token has none (no scene). */
function layoutCarrier(carrier) {
  if ( carrier.kind === "zone" ) return (carrier.draft.variant === "hazard") ? "hazard" : "zone";
  if ( carrier.draft.effectOn ) return "trapToken";   // TRP-156: layouts for its trigger and its effect area
  return carrier.kind;
}

/** The region's or the token's centre in pixels. */
function centreOf(doc) {
  if ( doc?.documentName === "Token" ) {
    const s = doc.parent.grid.size;
    return { x: doc._source.x + (doc._source.width * s / 2), y: doc._source.y + (doc._source.height * s / 2) };
  }
  const b = doc?.object?.bounds;
  return b ? { x: b.x + (b.width / 2), y: b.y + (b.height / 2) } : null;
}

/**
 * The squares a region or a token covers, as a footprint (review of lot 4b, point 2): « around » grows from all of them. On a hex or
 * gridless scene, the one square under its centre.
 */
function footprintFrom(doc, grid) {
  if ( !grid.isSquare ) {
    const c = centreOf(doc);
    return c ? { ...grid.getOffset(c), rows: 1, cols: 1 } : null;
  }
  const s = grid.size;
  if ( doc?.documentName === "Token" ) {
    const t = doc._source;
    return footprintOf({ i: t.y / s, j: t.x / s, rows: t.height, cols: t.width });
  }
  const b = doc?.object?.bounds;
  return b ? footprintOf({ i: b.y / s, j: b.x / s, rows: b.height / s, cols: b.width / s }) : null;
}

/** The squares the expected shapes moved by, when the region was dragged as a whole since it was laid out; null otherwise. */
function shiftOf(expected, shapes, size) {
  const [a, b] = [expected[0], shapes[0]];
  if ( !Number.isFinite(a?.x) || !Number.isFinite(b?.x) ) return null;
  const di = Math.round((b.y - a.y) / size), dj = Math.round((b.x - a.x) / size);
  const moved = expected.map(s => ({ ...s, x: s.x + (dj * size), y: s.y + (di * size) }));
  return sameShapes(moved, shapes) ? { di, dj } : null;
}

/**
 * Where a hazard's layout starts (review of lot 4b, point 1). A hazard's area is its own region, so its region cannot give the start
 * once it was laid out (« 1 square around » would grow again each time): the footprint it was laid out from is kept in its
 * `layout` flag, moved along when the region was dragged since. A region never laid out (or reshaped by hand) starts from itself.
 */
function hazardFootprint(region, scene) {
  const own = footprintFrom(region, scene.grid);
  const flag = region.getFlag(MODULE_ID, "layout");
  if ( !flag?.anchor ) return own;
  const anchor = footprintOf(flag.anchor);
  const expected = layoutShapes(flag.id, { carrier: "hazard", rotation: flag.rotation, length: flag.length }, gridOf(scene, anchor));
  if ( !expected?.length ) return own;
  const shapes = region.toObject().shapes;
  if ( sameShapes(expected, shapes) ) return anchor;
  const shift = shiftOf(expected, shapes, scene.grid.size);
  return shift ? { ...anchor, i: anchor.i + shift.di, j: anchor.j + shift.dj } : own;
}

/**
 * Whether a region is used by this module for something else than this trap: another trap, a container, a mechanism (core/trap-layouts.mjs
 * `regionShared`). A core or third-party behavior the GM added (movement cost, teleport, darkness) does not make it shared.
 */
function sharedRegion(region, own=null) {
  if ( !region ) return false;
  const users = (outsideUsers(region.parent).get(region.uuid) ?? []).map(u => uuidDoc(u.uuid));
  return regionShared({ traps: trapsOfElement(region).length, behaviors: [...region.behaviors], users }, own, MODULE_ID);
}

/**
 * Where the layout of this trap starts and which region it shapes, as the window's draft stands.
 * @returns {{ anchor: {i, j, rows, cols}|null, target: RegionDocument|null, blocked: string|null }}  `target`: the region the window
 *   reshapes — the trap's alone (review of lot 4b, point 3), else none and a region of its own is made; `blocked`: why no layout can
 *   be written
 */
function placeOf(carrier, draft, rotation, part="effect") {
  const { kind, doc, scene } = carrier;
  if ( !scene || (canvas.scene !== scene) ) return { anchor: null, target: null, blocked: "scene" };
  const grid = scene.grid;
  if ( kind === "zone" ) {
    const hazard = draft.variant === "hazard";
    const trigger = uuidDoc(draft.triggerRegion);
    if ( !hazard && (!trigger || (trigger === doc.region)) ) return { anchor: null, target: null, blocked: "trigger" };
    // A zone's area is its own region: never reshaped when another trap or element lives on it too.
    if ( sharedRegion(doc.region, doc) ) return { anchor: null, target: null, blocked: "shared" };
    return { anchor: hazard ? hazardFootprint(doc.region, scene) : footprintFrom(trigger, grid), target: doc.region, blocked: null };
  }
  if ( layoutCarrier(carrier) === "trapToken" ) {
    // What the part has on the scene now, whatever the draft says: « its squares » clicked then another layout reshapes the same region.
    const h = trapHandle(doc), region = h && partRegion(h, part);
    return { anchor: footprintFrom(doc, grid), target: (region && ownZone(region, h, part)) ? region : null, blocked: null };
  }
  const effect = uuidDoc(draft.effectRegion);
  const own = (effect?.documentName === "Region") && (effect.parent === scene) && (effect !== doc.region)
    && !sharedRegion(effect) ? effect : null;
  if ( kind === "token" ) return { anchor: footprintFrom(doc, grid), target: (own !== autoRegionOf(doc)) ? own : null, blocked: null };
  if ( kind === "container" ) return { anchor: footprintFrom(doc.region, grid), target: own, blocked: null };
  if ( kind === "door" ) {
    return { anchor: { ...grid.getOffset(doorAnchorPoint(doc.c, rotation, grid.size)), rows: 1, cols: 1 }, target: own, blocked: null };
  }
  return { anchor: null, target: null, blocked: "scene" };
}

/** The grid the pure layouts need. */
function gridOf(scene, anchor) {
  return { anchor, size: scene.grid.size, gridType: scene.grid.type, angle: coneAngle(), hex: scene.grid.isHexagonal ? scene.grid : null };
}

/**
 * What the block shows when the window opens: the layouts this trap may take, the rotations, and the layout it has now (its region was
 * made by a layout and still has that shape; « only the opener » or « the opener and their neighbours » for a container or a door).
 * @returns {{ carrier: string, layouts: object[], rotations: number[], blocked: string|null, current: {id, rotation, length}|null }}
 */
export function areaInfo(carrier, part="effect") {
  if ( carrier.kind === "prototype" || !carrier.scene ) return null;
  const lc = layoutCarrier(carrier);
  const rotations = (carrier.kind === "door") ? doorRotations(carrier.doc.c) : [0, 1, 2, 3];
  const layouts = layoutsFor(lc, carrier.scene.grid.type, part);
  // TRP-157: a trap token whose attack has an area of its own may strike with it, first of the effect's choices.
  if ( (lc === "trapToken") && (part === "effect") && ((carrier.draft.effectOn === ATTACK_AREA) || attackAreaInfo(carrier, carrier.draft)?.found) ) {
    layouts.unshift(ATTACK_LAYOUT);
  }
  const place = placeOf(carrier, carrier.draft, rotations[0], part);
  let current = null;
  const flag = place.target?.getFlag(MODULE_ID, "layout");
  if ( flag?.id ) {
    const at = placeOf(carrier, carrier.draft, flag.rotation, part);
    const shapes = layoutShapes(flag.id, { carrier: lc, rotation: flag.rotation, length: flag.length }, gridOf(carrier.scene, at.anchor));
    if ( shapes && sameShapes(shapes, place.target.toObject().shapes) ) current = { id: flag.id, rotation: flag.rotation, length: flag.length };
  }
  if ( !current && !place.blocked && ["container", "door"].includes(carrier.kind) && !place.target ) {
    current = { id: (carrier.draft.effectMode === "openerAround") ? "openerAround" : "opener", rotation: rotations[0], length: null };
  }
  if ( lc !== "trapToken" ) return { carrier: lc, layouts, rotations, blocked: place.blocked, current };
  const footprint = place.anchor;   // TRP-192: « a single tile » goes around it
  const h = trapHandle(carrier.doc), region = h && partRegion(h, part);
  if ( h && !region ) current = { id: LAYOUT_OF[partChoice(part, h.trap.effectOn, false)], rotation: rotations[0], length: null };
  return { carrier: lc, layouts, rotations, footprint, blocked: place.blocked, current, region: region?.uuid ?? null };
}

/* -------------------------------------------- */
/*  Preview                                     */
/* -------------------------------------------- */

let preview = null;
/** What the window asked to show, kept so that the drawing follows the scene while the window is open. */
let shown = null;
/** What is drawn now, for the scenarios: `{ cells, anchor }`, or null. */
let drawn = null;

function erase() {
  if ( preview && !preview.destroyed ) preview.destroy();
  preview = null;
  drawn = null;
}

/** Removes the preview (the window closes). */
export function clearAreaPreview() {
  shown = null;
  erase();
}

/** The layout the window shows on the scene, for the GM alone (`trigger`: a trap token's trigger, TRP-156). Nothing is written. */
export function drawAreaPreview(carrier, draft, area, trigger=null) {
  shown = (area?.id || trigger?.id) ? { carrier, draft, area, trigger } : null;
  refreshAreaPreview();
}

/** What the preview draws now (`highlightState`, read by the scenarios). */
export const areaPreviewState = () => (drawn ? { ...drawn } : null);

/**
 * Draws the preview again from where the trap's elements are now (TRP-123): called at each redraw of the outlines
 * (runtime/highlight.mjs), so a trap moved or reshaped while its window is open takes its preview along. The window asks for it only
 * for a layout chosen in it and not saved yet (TRP-140, apps/trap-editor-area.mjs): never for the layout the trap already had. The squares of the effect
 * area in its colour, the trigger or the object outlined in the trigger's. A layout the effect area already has on the scene draws
 * nothing: the region itself shows it — the preview only tells what « Save » would change.
 */
export function refreshAreaPreview() {
  erase();
  refreshShotArrows();   // TRP-165: the direction chosen in the window
  if ( !shown || !canvas.ready ) return;
  if ( canvas.scene !== shown.carrier.scene ) return;
  const g = new PIXI.Graphics();
  const effect = shown.area ? drawLayout(g, shown, shown.area, "effect") : null;
  const trigger = shown.trigger ? drawLayout(g, shown, shown.trigger, "trigger") : null;
  if ( !effect && !trigger ) { g.destroy(); return; }
  g.eventMode = "none";
  canvas.interface.addChild(g);
  preview = g;
  drawn = { ...(effect ?? { cells: 0, anchor: trigger.anchor }), ...(trigger ? { trigger: trigger.cells } : {}) };
}

/** One layout drawn on `g`: `{ cells, anchor }`, or null when there is nothing to show for it. */
function drawLayout(g, { carrier, draft }, area, part) {
  const lc = layoutCarrier(carrier), token = lc === "trapToken";
  if ( token && NO_REGION.has(area.id) ) return null;   // no region: nothing would appear on the scene
  const place = placeOf(carrier, draft, area.rotation, part);
  if ( !place.anchor ) return null;
  const options = { carrier: lc, rotation: area.rotation, length: area.length };
  if ( place.target ) {
    const shapes = layoutShapes(area.id, options, gridOf(carrier.scene, place.anchor));
    if ( shapes && sameShapes(shapes, place.target.toObject().shapes) ) return null;
  }
  const cells = layoutCells(area.id, { ...options, angle: coneAngle() }, place.anchor);
  if ( !cells ) return null;
  const TRIGGER = TRAP_PIECE_COLORS.trigger, AREA = (part === "trigger") ? TRIGGER : TRAP_PIECE_COLORS.area;
  const poly = (offset, fill, alpha, line) => {
    const pts = canvas.grid.getVertices(offset).flatMap(p => [p.x, p.y]);
    g.lineStyle(line ? 3 : 1, line ?? AREA, 0.9).beginFill(fill, alpha).drawPolygon(pts).endFill();
  };
  for ( const c of cells.hit ) poly(c, AREA, 0.3);
  // A trap token's own squares are not its trigger here: the token itself shows where the layout starts.
  if ( !token ) for ( const c of [...(cells.trigger ?? []), ...(cells.object ?? [])] ) poly(c, 0x000000, 0, TRIGGER);
  if ( cells.opener ) poly(cells.opener, 0x000000, 0, 0x2563eb);
  if ( (area.id === "cone") || (area.id === "frontCone") ) {
    const [s] = layoutShapes(area.id, options, gridOf(carrier.scene, place.anchor)) ?? [];
    if ( s ) {
      const a0 = Math.toRadians(s.rotation - (s.angle / 2)), a1 = Math.toRadians(s.rotation + (s.angle / 2));
      g.lineStyle(2, AREA, 0.9).moveTo(s.x, s.y).arc(s.x, s.y, s.radius, a0, a1).lineTo(s.x, s.y);
    }
  }
  return { cells: cells.hit.length, anchor: { i: place.anchor.i, j: place.anchor.j } };
}

/* -------------------------------------------- */
/*  Writing                                     */
/* -------------------------------------------- */

/** The levels of the effect area made here: the carrier's own (its region's, the token's, the door's). */
function levelsOf(carrier) {
  const { kind, doc } = carrier;
  if ( kind === "token" ) return doc._source.level ? [doc._source.level] : [];
  if ( kind === "door" ) return [...(doc._source.levels ?? [])];
  return [...(doc.region?._source.levels ?? [])];
}

/**
 * Writes a layout on « Save », inside the window's operation. Returns the extra writes of the carrier (the new effect area's UUID).
 * @param {object} carrier   its `draft` is the one read when the window opened
 * @param {object} draft     the window's draft, as it is saved
 * @param {{ id: string, rotation: number, length: number|null }} area
 * @param {object} op  adapter/ledger.mjs operation (`op.did(label, undo)`)
 * @param {"trigger"|"effect"} [part]  a trap token's trigger (TRP-156), else the effect area
 * @returns {Promise<{ changes: object, wrote: boolean }>}  the carrier's extra writes `{ path: value }`, and whether a region was written
 */
export async function writeArea(carrier, draft, area, op, part="effect") {
  const lc = layoutCarrier(carrier), token = lc === "trapToken";
  const rule = layoutRule(area.id);
  const place = placeOf(carrier, draft, area.rotation, part);
  const label = loc("TrapArea.Undo");
  if ( token && NO_REGION.has(area.id) ) return dropTokenZone(trapHandle(carrier.doc), part, op, label);
  if ( rule !== "region" ) return dropMadeArea(uuidDoc(carrier.draft.effectRegion), op, label);
  if ( place.blocked || !place.anchor ) return NOTHING;
  const length = clampLength(area.id, area.length);
  const shapes = layoutShapes(area.id, { carrier: lc, rotation: area.rotation, length }, gridOf(carrier.scene, place.anchor));
  if ( !shapes?.length ) return NOTHING;
  const layout = { id: area.id, rotation: area.rotation, length, anchor: footprintOf(place.anchor) };
  if ( place.target ) {
    const before = { shapes: place.target.toObject().shapes, [`flags.${MODULE_ID}.layout`]: place.target.getFlag(MODULE_ID, "layout") ?? null };
    // A new shape, not a move: the rest of a locked trap (lot 3b) must not follow it.
    await place.target.update({ shapes, [`flags.${MODULE_ID}.layout`]: layout }, { ...NO_FOLLOW });
    op.did(label, () => place.target.update(before, { ...NO_FOLLOW }));
    log.info(`trap area: ${area.id} written on ${place.target.uuid}`);
    return { changes: {}, wrote: true };
  }
  const named = { name: draft.label || carrier.doc.name || loc("TrapEditor.TitleBare") };
  const name = token ? loc((part === "trigger") ? "TrapToken.TriggerName" : "TrapToken.EffectName", named) : loc("TrapArea.RegionName", named);
  // A masked trap's new area is hidden too, or it would show the trap to the players (review of lot 4b, point 5). This reads the SAVED
  // state: the window does not edit « masked » today. Lot 4c (« Disabled (out of play) » in the same window) must read its draft
  // value here too, or a mask changed in the same « Save » is missed — `draft.masked` is read already, should it come.
  const hidden = (draft.masked === true) || trapMasked(trapHandle(carrier.doc));
  const [region] = await carrier.scene.createEmbeddedDocuments("Region", [{ name, color: (part === "trigger") ? pieceCss("trigger") : AREA_COLOR, shapes, levels: levelsOf(carrier),
    hidden, flags: { [MODULE_ID]: { layout } } }], { ...OUT_OF_HISTORY });
  op.did(label, () => region.delete({ dloTrapAsk: false, ...OUT_OF_HISTORY }));
  log.info(`trap area: ${area.id} made as ${region.uuid}`);
  return { changes: { [`${PREFIX[carrier.kind]}${partField(part)}`]: region.uuid }, wrote: true };
}

/**
 * TRP-193: a trap token's template laid on the scene before « Save », to be edited by hand; the window takes it back on « Cancel ».
 * @returns {Promise<string|null>}  the part's region now, null when nothing could be written (the GM is told)
 */
export async function layZone(carrier, draft, area, part) {
  try {
    const { changes } = await writeArea(carrier, draft, area, { did: () => {} }, part);
    const [made] = Object.values(changes);
    if ( made ) await trapHandle(carrier.doc).update({ [partField(part)]: made });
    return areaInfo(carrier, part)?.region ?? null;
  } catch(err) {
    log.warn("trap area: the template was not laid:", err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    return null;
  }
}

/** TRP-156: a trap token's part back to no region: the zone made for it goes (put back on undo); the link goes with the window's own writes. */
async function dropTokenZone(h, part, op, label) {
  const region = h && partRegion(h, part);
  if ( !region ) return NOTHING;
  const changes = { [`${PREFIX.token}${partField(part)}`]: null };
  if ( !disposable(region, h, part) ) return { changes, wrote: false };
  const data = region.toObject(), scene = region.parent;
  await region.delete({ dloTrapAsk: false, ...OUT_OF_HISTORY });
  op.did(label, () => scene.createEmbeddedDocuments("Region", [data], { keepId: true, ...OUT_OF_HISTORY }));
  return { changes, wrote: true };
}

/** Back to « only the opener » (or « and their neighbours »): an effect area this window made is removed (put back on undo). */
async function dropMadeArea(target, op, label) {
  if ( !target?.getFlag(MODULE_ID, "layout") || target.behaviors?.size || sharedRegion(target) ) return NOTHING;
  const data = target.toObject();
  // On purpose, without lot 3a's « delete the whole trap » question: only this area goes, the trap stays.
  await target.delete({ dloTrapAsk: false, ...OUT_OF_HISTORY });
  op.did(label, () => target.parent.createEmbeddedDocuments("Region", [data], { keepId: true, ...OUT_OF_HISTORY }));
  return { changes: {}, wrote: true };
}

/**
 * TRP-122: at « Save », an effect area of its own still wearing a colour the module gave it before (orange, dark red) takes the
 * effect area's orange. Any other colour is the GM's choice and stays; a region that is also the trigger keeps the trigger's.
 * @param {foundry.abstract.Document} doc  the trap's carrier document
 * @returns {Promise<boolean>} true when repainted
 */
export async function repaintFormerArea(doc) {
  const h = trapHandle(doc);
  const region = h?.effectRegion;
  if ( !region || (region === h.triggerRegion) || !region.canUserModify(game.user, "update") ) return false;
  if ( !FORMER_AREA_COLORS.includes(String(region._source.color ?? "").toLowerCase()) ) return false;
  try { await region.update({ color: AREA_COLOR }, { ...NO_FOLLOW, ...OUT_OF_HISTORY }); }
  catch(err) { log.warn("trap area: could not repaint", region.uuid, err.message); return false; }
  return true;
}
