/**
 * TRP-212: what a trap shows and plays when it strikes, in two places — on the trap itself (`onTrap`) and in the zone it strikes, the choices
 * it already had (`animation`, `sound`: core/trap-fx.mjs). Pure: which files, and how a picture or a video lies on its place;
 * runtime/trap-effects.mjs plays them.
 */
import { lootSoundOf, normalizeFx } from "./trap-fx.mjs";

/** The choices for the trap itself, read back. */
export const normalizeOnTrap = raw => ({ animation: normalizeFx(raw?.animation), sound: normalizeFx(raw?.sound) });

/**
 * The files to play: `{ trap: { visual, sound }, zone: { visual, sound } }`, each null unless the GM chose one.
 * `loop`: only those that go on while the trap has gone off (true), or only those played once (false); absent, all.
 */
export function effectFiles({ animation, sound, onTrap }={}, { loop=null }={}) {
  const file = raw => (((loop === null) || ((raw?.loop === true) === loop)) ? lootSoundOf(raw) : null);
  const pair = raw => ({ visual: file(raw?.animation), sound: file(raw?.sound) });
  return { trap: pair(onTrap), zone: pair({ animation, sound }) };
}

/** Does anything of this trap go on while it has gone off? */
export const loopsAny = trap => Object.values(effectFiles(trap ?? {}, { loop: true })).some(({ visual, sound }) => visual || sound);

/** On a token, a visual overflows it a little: flames come out of the trap. */
export const OVERFLOW = 1.5;

/** A token's box, enlarged around its middle. */
export const around = ({ x, y, width, height }, by=OVERFLOW) => ({ x: x - (width * (by - 1) / 2), y: y - (height * (by - 1) / 2), width: width * by, height: height * by });

/** From this ratio on, a picture has a length: it is turned the way the zone goes. */
const LONG = 1.25;
const isLong = ({ width, height }) => Math.max(width / height, height / width) >= LONG;
const middle = box => ({ x: box.x + (box.width / 2), y: box.y + (box.height / 2) });

/**
 * The quarter turns of a long picture: it goes from the trap to the middle of the zone, its left end on the trap's side (as animated effects
 * are drawn). A zone around the trap has no such way: only its length counts.
 */
function quarterTurns(area, from, image) {
  if ( !isLong(image) ) return 0;
  const a = middle(area), b = from ? middle(from) : a, dx = a.x - b.x, dy = a.y - b.y;
  const away = Math.max(Math.abs(dx), Math.abs(dy)) > (Math.min(area.width, area.height) / 4);
  const lying = image.width >= image.height;
  if ( !away || !lying ) return (isLong(area) && ((area.width >= area.height) !== lying)) ? 1 : 0;
  return (Math.abs(dx) >= Math.abs(dy)) ? ((dx < 0) ? 2 : 0) : ((dy < 0) ? 3 : 1);
}

/**
 * How a picture lies on its place, never stretched: whole inside it, or over all of it when the place is cut to its shape.
 * @param {{ box: {x: number, y: number, width: number, height: number}, cut?: boolean, from?: object|null }} place   `from`: the trap's box
 * @param {{ width: number, height: number }} image
 * @returns {{ x: number, y: number, width: number, height: number, rotation: number }}  its middle, its size before turning, in radians
 */
export function layOn({ box, cut=false, from=null }, image) {
  const turns = cut ? quarterTurns(box, from, image) : 0;
  const [width, height] = (turns % 2) ? [image.height, image.width] : [image.width, image.height];
  const k = Math[cut ? "max" : "min"](box.width / width, box.height / height);
  return { ...middle(box), width: image.width * k, height: image.height * k, rotation: turns * (Math.PI / 2) };
}
