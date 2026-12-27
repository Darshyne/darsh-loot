/**
 * TRP-157, TRP-158: a trap token that strikes with its attack's own area — what happens around the geometry
 * (adapter/trap-attack-area.mjs):
 * - at the drop, that effect is the default of a trap whose attack has an area;
 * - when it goes off: the creature that set it off is waited for (it is still walking), then the area flashes on the GM's scene. The
 *   players see nothing drawn: the chat card names who is hit, as for any trap;
 * - in the trap window: whether the choice is offered, and the arrow showing where the token faces;
 * - the trap token is not an attacker like another: standing in a wall, hidden, it gains no Advantage and its targets no cover.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { route } from "./router.mjs";
import { strikesWithArea, effectAtDrop, isDirectional, facingArrow, ATTACK_AREA } from "../core/trap-attack-area.mjs";
import { TRAP_PIECE_COLORS } from "../core/trap-draw.mjs";
import { tokenArea, tokenAims, tokenBox } from "../adapter/trap-attack-area.mjs";
import { isTrapToken } from "../adapter/trapped.mjs";
import { engineForgetAttacker } from "../adapter/engine.mjs";
import { trapPieceGraphics } from "./trap-piece-draw.mjs";
import { TrapEditor } from "../apps/trap-editor.mjs";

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

/** The last area that flashed on this client: `{ points, at }`, read by the scenarios. */
export const attackFlashState = () => flashed;

/** The area as it went off, a few seconds on the GM's scene, drawn as the effect area of a trap being edited. Nothing is written. */
export function flashAttackArea(region) {
  const polygons = (region?.polygons ?? []).map(p => [...p.points]);
  if ( !game.user.isGM || !canvas.ready || (canvas.scene !== region.parent) || !polygons.length || !PIXI.smooth?.SmoothGraphics ) return;
  const g = trapPieceGraphics([{ polygons, role: "area", color: TRAP_PIECE_COLORS.area, state: "edit", style: "solid", halo: null,
    label: loc("TrapEditor.Card.Area") }], []);
  canvas.interface.addChild(g);
  flashed = { points: polygons, at: Date.now() };
  setTimeout(() => { if ( !g.destroyed ) g.destroy({ children: true }); }, FLASH_MS);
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

let mark = null;

/** Is the arrow on the scene now (read by the scenarios)? */
export const aimMarkShown = () => !!mark && !mark.destroyed;

/**
 * TRP-158: while the window of a trap aiming « where the token faces » is open, an arrow on its token, in the effect area's colour, at
 * this GM's only. Called with every redraw of the traps (runtime/trap-area.mjs `refreshAreaPreview`): it turns with the token.
 */
export function refreshAimMark() {
  if ( mark && !mark.destroyed ) mark.destroy();
  mark = null;
  if ( !canvas.ready ) return;
  const facing = [...TrapEditor.open.values()].filter(app => (app.carrier.kind === "token") && (app.area?.id === ATTACK_AREA)
    && (app.draft.aim === "facing") && (app.carrier.doc.parent === canvas.scene) && app.carrier.doc.object?.visible
    && tokenAims(app.carrier.doc, app.draft.activity));
  if ( !facing.length ) return;
  mark = new PIXI.Graphics();
  mark.eventMode = "none";
  mark.lineStyle(3, 0x000000, 0.8).beginFill(TRAP_PIECE_COLORS.area, 0.95);
  for ( const app of facing ) mark.drawPolygon(facingArrow(tokenBox(app.carrier.doc), app.carrier.doc._source.rotation));
  mark.endFill();
  canvas.interface.addChild(mark);
}

export function registerTrapAttackArea() {
  route("preCreateToken", "trap token: its attack's own area", onPreCreateToken);
  route("dnd5e.preRollAttackV2", "trap token: not an attacker like another", onPreRollAttack);
}
