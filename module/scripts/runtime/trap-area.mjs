/**
 * Lot 4b (TRP-76 to TRP-82): the « Area hit » block of the trap window, on the scene side. Where a layout starts (the trigger's square,
 * or the container's / door's square with the opener next to it), which layout the trap has now, a local preview while the window is
 * open (the GM's client only, never a document), and the writes on « Save », inside the window's operation (undone with it).
 *
 * The layouts themselves are pure (core/trap-layouts.mjs). What is written: the shapes of the effect area region — the zone's own
 * region when its trigger is elsewhere or it is a hazard (one area), else a region of its own made for it (container, door, token),
 * marked `flags.darsh-loot.layout`. « Only the opener » and « the opener and their neighbours » write no region (TRP-82).
 * Not here yet: splitting a zone whose trigger is its own region (lot 3c's shape function does it): its block says so.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { PREFIX } from "../core/trap-draft.mjs";
import { layoutsFor, layoutShapes, layoutCells, layoutRule, doorRotations, doorAnchorPoint, sameShapes, clampLength,
  CONE_ANGLE } from "../core/trap-layouts.mjs";
import { autoRegionOf } from "../adapter/trapped.mjs";
import { NO_FOLLOW } from "./follow.mjs";

/** The colour of an effect area made here (red: what the trap hits, lot 3c). */
const AREA_COLOR = "#c62828";

const uuidDoc = uuid => (uuid ? fromUuidSync(uuid, { strict: false }) : null);
const coneAngle = () => Number(CONFIG.MeasuredTemplate?.defaults?.angle) || CONE_ANGLE;

