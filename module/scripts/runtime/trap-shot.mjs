/**
 * TRP-165: the fixed direction of a trap that strikes with its attack's own line or cone — « Orient the shot… », and what the GM sees of a
 * declared direction: an arrow at the edge of the trap token, always (whatever the trap's state, a hidden one included), and the whole
 * area while the mouse is over the token.
 *
 * Drawn on this client only, on the canvas's interface group: nothing is written on the scene, and every way in stops at
 * `game.user.isGM`, so that a player's client never makes either. The trap's open window shows the direction chosen in it, the gesture
 * (runtime/trap-orient.mjs) the one being chosen.
 *
 * TRP-183, TRP-185, TRP-187: the arrow keeps a readable size zoomed out, stands above the area and the tokens in its own casing, steps past
 * the name written under the token while it shows, and carries the trap's state icon at its tail while a creature stands on the trap.
 */
import { loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { ATTACK_AREA, strikesWithArea } from "../core/trap-attack-area.mjs";
import { shotArrow, arrowScale, overlap } from "../core/trap-shot-mark.mjs";
import { TRAP_PIECE_COLORS } from "../core/trap-draw.mjs";
import { tokenAims, tokenBox, layAttackArea } from "../adapter/trap-attack-area.mjs";
import { isTrapToken, trapHandle } from "../adapter/trapped.mjs";
import { attackAreaGraphics, keepNamesClearOf } from "./trap-attack-area.mjs";
import { trapAimOpen } from "./trap-aim.mjs";
import { aimDirection, orientingShot } from "./trap-orient.mjs";
import { tokenTrap, tokenState, stateIcon } from "./trap-token-state.mjs";
import { TrapEditor } from "../apps/trap-editor.mjs";

/** The names of what is drawn (read by the scenarios on both clients). */
const ARROWS = "dlo-trap-shot-arrows", AREA = "dlo-trap-shot-area";

let arrows = null, hovered = null;
/** What the arrows drawn now are: `[{ id, direction, points, chip, scale, names }]`, and the tokens whose name they step past. */
let marks = [];

function drop(graphics) {
  if ( graphics && !graphics.destroyed ) graphics.destroy({ children: true });
  return null;
}

/** The handle as its open window has it now, else as it is stored; null when it has no fixed direction in use. */
function shotOf(token) {
  if ( !isTrapToken(token) ) return null;
  const h = trapHandle(token);
  const turning = orientingShot();
  if ( turning?.token === token ) return (turning.direction === null) ? null : Object.assign(h, { trap: { ...h.trap, direction: turning.direction } });
  const app = [...TrapEditor.open.values()].find(a => a.carrier.doc === token), draft = app?.draft;
  if ( draft && (app.area?.id !== ATTACK_AREA) ) return null;   // another area chosen in it
  if ( draft ) h.trap = { ...h.trap, activity: draft.activity ?? "", effectOn: draft.effectOn, effectRegion: draft.effectRegion, direction: draft.direction };
  return ((h.trap.direction !== null) && strikesWithArea(h.trap) && tokenAims(token, h.trap.activity)) ? h : null;
}

const onScreen = token => !token._source.level || (canvas.scene.levels?.get(token._source.level)?.isView ?? true);

/** The creatures standing on this trap's squares, as this client's canvas has them. */
function standingOn(token) {
  const box = tokenBox(token);
  return canvas.scene.tokens.filter(t => (t !== token) && t.actor && !isTrapToken(t) && (t._source.level === token._source.level) && overlap(tokenBox(t), box));
}

/** The name the core writes under a token, when it shows: its rectangle on the scene. */
function nameBox(token) {
  const plate = token.object?.nameplate;
  if ( !plate?.visible || !token.object.visible ) return null;
  const { x, y } = token._source;
  return { x: x + plate.x - (plate.width / 2), y: y + plate.y, width: plate.width, height: plate.height };
}

/** The trap's state icon on a dark disc, as in its corner (runtime/trap-token-look.mjs), ringed in the colour of the arrow. */
function drawChip(box, g, { x, y, radius }, unit, src) {
  g.lineStyle(unit * 0.035, TRAP_PIECE_COLORS.area, 1).beginFill(0x111111, 0.9).drawCircle(x, y, radius - (unit * 0.02)).endFill();
  const texture = foundry.canvas.getTexture(src);
  if ( !texture ) return void foundry.canvas.loadTexture(src).then(found => { if ( found ) refreshShotArrows(); });
  const icon = box.addChild(new PIXI.Sprite(texture));
  icon.anchor.set(0.5);
  icon.width = icon.height = radius * 1.5;
  icon.position.set(x, y);
}

/** One arrow: a light edge, a dark casing, the « Hits » colour inside, so that it reads on any map and on its own area. */
function drawArrow(box, h) {
  const { token, trap: { direction } } = h, squares = tokenBox(token), people = standingOn(token), scale = arrowScale(squares, canvas.stage.scale.x);
  const names = [token, ...people], avoid = names.map(nameBox).filter(Boolean);
  const { points, chip, unit } = shotArrow(squares, direction, { scale, chip: people.length > 0, avoid });
  const g = box.addChild(new PIXI.Graphics());
  for ( const [width, color] of [[0.11, 0xffffff], [0.07, 0x000000]] ) g.lineStyle({ width: unit * width, color, join: PIXI.LINE_JOIN.ROUND }).drawPolygon(points);
  g.lineStyle(0).beginFill(TRAP_PIECE_COLORS.area).drawPolygon(points).endFill();
  if ( chip ) drawChip(box, g, chip, unit, stateIcon(tokenState(tokenTrap(token) ?? h)));
  marks.push({ id: token.id, direction, points, chip, scale, names: names.map(t => ({ token: t, shown: !!nameBox(t) })) });
}

/** Draws the arrows again. Called at each change of a token, and of the trap window (runtime/trap-area.mjs `refreshAreaPreview`). */
export function refreshShotArrows() {
  arrows = drop(arrows);
  marks = [];
  if ( !game.user.isGM || !canvas.ready ) return;
  const shots = canvas.scene.tokens.filter(onScreen).map(shotOf).filter(Boolean);
  if ( !shots.length ) return;
  arrows = new PIXI.Container();
  arrows.name = ARROWS;
  arrows.eventMode = "none";
  arrows.zIndex = canvas.tokens.zIndex + 1;   // over the area, and over a token next to the trap, which erases what is under it
  for ( const h of shots ) drawArrow(arrows, h);
  canvas.interface.addChild(arrows);
}

/** What the name of an area stays clear of: the arrows and the names shown. */
function markBoxes() {
  const around = ({ points }) => {
    const xs = points.filter((_, i) => !(i % 2)), ys = points.filter((_, i) => i % 2), x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  };
  return [...marks.map(around), ...canvas.scene.tokens.map(nameBox).filter(Boolean)];
}

/** The view moved: an arrow of another size at another zoom, the area's name back in what is seen of it. */
function onPan() {
  if ( !canvas.ready ) return;
  if ( marks.some(m => { const t = canvas.scene.tokens.get(m.id); return t && (arrowScale(tokenBox(t), canvas.stage.scale.x) !== m.scale); }) ) refreshShotArrows();
  hovered?.placeName();
}

/** The name under a trap, or under who stands on it, just showed or went. */
function onRefreshToken(object) {
  const mark = marks.find(m => m.names.some(n => (n.token === object.document) && (n.shown !== !!nameBox(n.token))));
  if ( !mark ) return;
  refreshShotArrows();
  hovered?.placeName();
}

/** The whole area, as far as the walls, while the mouse is over the trap token. */
function onHover(object, over) {
  hovered = drop(hovered);
  if ( !over || !game.user.isGM || !canvas.ready || trapAimOpen() || orientingShot() ) return;
  const h = shotOf(object.document), area = h && layAttackArea(h);
  if ( !area?.region ) return;
  hovered = attackAreaGraphics(area.region);
  hovered.name = AREA;
  canvas.interface.addChild(hovered);
}

/** What this client's canvas really holds, by name: arrows, area (read by the scenarios, at the GM's and at a player's). */
export const shotDrawn = () => ({ arrows: canvas.interface.children.some(c => c.name === ARROWS), area: canvas.interface.children.some(c => c.name === AREA) });
/** The detail of it, for the scenarios: each arrow, and where the name of the hovered area is written. */
export const shotMarks = () => ({ arrows: marks.map(({ names, ...m }) => ({ ...m, clearOf: names.filter(n => n.shown).map(n => n.token.id) })), name: hovered?.placeName() ?? null });

/** The gesture of « Orient the shot… », the arrow turning with it: the direction, or null. */
export function aimShot(token, id="") {
  hovered = drop(hovered);
  return aimDirection(token, id, refreshShotArrows);
}

/**
 * « Orient the shot… » on a placed trap: the GM aims, the direction is stored. Given up: nothing changes.
 * @param {object} h   the trap's handle (adapter/trapped.mjs)
 * @returns {Promise<boolean>}
 */
export async function orientShot(h) {
  if ( !game.user.isGM || !h?.token ) return false;
  const direction = await aimShot(h.token, h.trap.activity);
  if ( direction === null ) return false;
  await h.update({ direction });
  log.info(`trap ${h.name}: its shot leaves at ${direction}°`);
  return true;
}

/**
 * The entries of a trap token's menu, ready to push: none for a trap whose effect is not its attack's own line or cone.
 * @param {object} h   the trap's handle
 * @returns {{ icon: string, label: string, run: Function }[]}
 */
export function shotEntries(h) {
  if ( !game.user.isGM || !h?.token || !strikesWithArea(h.trap) || !tokenAims(h.token, h.trap.activity) ) return [];
  const entries = [{ icon: "fa-solid fa-location-arrow", label: loc("TrapAttack.Aim.Orient"), run: () => orientShot(h) }];
  if ( h.trap.direction !== null ) entries.push({ icon: "fa-solid fa-crosshairs", label: loc("TrapAttack.Aim.Release"), run: () => h.update({ direction: null }) });
  return entries;
}

export function registerTrapShot() {
  route("canvasReady", "trap: direction of the shot", () => { hovered = drop(hovered); refreshShotArrows(); });
  route("canvasTearDown", "trap: direction of the shot", () => { hovered = drop(hovered); arrows = drop(arrows); });
  for ( const hook of ["createToken", "updateToken", "deleteToken"] ) {
    route(hook, "trap: direction of the shot", token => {
      if ( (token.parent !== canvas.scene) || (!isTrapToken(token) && !marks.length) ) return;
      if ( isTrapToken(token) ) hovered = drop(hovered);
      refreshShotArrows();   // a creature too: it steps on a trap, or off it
    });
  }
  route("hoverToken", "trap: area of the shot", onHover);
  route("refreshToken", "trap: direction of the shot", onRefreshToken);
  route("canvasPan", "trap: direction of the shot", onPan);
  keepNamesClearOf(markBoxes);
  if ( canvas.ready ) refreshShotArrows();
}
