/**
 * TRP-121, TRP-122 (owner's requests, 2026-12-26): the GM's own drawing of the traps — every piece, always, each in the colour the
 * trap window gives it (core/trap-draw.mjs `TRAP_PIECE_COLORS`), the state told by the line:
 * - spotted (players see it, in red on their side): a full line, with the glow and the light veil of the red outline;
 * - not seen by the players (still hidden, or an effect area nobody spotted or not armed): a dashed line, no veil;
 * - out of play: the same dashed line, pale;
 * - disarmed: a thin pale line (the trigger alone).
 * A place with two roles gets a wide line of the second colour under its own. Drawn on this client only, by runtime/highlight.mjs,
 * in its layer that takes no event: nothing is written, a player's client never comes here.
 */

const LOOKS = Object.freeze({
  spotted: { width: 3, alpha: 0.95, glow: 0.18, veil: 0.1, dashed: false },
  hidden: { width: 3, alpha: 0.95, glow: 0, veil: 0, dashed: true },
  masked: { width: 3, alpha: 0.4, glow: 0, veil: 0, dashed: true },
  disarmed: { width: 1.5, alpha: 0.5, glow: 0, veil: 0, dashed: false }
});
const ROUND = () => ({ join: PIXI.LINE_JOIN.ROUND, cap: PIXI.LINE_CAP.ROUND });

let dashShader = null;
/** The core's dash shader for smooth graphics (the one its Regions layer uses), made once. */
const dash = () => (dashShader ??= new PIXI.smooth.DashLineShader({ dash: 12, gap: 8 }));

/** One line style of this look: `scale` thins it (an effect area, a door's core). */
function line(g, look, color, { width=look.width, alpha=look.alpha }={}) {
  g.lineStyle({ width, color, alpha, ...ROUND(), ...(look.dashed ? { shader: dash() } : {}) });
}

function drawPiece(g, points, { color, state, style, halo }) {
  if ( !points || (points.length < 6) ) return;
  const look = LOOKS[state];
  const thin = style === "effect";
  if ( halo !== null ) {
    g.lineStyle({ width: 9, color: halo, alpha: 0.6 * look.alpha, ...ROUND() });
    g.drawPolygon(points);
  } else if ( look.glow ) {
    g.lineStyle({ width: thin ? 6 : 10, color, alpha: look.glow, ...ROUND() });
    g.drawPolygon(points);
  }
  line(g, look, color, thin ? { width: 2, alpha: Math.min(0.9, look.alpha) } : {});
  if ( look.veil && !thin ) g.beginFill(color, look.veil);
  g.drawPolygon(points);
  if ( look.veil && !thin ) g.endFill();
}

/** A trapped door: a stroke along the wall, thick when spotted. */
function drawDoor(g, [a, b], { color, state }) {
  const look = LOOKS[state];
  if ( look.glow ) {
    g.lineStyle({ width: 14, color, alpha: 0.25, ...ROUND() });
    g.moveTo(a.x, a.y).lineTo(b.x, b.y);
  }
  line(g, look, color, { width: (state === "disarmed") ? 3 : 5 });
  g.moveTo(a.x, a.y).lineTo(b.x, b.y);
}

/**
 * @param {object[]} pieces  core/trap-draw.mjs `trapPiecesToDraw`, each with its `polygons` (flat point lists)
 * @param {{ ends: {x: number, y: number}[], color: number, state: string }[]} doors
 * @returns {PIXI.smooth.SmoothGraphics}
 */
export function trapPieceGraphics(pieces, doors) {
  const g = new PIXI.smooth.SmoothGraphics();
  g.eventMode = "none";
  for ( const piece of pieces ) {
    for ( const points of piece.polygons ) drawPiece(g, points, piece);
  }
  for ( const door of doors ) drawDoor(g, door.ends, door);
  return g;
}