/** The layouts' carrier: a hazard has the zone's layouts; a prototype token has none (no scene). */
function layoutCarrier(carrier) {
  if ( carrier.kind === "zone" ) return (carrier.draft.variant === "hazard") ? "hazard" : "zone";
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
 * Where the layout of this trap starts and which region it shapes, as the window's draft stands.
 * @returns {{ anchor: {i, j}|null, target: RegionDocument|null, own: boolean, blocked: string|null }}  `own`: the target is a
 *   region the window may reshape (not a trigger, not a container's own region); `blocked`: why no layout can be written
 */
function placeOf(carrier, draft, rotation) {
  const { kind, doc, scene } = carrier;
  if ( !scene || (canvas.scene !== scene) ) return { anchor: null, target: null, own: false, blocked: "scene" };
  const grid = scene.grid;
  const effect = uuidDoc(draft.effectRegion);
  if ( kind === "zone" ) {
    const trigger = uuidDoc(draft.triggerRegion);
    if ( (draft.variant !== "hazard") && (!trigger || (trigger === doc.region)) ) return { anchor: null, target: null, own: false, blocked: "trigger" };
    const from = (draft.variant === "hazard") ? doc.region : trigger;
    return { anchor: grid.getOffset(centreOf(from)), target: doc.region, own: true, blocked: null };
  }
  const separate = (effect?.documentName === "Region") && (effect.parent === scene) ? effect : null;
  if ( kind === "token" ) {
    const auto = autoRegionOf(doc);
    return { anchor: grid.getOffset(centreOf(doc)), target: (separate !== auto) ? separate : null, own: true, blocked: null };
  }
  if ( kind === "container" ) return { anchor: grid.getOffset(centreOf(doc.region)), target: separate, own: true, blocked: null };
  if ( kind === "door" ) return { anchor: grid.getOffset(doorAnchorPoint(doc.c, rotation, grid.size)), target: separate, own: true, blocked: null };
  return { anchor: null, target: null, own: false, blocked: "scene" };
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
export function areaInfo(carrier) {
  if ( carrier.kind === "prototype" || !carrier.scene ) return null;
  const lc = layoutCarrier(carrier);
  const rotations = (carrier.kind === "door") ? doorRotations(carrier.doc.c) : [0, 1, 2, 3];
  const layouts = layoutsFor(lc, carrier.scene.grid.type);
  const place = placeOf(carrier, carrier.draft, rotations[0]);
  let current = null;
  const flag = place.target?.getFlag(MODULE_ID, "layout");
  if ( flag?.id ) {
    const at = placeOf(carrier, carrier.draft, flag.rotation);
    const shapes = layoutShapes(flag.id, { carrier: lc, rotation: flag.rotation, length: flag.length }, gridOf(carrier.scene, at.anchor));
    if ( shapes && sameShapes(shapes, place.target.toObject().shapes) ) current = { id: flag.id, rotation: flag.rotation, length: flag.length };
  }
  if ( !current && !place.blocked && ["container", "door"].includes(carrier.kind) && !place.target ) {
    current = { id: (carrier.draft.effectMode === "openerAround") ? "openerAround" : "opener", rotation: rotations[0], length: null };
  }
  return { carrier: lc, layouts, rotations, blocked: place.blocked, current };
}

/* -------------------------------------------- */
/*  Preview                                     */
/* -------------------------------------------- */

let preview = null;

/** Removes the preview (the window closes, or another layout is drawn). */
export function clearAreaPreview() {
  if ( preview && !preview.destroyed ) preview.destroy();
  preview = null;
}

/** Draws a layout on the scene for the GM alone: squares hit in red, the trigger or the object outlined. Nothing is written. */
export function drawAreaPreview(carrier, draft, area) {
  clearAreaPreview();
  if ( !area?.id || !canvas.ready || (canvas.scene !== carrier.scene) ) return;
  const lc = layoutCarrier(carrier);
  const place = placeOf(carrier, draft, area.rotation);
  if ( !place.anchor ) return;
  const cells = layoutCells(area.id, { carrier: lc, rotation: area.rotation, length: area.length, angle: coneAngle() }, place.anchor);
  if ( !cells ) return;
  const g = new PIXI.Graphics();
  const poly = (offset, fill, alpha, line) => {
    const pts = canvas.grid.getVertices(offset).flatMap(p => [p.x, p.y]);
    g.lineStyle(line ? 3 : 1, line ?? 0x7f1d1d, 0.9).beginFill(fill, alpha).drawPolygon(pts).endFill();
  };
  for ( const c of cells.hit ) poly(c, 0xc62828, 0.35);
  for ( const c of [cells.trigger, cells.object].filter(Boolean) ) poly(c, 0x000000, 0, 0xf59e0b);
  if ( cells.opener ) poly(cells.opener, 0x000000, 0, 0x2563eb);
  if ( (area.id === "cone") || (area.id === "frontCone") ) {
    const [s] = layoutShapes(area.id, { carrier: lc, rotation: area.rotation, length: area.length }, gridOf(carrier.scene, place.anchor)) ?? [];
    if ( s ) {
      const a0 = Math.toRadians(s.rotation - (s.angle / 2)), a1 = Math.toRadians(s.rotation + (s.angle / 2));
      g.lineStyle(2, 0xc62828, 0.9).moveTo(s.x, s.y).arc(s.x, s.y, s.radius, a0, a1).lineTo(s.x, s.y);
    }
  }
  g.eventMode = "none";
  canvas.interface.addChild(g);
  preview = g;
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
 * @returns {Promise<object>} `{ path: value }`
 */
export async function writeArea(carrier, draft, area, op) {
  const lc = layoutCarrier(carrier);
  const rule = layoutRule(area.id);
  const place = placeOf(carrier, draft, area.rotation);
  const label = loc("TrapArea.Undo");
  if ( rule !== "region" ) return dropMadeArea(uuidDoc(carrier.draft.effectRegion), op, label);
  if ( place.blocked || !place.anchor ) return {};
  const length = clampLength(area.id, area.length);
  const shapes = layoutShapes(area.id, { carrier: lc, rotation: area.rotation, length }, gridOf(carrier.scene, place.anchor));
  if ( !shapes?.length ) return {};
  const layout = { id: area.id, rotation: area.rotation, length };
  if ( place.target ) {
    const before = { shapes: place.target.toObject().shapes, [`flags.${MODULE_ID}.layout`]: place.target.getFlag(MODULE_ID, "layout") ?? null };
    // A new shape, not a move: the rest of a locked trap (lot 3b) must not follow it.
    await place.target.update({ shapes, [`flags.${MODULE_ID}.layout`]: layout }, { ...NO_FOLLOW });
    op.did(label, () => place.target.update(before, { ...NO_FOLLOW }));
    log.info(`trap area: ${area.id} written on ${place.target.uuid}`);
    return {};
  }
  const name = loc("TrapArea.RegionName", { name: draft.label || carrier.doc.name || loc("TrapEditor.TitleBare") });
  const [region] = await carrier.scene.createEmbeddedDocuments("Region", [{ name, color: AREA_COLOR, shapes, levels: levelsOf(carrier),
    flags: { [MODULE_ID]: { layout } } }]);
  op.did(label, () => region.delete());
  log.info(`trap area: ${area.id} made as ${region.uuid}`);
  return { [`${PREFIX[carrier.kind]}effectRegion`]: region.uuid };
}

/** Back to « only the opener » (or « and their neighbours »): an effect area this window made is removed (put back on undo). */
async function dropMadeArea(target, op, label) {
  if ( !target?.getFlag(MODULE_ID, "layout") || target.behaviors?.size ) return {};
  const data = target.toObject();
  // On purpose, without lot 3a's « delete the whole trap » question: only this area goes, the trap stays.
  await target.delete({ dloTrapAsk: false });
  op.did(label, () => target.parent.createEmbeddedDocuments("Region", [data], { keepId: true }));
  return {};
}
