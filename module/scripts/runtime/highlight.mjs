/**
 * BG3-style highlighting (SPEC §3.12): as long as **Foundry's** highlight key is held (Alt by default, the core
 * keybinding `core.highlight`), everything interactive glows — DAS areas (found hiding places in gold), searchable
 * corpses, piles on the ground. The public hook `highlightObjects` (client/canvas/board.mjs:1856) is listened to: the key follows each
 * one's setting, no keybinding of our own.
 *
 * - **Outside combat only**: in combat, Alt is the advantage key the engine reads; nothing is added to it (the engine
 *   keeps priority).
 * - **Exception: a spotted trap** (not disarmed) is drawn **in red permanently**, without a key and in combat. 0.17.0: its
 *   trigger and its source are each spotted. Lot 3c (TRP-21, TRP-86): once either is spotted, the **effect area** shows in red
 *   too, as a thinner line, while the trap is armed (core/trap-draw.mjs).
 * - Shape: the area that holds a visible tile takes the **outline of the tile's image** (adapter/tile-outline.mjs,
 *   kept in cache); otherwise the region's polygons; a corpse, a ring under its token. A trap's trigger that creatures
 *   walk on and its effect area are the exception: always along their own shape, whatever image stands in them (the origin's
 *   image of a created trap stands in both) — a player must see every square not to step on (core/trap-draw.mjs `shape`).
 * - TRP-121, TRP-122 (2026-12-26): on a GM's client, unless its setting `trapPieceColors` is off, the traps are drawn by piece
 *   instead — trigger red, origin purple, effect area orange, the line telling the state — and **every** piece of every trap, with
 *   no key held and in combat too; a disarmed trap keeps its trigger as a thin pale line (core/trap-draw.mjs `trapPiecesToDraw`,
 *   runtime/trap-piece-draw.mjs). A player's client never takes that path.
 * - Everything is drawn in a container of `canvas.interface` that **takes no event** (`eventMode = "none"`): lesson
 *   from `coc7-dialogues` 0.13.1, where interactive drawings prevented the GM from grabbing what was underneath.
 */
import { MODULE_ID, setting, loc } from "../shared.mjs";
import { engineAttackable } from "../adapter/engine.mjs";
import { route } from "./router.mjs";
import { sceneContainers, CONTAINER_TYPE } from "../adapter/container-behavior.mjs";
import { sceneZones } from "../adapter/zone-behaviors.mjs";
import { behaviorConcealed, tilesIn } from "../adapter/hidden.mjs";
import { tileShape } from "../adapter/tile-outline.mjs";
import { unitePlaces } from "../adapter/squares.mjs";
import { searchableCorpse, lootView } from "../adapter/dnd5e.mjs";
import { mayHaveTreasure } from "../adapter/treasure.mjs";
import { sourceTile, regionOwnTiles } from "../adapter/trap-origin.mjs";
import { trappedThings, handleKnown, sourceKnown, allTraps, wallEnds, clickTrapsOn, trapMasked, enterActivated, isTokenTrap, autoRegionOf } from "../adapter/trapped.mjs";
import { trapsToDraw as trapDrawPlan, TRAP_DRAW_COLORS, trapPiecesToDraw, insetOrigins, pieceState, TRAP_PIECE_COLORS } from "../core/trap-draw.mjs";
import { isHazard } from "../core/hazards.mjs";
import { trapPieceGraphics } from "./trap-piece-draw.mjs";
import { refreshAreaPreview, areaPreviewState } from "./trap-area.mjs";
import { quickZonesOpen } from "./trap-quick-state.mjs";
import { TrapEditor } from "../apps/trap-editor.mjs";
import { armedAt } from "../core/traps.mjs";
import { concealed } from "../core/hidden.mjs";
import { coalesce } from "../core/pace.mjs";
import { regionSeen, placeSeen, doorSeen } from "../adapter/sight.mjs";

/** Colours: neutral for an area or a corpse, gold for a found hiding place, mauve (GM only) for what is still hidden. */
const COLORS = { zone: 0xf2e3b3, found: 0xf0b429, ...TRAP_DRAW_COLORS };

