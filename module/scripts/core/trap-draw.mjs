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
