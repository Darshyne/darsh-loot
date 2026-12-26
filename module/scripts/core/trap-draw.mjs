/**
 * Lot 3c (TRP-21, TRP-86): what the permanent trap outline draws, by state, pure. runtime/highlight.mjs reads the traps of the scene
 * into the plain records below, and draws what this returns.
 *
 * - a spotted trigger or origin: red, solid (outline and light veil); with `concealedToo` (the GM holding the highlight key), what is
 *   still hidden, in mauve;
 * - the **effect area**: red as soon as the trigger **or** the origin is spotted, while the trap is armed (today it waited for the
 *   origin, and was orange). Drawn as a thinner line without a veil, so that the trigger inside it stays readable;
 * - nothing for a disarmed trap; nothing for a trap out of play, except for the GM with the key;
 * - one place is drawn once: a solid outline wins over an effect line (a one-square trap, a trigger inside its area).
 * Whether the client sees the place (level, sight) is the caller's `visible` test.
 */

/** Red (a spotted trap) and mauve (still hidden: the GM only). */
export const TRAP_DRAW_COLORS = Object.freeze({ trap: 0xe0312b, concealed: 0x9d8cd6 });

/**
 * @typedef {object} TrapDrawState
 * @property {object|null} trigger        Its trigger region (null for a door: drawn apart).
 * @property {object|null} source         Its origin (a region, a tile, a token), when it has one of its own.
 * @property {object|null} effect         Its effect area.
 * @property {boolean} triggerKnown       The trigger is spotted.
 * @property {boolean} sourceKnown        The origin is spotted (false without an origin of its own).
 * @property {boolean} triggerConcealed   The trigger is still to discover.
 * @property {boolean} sourceConcealed    The origin is still to discover.
 * @property {boolean} armed              Armed now (core/traps.mjs `armedAt`).
 * @property {boolean} disarmed
 * @property {boolean} masked             Out of play (lot 1a, OBJ-30).
 */

/**
 * @param {TrapDrawState[]} traps
 * @param {{ concealedToo?: boolean, visible?: (place: object) => boolean }} [options]
 * @returns {{ place: object, color: number, style: "solid"|"effect" }[]}
 */
export function trapsToDraw(traps, { concealedToo=false, visible=() => true }={}) {
  const out = [];
  const add = (place, color, style) => {
    if ( place && !out.some(o => o.place === place) && visible(place) ) out.push({ place, color, style });
  };
  const shown = traps.filter(t => !t.disarmed && (!t.masked || concealedToo));
  for ( const t of shown ) {
    if ( t.triggerKnown ) add(t.trigger, TRAP_DRAW_COLORS.trap, "solid");
    else if ( concealedToo && t.triggerConcealed ) add(t.trigger, TRAP_DRAW_COLORS.concealed, "solid");
    if ( t.sourceKnown ) add(t.source, TRAP_DRAW_COLORS.trap, "solid");
    else if ( concealedToo && t.sourceConcealed ) add(t.source, TRAP_DRAW_COLORS.concealed, "solid");
  }
  for ( const t of shown ) {
    if ( (t.triggerKnown || t.sourceKnown) && t.armed ) add(t.effect, TRAP_DRAW_COLORS.trap, "effect");
  }
  return out;
}

/* ---- TRP-121: the GM's view, one colour per piece ---- */

/** The colour of each piece on the GM's canvas: the trap window's (styles/darsh-loot.css `--dlo-section-trigger|source|area`). */
export const TRAP_PIECE_COLORS = Object.freeze({ trigger: 0x3f8fd2, origin: 0x8e6fc8, area: 0xe08a2c });

/**
 * The state the GM's line tells, or null when the piece is not drawn: a spotted piece is always shown; one still hidden or out of
 * play only with the highlight key (`concealedToo`); a disarmed one always, unless it is out of play and the key is up.
 * @param {{ known?: boolean, concealed?: boolean, disarmed?: boolean, masked?: boolean }} piece
 * @param {boolean} [concealedToo]
 * @returns {"spotted"|"hidden"|"masked"|"disarmed"|null}
 */
export function pieceState({ known=false, concealed=false, disarmed=false, masked=false }={}, concealedToo=false) {
  if ( masked && !concealedToo ) return null;
  if ( disarmed ) return "disarmed";
  if ( masked ) return "masked";
  if ( known ) return "spotted";
  return (concealedToo && concealed) ? "hidden" : null;
}

/**
 * What the GM's client draws of the traps (TRP-121): the same places as `trapsToDraw`, each in the colour of its role, the state
 * told by the line instead of the colour — and, of a disarmed trap, its trigger alone (owner, 2026-12-26), never its origin nor
 * its area. A place is drawn once: a live piece wins over a disarmed trigger, and a place with two roles (a one-square trap, one
 * trap's area that is another's trigger) carries the second role as a `halo`. A hazard is one zone: its area.
 * @param {(TrapDrawState & { hazard?: boolean })[]} traps
 * @param {{ concealedToo?: boolean, visible?: (place: object) => boolean }} [options]
 * @returns {{ place: object, role: "trigger"|"origin"|"area", state: "spotted"|"hidden"|"masked"|"disarmed", style: "solid"|"effect",
 *   color: number, halo: number|null }[]}
 */
export function trapPiecesToDraw(traps, { concealedToo=false, visible=() => true }={}) {
  const out = [];
  const add = (place, role, state, style, also=null) => {
    if ( !place || !state || !visible(place) ) return;
    const seen = out.find(o => o.place === place);
    if ( !seen ) out.push({ place, role, state, style, color: TRAP_PIECE_COLORS[role], halo: also ? TRAP_PIECE_COLORS[also] : null });
    else if ( (seen.role !== role) && (seen.halo === null) && (state !== "disarmed") ) seen.halo = TRAP_PIECE_COLORS[role];
  };
  const live = traps.filter(t => !t.disarmed);
  for ( const t of live ) {
    const state = pieceState({ known: t.triggerKnown, concealed: t.triggerConcealed, masked: t.masked }, concealedToo);
    if ( t.hazard ) add(t.trigger, "area", state, "solid");
    else add(t.trigger, "trigger", state, "solid", (t.effect && (t.effect === t.trigger)) ? "area" : null);
    add(t.source, "origin", pieceState({ known: t.sourceKnown, concealed: t.sourceConcealed, masked: t.masked }, concealedToo), "solid");
  }
  for ( const t of live ) {
    if ( (t.triggerKnown || t.sourceKnown) && t.armed ) add(t.effect, "area", pieceState({ known: true, masked: t.masked }, concealedToo), "effect");
  }
  for ( const t of traps ) {
    if ( t.disarmed ) add(t.trigger, "trigger", pieceState(t, concealedToo), "solid");
  }
  return out;
}