let layer = null;
let active = false;
/** 2026-11-05: what the mouse hovers (a region, a tile, a token), drawn very lightly; null: nothing. */
let hovered = null;
const shapes = new Map();   // outline of a tile, by key (id, image, position, size, rotation)

const inCombat = () => game.combat?.started === true;

/* ---- what glows ---- */

/** A rolled, opened and empty chest no longer glows (same rule as its cursor). */
function containerWorthIt(behavior) {
  if ( behavior.type !== CONTAINER_TYPE ) return true;
  const actor = behavior.system.actor ? fromUuidSync(behavior.system.actor, { strict: false }) : null;
  return !(behavior.system.rolled && !behavior.system.locked && actor && lootView(actor).empty);
}

/** The DAS areas visible to this client on the viewed level, with their colour. */
function zonesToDraw(scene) {
  const out = [];
  for ( const behavior of [...sceneContainers(scene), ...sceneZones(scene)] ) {
    const region = behavior.region;
    if ( !region?.viewed || !containerWorthIt(behavior) ) continue;
    // 0.17.0: for a player, only what they see (not through the fog, the walls or the roofs).
    if ( !regionSeen(region) ) continue;
    const hidden = behavior.system.hidden;
    const color = behaviorConcealed(behavior) ? COLORS.concealed : (hidden?.enabled ? COLORS.found : COLORS.zone);
    out.push({ region, color });
  }
  // Step 13: a booby-trapped lever without a mechanism (a trap's click trigger) glows like an area, as long as its trap is not
  // spotted (spotted, it is already red).
  for ( const region of scene?.regions ?? [] ) {
    if ( !region.viewed || (region.hidden && !game.user.isGM) || out.some(o => o.region === region) || !regionSeen(region) ) continue;
    const traps = clickTrapsOn(region).filter(h => !h.trap.disarmed);
    if ( traps.length && !traps.some(handleKnown) ) out.push({ region, color: COLORS.zone });
  }
  return out;
}

/** Is a region or a tile on the viewed level, visible to this client? */
const placeViewed = doc => (["Tile", "Token"].includes(doc.documentName) ? !!doc.object?.visible : !!doc.viewed);

/** The traps of the viewed scene, read into the plain records `trapsToDraw` (core/trap-draw.mjs) decides on. */
function trapStates() {
  const now = game.time.worldTime, quick = quickZonesOpen()?.uuid;   // TRP-230: its squares are drawn as they will be, not as they are
  return allTraps(canvas.scene).map(h => ({
    trigger: (h.wall || (h.token && (h.uuid === quick))) ? null : h.triggerRegion, effect: (h.uuid === quick) ? null : h.effectRegion,
    // TRP-147: a trap token shows itself; what is drawn is the squares not to step on. `own`: those of the token, no region of the GM's.
    source: isTokenTrap(h) && (h.source.doc === h.token) ? null : h.source.doc, own: isTokenTrap(h) ? h.region : null,
    walkedOn: ((h.kind === "zone") || isTokenTrap(h)) && enterActivated(h),
    triggerKnown: handleKnown(h), sourceKnown: !!h.source.doc && sourceKnown(h),
    triggerConcealed: concealed(h.hidden), sourceConcealed: !!h.source.doc && concealed(h.source.hidden),
    armed: armedAt(h.trap, now), disarmed: !!h.trap.disarmed, masked: trapMasked(h), hazard: isHazard(h.trap),
    edited: game.user.isGM && TrapEditor.open.has(h.uuid)   // TRP-123: its window is open
  }));
}

/**
 * TRP-121: does this client draw the traps by piece? A GM's only, unless that GM switched it off on this computer — and only where the
 * core's smooth graphics (the dashed line) exist; without them the red and mauve outline stays.
 */
export const byPiece = () => game.user.isGM && !!PIXI.smooth?.SmoothGraphics && (setting("trapPieceColors") !== false);

/** Without the colours by piece, the highlight key shows the GM what is still hidden, out of combat only. */
const keyHeld = () => active && !inCombat() && game.user.isGM;

