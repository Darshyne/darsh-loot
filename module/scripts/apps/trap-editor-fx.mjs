/**
 * Lot 4c (TRP-70): the trap window's « Animation and sound » block, those of the zone it strikes — for each a list (« Default », « None »,
 * « Choose a file… ») and, for « Choose… », a file. Saved with the draft like any setting (core/trap-draft.mjs `animation`, `sound`).
 * « Listen » plays, for the GM only, the sound Loot & Trade would play (core/trap-fx.mjs `lootSoundOf`).
 *
 * « None » silences DAS · Animations, so it is offered only when that module is active and follows the choices (adapter/animations.mjs);
 * elsewhere it would be « Default » under another name. A trap that already stores it keeps it, shown, never rewritten; with a version that
 * does not follow it, the choice itself says so.
 */
import { loc, log } from "../shared.mjs";
import { animationsPlay } from "../adapter/animations.mjs";
import { lootSoundOf, volumeOf } from "../core/trap-fx.mjs";

/** The lists, translated, and what the block shows. */
export function fxContext(app) {
  const play = animationsPlay(), none = field => (play === "follows") || (app?.draft?.[field]?.mode === "none");
  return {
    volume: Math.round(volumeOf(app?.draft?.sound) * 100),
    animationsAlways: play === "always", animationsFollow: play === "follows",
    animationModes: { auto: loc("TrapEditor.Fx.Mode.autoAnimation"), ...(none("animation") ? { none: loc((play === "always") ? "TrapEditor.Fx.Mode.noneAnimationUnheard" : "TrapEditor.Fx.Mode.noneAnimation") } : {}),
      pick: loc("TrapEditor.Fx.Mode.pickAnimation") },
    soundModes: { auto: loc("TrapEditor.Fx.Mode.autoSound"), ...(none("sound") ? { none: loc((play === "always") ? "TrapEditor.Fx.Mode.noneSoundUnheard" : "TrapEditor.Fx.Mode.noneSound") } : {}),
      pick: loc("TrapEditor.Fx.Mode.pickSound") }
  };
}

/** « Listen »: the sound of the draft, at this client only. */
async function onHearSound() {
  const src = lootSoundOf(this.draft.sound);
  if ( !src ) {
    ui.notifications.info(loc("TrapEditor.Fx.HearNone"));
    return;
  }
  try { await foundry.audio.AudioHelper.play({ src, volume: volumeOf(this.draft.sound), loop: false }, false); }
  catch(err) { log.warn(`trap window: cannot play ${src}:`, err?.message ?? err); }
}

/** The actions of this block, merged into the window's `DEFAULT_OPTIONS.actions`. */
export const FX_ACTIONS = { hearSound: onHearSound };
