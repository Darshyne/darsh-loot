/**
 * TRP-210, TRP-211: a trap token's image by state. « Default » is the token's own image, never rewritten; the three others are settings of
 * the trap (`images`), each optional. Pure: which image the trap shows at this moment; runtime/trap-images.mjs draws it.
 */

/** The states that may have an image of their own. */
export const IMAGE_STATES = Object.freeze(["sprung", "disarmed", "destroyed"]);

/** The stored images read back: one path per state, empty when there is none (every trap made before them). */
export const normalizeImages = raw => Object.fromEntries(IMAGE_STATES.map(id => [id, (typeof raw?.[id] === "string") ? raw[id].trim() : ""]));

/** Is this file a video? Foundry's own list. An actor's or a feature's image cannot be one: only its token's can. */
export const isVideo = src => /\.(webm|mp4|m4v|ogv)(\?.*)?$/i.test(src ?? "");

/** The first of these files that a picture on the page can show: a video would leave a broken one. Null when there is none. */
export const firstStill = (...files) => files.find(src => src && !isVideo(src)) ?? null;

/** Does this trap rearm the very moment it has gone off? Nothing in its settings then says that it strikes. */
export const rearmsAtOnce = trap => (trap?.rearm === "time") && !(trap.delay > 0);

/**
 * The image of a trap in this state, or null: the token's own.
 * @param {string} state   core/trap-token-state.mjs `trapStateOf`
 * @param {{ images?: object }} trap
 * @param {boolean} [active]   it has struck and is armed all the same: one that acts each round, or that rearms at once
 */
export function trapImageOf(state, trap, active=false) {
  const shown = (active && (state === "spotted")) ? "sprung" : state;
  return (IMAGE_STATES.includes(shown) && trap?.images?.[shown]) || null;
}