/**
 * TRP-121, TRP-122: every trap piece of the viewed level — regions, tiles and tokens (with their polygons), then the trapped doors. A region
 * keeps its own shape here, never the outline of the tile inside it: a created trap has its origin's image inside its trigger and its
 * area, and the three would be drawn on one another. An origin region on its trigger's squares is drawn a little inside (TRP-128).
 */
const PIECE_NAMES = Object.freeze({ trigger: "TrapEditor.Card.Trigger", origin: "TrapEditor.Card.Origin", area: "TrapEditor.Card.Area" });

/** The GM never asked for the region under a trap token: nothing drawn for it, the token is there (TRP-144), its window open or not (TRP-179). */
const gmStates = () => trapStates().map(t => (t.own
  ? { ...t, trigger: (t.trigger === t.own) ? null : t.trigger, effect: (t.effect === t.own) ? null : t.effect } : t));

function piecesToDraw() {
  // TRP-123: each piece of the trap whose window is open is named on the scene; with the highlight key, every trap's.
  const named = p => (((p.state === "edit") || keyHeld()) ? loc(PIECE_NAMES[p.role]) : null);
  const own = place => ((place.documentName === "Region") ? (place.polygons ?? []).map(p => p.points) : placePolygons(place));
  const pieces = insetOrigins(trapPiecesToDraw(gmStates(), { visible: place => placeViewed(place) && placeSeen(place) })
    .map(p => ({ ...p, polygons: own(p.place), label: named(p) })));
  const doors = [];
  for ( const h of trappedThings(canvas.scene) ) {
    if ( !h.wall || !wallViewed(h.wall) || !doorSeen(h.wall) ) continue;
    const state = pieceState({ known: handleKnown(h), disarmed: !!h.trap.disarmed, masked: trapMasked(h) });
    doors.push({ place: h.wall, role: "trigger", state, color: TRAP_PIECE_COLORS.trigger, halo: null, ends: wallEnds(h.wall) });
  }
  return { pieces, doors };
}

/**
 * What is drawn of the traps on the viewed level (doors are drawn apart, `doorsToDraw`): spotted triggers and origins in red, the
 * effect area in red too while armed (lot 3c, TRP-21, TRP-86), and with `concealedToo` (the GM, key held) what is still hidden, in
 * mauve. 0.17.0: for a player, only what their character sees — otherwise the spotted traps of the whole map clutter the view.
 * @returns {{ place: RegionDocument|TileDocument|TokenDocument, color: number, style: "solid"|"effect" }[]}
 */
function trapsToDraw(concealedToo=false) {
  return trapDrawPlan(trapStates(), { concealedToo, visible: place => placeViewed(place) && placeSeen(place) });
}

/**
 * The polygons of a trap's place: a tile's outline, a token's squares, or a region — along its own shape (`shape` "own": a trigger
 * creatures walk on, an effect area) or along the image standing in it (core/trap-draw.mjs).
 */
function placePolygons(place, shape="image") {
  if ( place.documentName === "Tile" ) return [tileOutline(place)];
  // A trap token (0.17.0): the frame of its squares.
  if ( place.documentName === "Token" ) {
    const r = place.object?.bounds;
    return r ? [[r.x, r.y, r.right, r.y, r.right, r.bottom, r.x, r.bottom]] : [];
  }
  if ( shape === "own" ) return (place.polygons ?? []).map(p => p.points);
  // Its own image only: the source region's linked image, or the image of a trapped object's zone — never the image of another
  // piece of the trap that merely stands inside it (regionOwnTiles leaves out a trap's source image, and a created trap's regions).
  const image = sourceTile(place) ?? regionOwnTiles(place).find(t => t.object?.visible) ?? null;
  return image?.object?.visible ? [tileOutline(image)] : (place.polygons ?? []).map(p => p.points);
}

/** Is a door on the viewed level? */
const wallViewed = wall => !canvas.level || (typeof wall.includedInLevel !== "function") || wall.includedInLevel(canvas.level.id);

