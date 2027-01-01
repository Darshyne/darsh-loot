/**
 * TRP-210: the texture of a picture or a video shown for a trap. A video gets its own copy, as the core does for a token, so that two
 * traps do not share one playback; it is ours to destroy, while a picture is shared with the whole canvas.
 */
import { log } from "../shared.mjs";

/**
 * @param {string} src
 * @param {{ loop?: boolean }} [options]
 * @returns {Promise<{ texture: PIXI.Texture, video: HTMLVideoElement|null }>}   a video is already playing, without its sound
 */
export async function trapMedia(src, { loop=true }={}) {
  const texture = await foundry.canvas.loadTexture(src);
  if ( !texture ) throw new Error("the file could not be loaded");
  const source = game.video.getVideoSource(texture);
  if ( !source ) return { texture, video: null };
  const own = await game.video.cloneTexture(source), video = game.video.getVideoSource(own);
  video.muted = true;
  game.video.play(video, { volume: 0, loop, offset: 0 }).catch(err => log.warn(`video ${src}: not played:`, err.message));
  return { texture: own, video };
}

/** The picture is no longer shown. */
export const dropMedia = ({ texture, video }) => { if ( video ) texture?.baseTexture?.destroy(); };
