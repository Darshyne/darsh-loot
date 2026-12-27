/**
 * TRP-165: the fixed direction of a trap that strikes with its attack's own line or cone — « Orient the shot… », and what the GM sees of a
 * declared direction: an arrow at the edge of the trap token, always (whatever the trap's state, a hidden one included), and the whole
 * area while the mouse is over the token.
 *
 * Drawn on this client only, on the canvas's interface group, above the tokens: nothing is written on the scene, and every way in stops
 * at `game.user.isGM`, so that a player's client never makes either. The trap's open window shows the direction chosen in it.
 */
import { loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { ATTACK_AREA, strikesWithArea, shotArrow } from "../core/trap-attack-area.mjs";
import { TRAP_PIECE_COLORS } from "../core/trap-draw.mjs";
import { tokenAims, tokenBox, layAttackArea } from "../adapter/trap-attack-area.mjs";
import { isTrapToken, trapHandle } from "../adapter/trapped.mjs";
import { attackAreaGraphics } from "./trap-attack-area.mjs";
import { aimDirection, trapAimOpen } from "./trap-aim.mjs";
import { TrapEditor } from "../apps/trap-editor.mjs";

/** The names of what is drawn (read by the scenarios on both clients). */
const ARROWS = "dlo-trap-shot-arrows", AREA = "dlo-trap-shot-area";

let arrows = null, hovered = null;

function drop(graphics) {
  if ( graphics && !graphics.destroyed ) graphics.destroy({ children: true });
  return null;
}

/** The handle as its open window has it now, else as it is stored; null when it has no fixed direction in use. */
function shotOf(token) {
  if ( !isTrapToken(token) ) return null;
  const h = trapHandle(token);
  const app = [...TrapEditor.open.values()].find(a => a.carrier.doc === token), draft = app?.draft;
  if ( draft && (app.area?.id !== ATTACK_AREA) ) return null;   // another area chosen in it
  if ( draft ) h.trap = { ...h.trap, activity: draft.activity ?? "", effectOn: draft.effectOn, effectRegion: draft.effectRegion, direction: draft.direction };
  return ((h.trap.direction !== null) && strikesWithArea(h.trap) && tokenAims(token, h.trap.activity)) ? h : null;
}

const onScreen = token => !token._source.level || (canvas.scene.levels?.get(token._source.level)?.isView ?? true);

/** Draws the arrows again. Called at each change of a token, and of the trap window (runtime/trap-area.mjs `refreshAreaPreview`). */
export function refreshShotArrows() {
  arrows = drop(arrows);
  if ( !game.user.isGM || !canvas.ready ) return;
  const shots = canvas.scene.tokens.filter(onScreen).map(shotOf).filter(Boolean);
  if ( !shots.length ) return;
  arrows = new PIXI.Graphics();
  arrows.name = ARROWS;
  arrows.eventMode = "none";
  arrows.lineStyle(3, 0x000000, 0.8).beginFill(TRAP_PIECE_COLORS.area, 0.95);
  for ( const h of shots ) arrows.drawPolygon(shotArrow(tokenBox(h.token), h.trap.direction));
  arrows.endFill();
  canvas.interface.addChild(arrows);
}

/** The whole area, as far as the walls, while the mouse is over the trap token. */
function onHover(object, over) {
  hovered = drop(hovered);
  if ( !over || !game.user.isGM || !canvas.ready || trapAimOpen() ) return;
  const h = shotOf(object.document), area = h && layAttackArea(h);
  if ( !area?.region ) return;
  hovered = attackAreaGraphics(area.region);
  hovered.name = AREA;
  canvas.interface.addChild(hovered);
}

/** What this client's canvas really holds, by name: arrows, area (read by the scenarios, at the GM's and at a player's). */
export const shotDrawn = () => ({ arrows: canvas.interface.children.some(c => c.name === ARROWS), area: canvas.interface.children.some(c => c.name === AREA) });

/**
 * « Orient the shot… » on a placed trap: the GM aims, the direction is stored. Given up: nothing changes.
 * @param {object} h   the trap's handle (adapter/trapped.mjs)
 * @returns {Promise<boolean>}
 */
export async function orientShot(h) {
  if ( !game.user.isGM || !h?.token ) return false;
  const direction = await aimDirection(h.token, h.trap.activity);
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
      if ( (token.parent !== canvas.scene) || !isTrapToken(token) ) return;
      hovered = drop(hovered);
      refreshShotArrows();
    });
  }
  route("hoverToken", "trap: area of the shot", onHover);
  if ( canvas.ready ) refreshShotArrows();
}