/** The doors with a spotted trap (permanent red); with `concealedToo`, the GM also sees those with a still hidden trap. */
function doorsToDraw(concealedToo=false) {
  return trappedThings(canvas.scene).filter(h => h.wall && !h.trap.disarmed && (concealedToo || !trapMasked(h)) && wallViewed(h.wall) && doorSeen(h.wall)
    && (handleKnown(h) || (concealedToo && concealed(h.hidden))));
}

/** A trapped door: a thick line along the wall. */
function drawDoor(g, wall, color) {
  const [a, b] = wallEnds(wall);
  g.lineStyle({ width: 14, color, alpha: 0.25, cap: PIXI.LINE_CAP.ROUND });
  g.moveTo(a.x, a.y).lineTo(b.x, b.y);
  g.lineStyle({ width: 5, color, alpha: 0.95, cap: PIXI.LINE_CAP.ROUND });
  g.moveTo(a.x, a.y).lineTo(b.x, b.y);
}

/** The corpses that can be searched, visible to this client. */
function corpsesToDraw() {
  if ( !game.user.isGM && (setting("whoLoots") === "gm") ) return [];
  return (canvas.tokens?.placeables ?? []).filter(t => t.visible && !t.document.isSecret && searchableCorpse(t.document) && t.actor
    && (!lootView(t.actor).empty || (setting("autoTreasure") && mayHaveTreasure(t.actor))));
}

/** The outline of a tile's image, cached as long as it neither moves nor changes image. */
function tileOutline(tile) {
  const key = [tile.id, tile.texture?.src, tile.x, tile.y, tile.width, tile.height, tile.rotation].join("|");
  if ( !shapes.has(key) ) shapes.set(key, tileShape(tile).points);
  return shapes.get(key);
}

/** The polygons to draw for a region: the outline of its visible tile if there is one, otherwise its own polygons. */
function regionPolygons(region) {
  const tile = tilesIn(region).find(t => t.object?.visible);
  if ( tile ) return [tileOutline(tile)];
  return (region.polygons ?? []).map(p => p.points);
}

/* ---- dessin ---- */

function ensureLayer() {
  if ( layer && !layer.destroyed && layer.parent ) return layer;
  layer = new PIXI.Container();
  layer.name = "darsh-loot.highlight";
  layer.eventMode = "none";
  layer.interactiveChildren = false;
  canvas.interface.addChild(layer);
  return layer;
}

/** A luminous edging: a wide pale line, a thin crisp line, a very light veil. `holes`: left out of the veil, outlined too. */
function drawOutline(g, points, color, holes=[]) {
  if ( !points || (points.length < 6) ) return;
  g.lineStyle({ width: 10, color, alpha: 0.18, join: PIXI.LINE_JOIN.ROUND });
  g.drawPolygon(points);
  g.lineStyle({ width: 3, color, alpha: 0.95, join: PIXI.LINE_JOIN.ROUND });
  g.beginFill(color, 0.1);
  g.drawPolygon(points);
  for ( const hole of holes ) { g.beginHole(); g.drawPolygon(hole); g.endHole(); }
  g.endFill();
  for ( const hole of holes ) g.drawPolygon(hole);
}

/** Is what the mouse hovers drawn now? Not while the key already makes everything glow. */
const hovering = () => !(active && !inCombat()) && !!hovered && !hovered.destroyed;

/**
 * TRP-182: the squares of the hovered trap token when nothing can attack it; null otherwise. The red outline is the squares to avoid, and also
 * reads as an enemy's frame under the mouse: while it is pointed at, such a trap takes the outline of an object one can act on instead.
 */
function harmlessHover() {
  if ( !hovering() ) return null;
  const token = (hovered.documentName === "Token") ? hovered : canvas.scene.tokens.get(hovered.getFlag?.(MODULE_ID, "trapToken"));
  return (token && !engineAttackable(token)) ? autoRegionOf(token) : null;
}

