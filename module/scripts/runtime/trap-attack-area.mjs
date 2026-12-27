/**
 * TRP-157: a trap token that strikes with its attack's own area — what happens around the geometry
 * (adapter/trap-attack-area.mjs):
 * - at the drop, that effect is the default of a trap whose attack has an area;
 * - when it goes off: the creature that set it off is waited for (it is still walking), then the area flashes on the GM's scene. The
 *   players see nothing drawn: the chat card names who is hit, as for any trap;
 * - in the trap window: whether the choice is offered (the direction of the shot: runtime/trap-shot.mjs);
 * - the trap token is not an attacker like another: standing in a wall, hidden, it gains no Advantage and its targets no cover.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { route } from "./router.mjs";
import { strikesWithArea, effectAtDrop, isDirectional } from "../core/trap-attack-area.mjs";
import { TRAP_PIECE_COLORS } from "../core/trap-draw.mjs";
import { tokenArea, tokenBox } from "../adapter/trap-attack-area.mjs";
import { isTrapToken } from "../adapter/trapped.mjs";
import { engineForgetAttacker } from "../adapter/engine.mjs";
import { nameSpot } from "../core/trap-shot-mark.mjs";
import { trapPieceGraphics, pieceName } from "./trap-piece-draw.mjs";

/* ---- at the drop ---- */

function onPreCreateToken(token, data, options) {
  if ( options?.dloTrapDelete || !token.parent || !isTrapToken(token) ) return;
  const own = data.flags?.[MODULE_ID] ?? {};
  const model = game.actors.get(token.actorId)?.prototypeToken?.flags?.[MODULE_ID]?.trap;
  const raw = token.getFlag(MODULE_ID, "trap") ?? {};
  const effect = effectAtDrop(raw, model, { known: own.trapObject === true, hasArea: !!tokenArea(token, raw.activity) });
  if ( effect ) token.updateSource({ [`flags.${MODULE_ID}.trap.effectOn`]: effect });
}

/* ---- when it goes off ---- */

/** Still for this long, a creature has stopped (ms); past the second one, the trap does not wait any more. */
const STILL_MS = 600;
const WAIT_MS = 2500;
const place = t => [t._source.x, t._source.y, t._source.elevation].join();

/**
 * Whoever sets a trap off is stopped in mid-walk and put back on their square (runtime/traps.mjs `snapToCell`): a line aimed at them, a
 * sphere centred on them must wait for it. Other effects do not wait.
 */
export async function settled(h, triggerer) {
  const token = triggerer?.document ?? triggerer;
  if ( !h?.token || !token?._source || !strikesWithArea(h.trap) ) return;
  const end = Date.now() + WAIT_MS;
  let last = place(token), since = Date.now();
  while ( (Date.now() - since < STILL_MS) && (Date.now() < end) ) {
    await new Promise(resolve => setTimeout(resolve, 100));
    const now = place(token);
    if ( now !== last ) { last = now; since = Date.now(); }
  }
}

const FLASH_MS = 3000;
let flashed = null;
/** The areas still drawn. */
const flashing = new Set();
const endFlash = g => { flashing.delete(g); if ( !g.destroyed ) g.destroy({ children: true }); };

/** The last area that flashed on this client: `{ points, at }`, read by the scenarios. */
export const attackFlashState = () => flashed;

/** The squares whose middle is in the area, as flat lists of points. */
function squaresIn(region) {
  const grid = canvas.grid, squares = [];
  if ( grid.isGridless ) return squares;
  const [i0, j0, i1, j1] = grid.getOffsetRange(region.bounds);
  for ( let i = i0; i < i1; i++ ) for ( let j = j0; j < j1; j++ ) {
    if ( region.polygonTree.testPoint(grid.getCenterPoint({ i, j })) ) squares.push(grid.getVertices({ i, j }).flatMap(p => [p.x, p.y]));
  }
  return squares;
}

let otherMarks = () => [];
/** Rectangles the name of an area stays clear of besides the tokens, as they are now (runtime/trap-shot.mjs: the arrows, the names shown). */
export const keepNamesClearOf = read => { otherMarks = read; };

