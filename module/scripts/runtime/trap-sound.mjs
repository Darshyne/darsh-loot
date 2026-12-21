/**
 * Lot 4c (TRP-70): the sound Loot & Trade plays when a trap goes off, heard by every client. It listens to its own
 * `darsh-loot.trapFired` hook (emitted at the GM who resolves the trap, runtime/traps.mjs `resolveTrap`), whose payload carries the
 * trap's `sound` and `animation` choices (core/trap-fx.mjs): « None » plays nothing, a chosen file is played, « Automatic » leaves the
 * sound to DAS · Animations when it is active and plays one of Foundry's trap sounds otherwise. The animation is only passed on.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { lootSoundOf } from "../core/trap-fx.mjs";

/** DAS · Animations, which plays a trap's animation and sound by its identifier (read by id, never called). */
const ANIMATIONS = "darsh-animations";
const VOLUME = 0.8;

/** Is DAS · Animations active in this world? */
export const animationsActive = () => game.modules.get(ANIMATIONS)?.active === true;

/** Plays `src` for everyone; a file that cannot be played is logged, never thrown at the trap. */
export function playTrapSound(src) {
  if ( !src ) return;
  Promise.resolve(foundry.audio.AudioHelper.play({ src, volume: VOLUME, loop: false }, true))
    .catch(err => log.warn(`trap sound ${src}:`, err?.message ?? err));
}

function onTrapFired(payload) {
  const src = lootSoundOf(payload?.sound, animationsActive());
  log.info(`trap fired: sound ${src ?? "none from Loot & Trade"} (choice ${payload?.sound?.mode ?? "auto"})`);
  playTrapSound(src);
}

export function registerTrapSound() {
  route(`${MODULE_ID}.trapFired`, "trap: Loot & Trade's own sound (lot 4c)", onTrapFired);
}