/** TRP-170: what is drawn in red (or mauve) of the traps: one look, one outline around all the squares of a colour. */
function avoidShapes(concealedToo=false) {
  const neutral = harmlessHover();
  const list = trapsToDraw(concealedToo).filter(t => t.place !== neutral);
  return [...new Set(list.map(t => t.color))].flatMap(color => unitePlaces(list.filter(t => t.color === color).map(t => placePolygons(t.place, t.shape)))
    .map(shape => ({ ...shape, color })));
}

/** The hover: a thin pale line, a barely visible veil. */
function drawHover(g, place) {
  if ( place.documentName === "Token" ) {
    const t = place.object;
    if ( !t?.visible ) return;
    g.lineStyle({ width: 2, color: COLORS.zone, alpha: 0.35 });
    g.beginFill(COLORS.zone, 0.05);
    g.drawCircle(t.center.x, t.center.y, Math.max(t.w, t.h) / 2);
    g.endFill();
    return;
  }
  const polygons = (place.documentName === "Tile") ? [tileOutline(place)] : regionPolygons(place);
  for ( const points of polygons ) {
    if ( !points || (points.length < 6) ) continue;
    g.lineStyle({ width: 2, color: COLORS.zone, alpha: 0.35, join: PIXI.LINE_JOIN.ROUND });
    g.beginFill(COLORS.zone, 0.05);
    g.drawPolygon(points);
    g.endFill();
  }
}

/**
 * What the mouse hovers (runtime/pointer.mjs, only what has a cursor: visible, interactive): redrawn when it changes. In combat too since
 * 0.25.0 — the pointer then only gives what `combatLoot` opens. Not while the key already makes everything glow.
 */
export function setHover(place) {
  const next = place || null;
  if ( next === hovered ) return;
  hovered = next;
  redraw();
}

function drawCorpse(g, token) {
  const { x, y } = token.center;
  const r = Math.max(token.w, token.h) / 2;
  g.lineStyle({ width: 10, color: COLORS.zone, alpha: 0.18 });
  g.drawCircle(x, y, r);
  g.lineStyle({ width: 3, color: COLORS.zone, alpha: 0.95 });
  g.drawCircle(x, y, r);
}

/** Redraws (or erases) the highlight. */
export function redraw() {
  if ( !canvas.ready ) return;
  const container = ensureLayer();
  for ( const child of container.removeChildren() ) child.destroy({ children: true });
  const g = new PIXI.Graphics();
  g.eventMode = "none";
  const pieces = byPiece() ? piecesToDraw() : null, neutral = pieces ? null : harmlessHover();
  // Always: the spotted traps, in red (the GM also sees, in mauve with the key, those still hidden).
  if ( !pieces ) {
    for ( const { outer, holes, color } of avoidShapes(keyHeld()) ) drawOutline(g, outer, color, holes);
    for ( const h of doorsToDraw() ) drawDoor(g, h.wall, COLORS.trap);
  }
  if ( active && !inCombat() ) {
    for ( const { region, color } of zonesToDraw(canvas.scene) ) {
      for ( const points of regionPolygons(region) ) drawOutline(g, points, color);
    }
    if ( game.user.isGM && !pieces ) {
      for ( const h of doorsToDraw(true) ) if ( !handleKnown(h) ) drawDoor(g, h.wall, COLORS.concealed);
    }
    for ( const token of corpsesToDraw() ) drawCorpse(g, token);
  } else if ( neutral ) {
    for ( const points of placePolygons(neutral, "own") ) drawOutline(g, points, COLORS.zone);
  } else if ( hovering() ) {
    try { drawHover(g, hovered); } catch(err) { hovered = null; }
  }
  container.addChild(g);
  // TRP-121: the GM's traps, by piece, over the rest.
  if ( pieces ) container.addChild(trapPieceGraphics(pieces.pieces, pieces.doors));
  // TRP-123: the trap window's layout preview follows what moved on the scene.
  refreshAreaPreview();
}

function onHighlight(on) {
  active = !!on;
  redraw();
}

