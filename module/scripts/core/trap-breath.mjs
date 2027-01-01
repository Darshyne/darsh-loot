/**
 * TRP-225: a trap's sound that goes on breathes — it comes in, plays its file to the end, goes out, then a silence, then again. Pure: how
 * long each part lasts; runtime/trap-breath.mjs plays it.
 */

/** Seconds: the silence proposed for a new trap. 0, or none written (a trap made before): the file goes round without a break. */
export const PAUSE = 5;
/** The longest. */
export const PAUSE_MAX = 60;

/** Seconds a sound takes to come in, and to go out; a quarter of its file at most. */
const FADE = 1;

/**
 * @param {number} length   of the file, in seconds
 * @param {number} pause    in seconds
 * @returns {{ fade: number, out: number, rest: number }|null}   `out`: when it starts to go out. Null: it goes round without a break
 */
export function breathOf(length, pause) {
  if ( !(pause > 0) || !(length > 0) || !Number.isFinite(length) ) return null;
  const fade = Math.min(FADE, length / 4);
  return { fade, out: length - fade, rest: pause };
}