/** What the screen shows of the scene, without the edges the interface covers. */
function shownView() {
  const { width, height } = canvas.app.screen, margin = 0.08;
  const a = canvas.stage.worldTransform.applyInverse(new PIXI.Point(width * margin, height * margin));
  const b = canvas.stage.worldTransform.applyInverse(new PIXI.Point(width * (1 - margin), height * (1 - margin)));
  return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
}

/**
 * The area of a trap's attack for the GM: drawn as the effect area of a trap being edited, with the squares it takes. Its name is written
 * in it (TRP-186), clear of the tokens and of the arrows: `placeName` finds its place again when the view has moved.
 */
export function attackAreaGraphics(region) {
  const polygons = region.polygons.map(p => [...p.points]);
  const g = trapPieceGraphics([{ polygons, role: "area", color: TRAP_PIECE_COLORS.area, state: "edit", style: "solid", halo: null }], []);
  g.lineStyle({ width: 1, color: TRAP_PIECE_COLORS.area, alpha: 0.6 });
  for ( const points of squaresIn(region) ) g.beginFill(TRAP_PIECE_COLORS.area, 0.15).drawPolygon(points).endFill();
  const name = g.addChild(pieceName(loc("TrapEditor.Card.Area"), TRAP_PIECE_COLORS.area));
  const size = { width: name.width, height: name.height };
  g.placeName = () => {
    const tokens = canvas.tokens.placeables.filter(t => t.visible).map(t => tokenBox(t.document));
    const spot = polygons.length ? nameSpot(polygons, shownView(), [...tokens, ...otherMarks()], size) : null;
    name.visible = !!spot;
    if ( spot ) { name.scale.set(spot.scale); name.position.set(spot.x, spot.y); }
    return spot && { x: spot.x, y: spot.y, width: size.width * spot.scale, height: size.height * spot.scale };
  };
  g.placeName();
  return g;
}

/** The area as it went off, a few seconds on the GM's scene. Nothing is written. */
export function flashAttackArea(region) {
  const polygons = (region?.polygons ?? []).map(p => [...p.points]);
  if ( !game.user.isGM || !canvas.ready || !polygons.length || (canvas.scene !== region.parent) ) return;
  const g = attackAreaGraphics(region);
  canvas.interface.addChild(g);
  flashed = { points: polygons, at: Date.now() };
  flashing.add(g);
  setTimeout(endFlash, FLASH_MS, g);
}

/** The speaker of a trap token's messages, without its token: the engine then measures no cover from the trap's place. */
const speakerOf = (activity, token) => ({ scene: null, token: null, actor: activity.actor?.id ?? null, alias: token.name });

/**
 * The usage message of a trap token's activity, its token left out of the judgement as a zone trap has none. An area judged by a save
 * keeps it: the engine measures no cover from the caster of an area, and an animation module finds where the trap stands.
 */
export function withoutAttacker(message, activity, token) {
  if ( !token || ((activity.type !== "attack") && activity.target?.template?.type) ) return message;
  return foundry.utils.mergeObject(message, { data: { speaker: speakerOf(activity, token), flags: { [MODULE_ID]: { trapStrike: token.uuid } } } });
}

/** After the engine's own listener (registered at its « init »; this one at « ready »). */
function onPreRollAttack(config, dialog, message) {
  const strike = game.messages.get(message?.data?.system?.origin)?.getFlag(MODULE_ID, "trapStrike");
  const token = strike ? fromUuidSync(strike, { strict: false }) : null;
  if ( !token ) return;
  engineForgetAttacker(config, message);
  message.data.speaker = speakerOf(config.subject, token);
}

/* ---- the trap window ---- */

/**
 * What the window asks for its draft: has this token's attack an area (`found`), a line or a cone (`directional`)?
 * @returns {{ found: boolean, directional: boolean }|null}  null: not a trap token
 */
export function attackAreaInfo(carrier, draft) {
  if ( carrier?.kind !== "token" ) return null;
  const area = tokenArea(carrier.doc, draft?.activity ?? "");
  return { found: !!area, directional: isDirectional(area?.shape) };
}

export function registerTrapAttackArea() {
  route("preCreateToken", "trap token: its attack's own area", onPreCreateToken);
  route("dnd5e.preRollAttackV2", "trap token: not an attacker like another", onPreRollAttack);
  route("canvasTearDown", "trap token: its attack's own area", () => flashing.forEach(endFlash));   // canvas.interface outlives the scene
}