/** The width and height of what a piece draws, in pixels (null for a door's stroke): read by the scenarios. */
function sizeOf(polygons) {
  const xs = (polygons ?? []).flatMap(p => p.filter((_, i) => i % 2 === 0));
  const ys = (polygons ?? []).flatMap(p => p.filter((_, i) => i % 2 === 1));
  return xs.length ? [Math.round(Math.max(...xs) - Math.min(...xs)), Math.round(Math.max(...ys) - Math.min(...ys))] : null;
}

/**
 * What is drawn, for the tests: number of areas and corpses. `traps`, `effects` and `doors` count the players' outline (what
 * this client would draw without the GM's colours), `outline` what each of them is drawn along and its size, `avoid` the outlines really drawn, one around squares that touch (TRP-170); `harmless`, the hovered trap's squares not drawn in red (TRP-182); `pieces` (TRP-121) lists what a GM's client draws by piece, null otherwise.
 */
export function highlightState() {
  const traps = trapsToDraw();
  const roleOf = color => Object.keys(TRAP_PIECE_COLORS).find(k => TRAP_PIECE_COLORS[k] === color) ?? null;
  const drawnPieces = byPiece() ? piecesToDraw() : null;
  const pieces = drawnPieces ? [...drawnPieces.pieces, ...drawnPieces.doors]
    .map(p => ({ uuid: p.place.uuid, role: p.role, state: p.state, halo: (p.halo === null) ? null : roleOf(p.halo), size: sizeOf(p.polygons) })) : null;
  return { active, combat: inCombat(), traps: traps.filter(t => (t.style === "solid") && (t.color === COLORS.trap)).length,
    effects: traps.filter(t => t.style === "effect").length, doors: doorsToDraw().length, zones: active ? zonesToDraw(canvas.scene).length : 0,
    corpses: active ? corpsesToDraw().length : 0, pieces, areaPreview: areaPreviewState(), harmless: harmlessHover()?.uuid ?? null,
    avoid: avoidShapes().map(s => ({ size: sizeOf([s.outer]), holes: s.holes.length })),
    outline: traps.map(t => ({ uuid: t.place.uuid, style: t.style, shape: t.shape, size: sizeOf(placePolygons(t.place, t.shape)) })),
    drawn: (layer?.children ?? []).reduce((n, child) => n + (child.geometry?.graphicsData?.length ?? 0), 0) };
}

/** How long a burst of document updates is gathered before the one redraw it gets (ms). */
const REDRAW_MS = 50;
const redrawLater = coalesce(() => redraw(), REDRAW_MS);

export function registerHighlight() {
  route("highlightObjects", "highlight", onHighlight);
  route("canvasReady", "highlight", () => { layer = null; active = false; hovered = null; shapes.clear(); redraw(); });
  route("canvasTearDown", "highlight", () => { layer = null; active = false; hovered = null; });
  // TRP-121: this client's setting changed (runtime/settings.mjs).
  route(`${MODULE_ID}.trapPieceColors`, "highlight", () => redraw());
  // As long as the key is held: what changes before one's eyes (emptied chest, found hiding place, death, combat).
  for ( const hook of ["updateRegionBehavior", "createRegionBehavior", "deleteRegionBehavior", "createRegion", "deleteRegion", "updateRegion", "updateTile", "updateToken",
    "updateWall", "deleteWall",
    "updateActor", "createActiveEffect", "deleteActiveEffect", "updateCombat", "deleteCombat", "createCombat",
    // Lot 3c review: a trap re-armed by its delay shows its red area again as world time passes (`armedAt`).
    "updateWorldTime"] ) {
    // Spotted traps are drawn permanently: always redraw (it is only one line per area).
    // Lot 0 (audit of 2026-11-26, defect 23): but not once per event — `updateToken` and `updateActor` fire for the whole world,
    // in bursts (a combat round, a movement), and each one redrew every outline. A burst now gives one redraw (core/pace.mjs).
    route(hook, "highlight", redrawLater);
  }
  // 0.17.0: what a player sees changes when their tokens move or a door opens — the spotted traps follow their sight.
  const redrawSoon = foundry.utils.debounce(() => redraw(), 60);
  route("sightRefresh", "highlight", () => { if ( !game.user.isGM ) redrawSoon(); });
}
