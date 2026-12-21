/**
 * Lot 4c (TRP-70): the single trap window's « Animation and sound » block — two lists (« Automatic », « None », « Choose… ») and,
 * for « Choose… », a file. Saved with the draft like any setting (core/trap-draft.mjs `animation`, `sound`). « Listen » plays, for
 * the GM only, the sound Loot & Trade would play (core/trap-fx.mjs `lootSoundOf`); with DAS · Animations active and « Automatic »,
 * that module's sound, which this window does not know: nothing is played, the GM is told why.
 */
import { loc, log } from "../shared.mjs";
import { lootSoundOf } from "../core/trap-fx.mjs";

/** DAS · Animations (read by id). */
const ANIMATIONS = "darsh-animations";

/** The two lists, translated. */
export function fxContext() {
  return {
    animationModes: { auto: loc("TrapEditor.Fx.Mode.autoAnimation"), none: loc("TrapEditor.Fx.Mode.noneAnimation"),
      pick: loc("TrapEditor.Fx.Mode.pickAnimation") },
    soundModes: { auto: loc("TrapEditor.Fx.Mode.autoSound"), none: loc("TrapEditor.Fx.Mode.noneSound"),
      pick: loc("TrapEditor.Fx.Mode.pickSound") }
  };
}

/** « Listen »: the sound of the draft, at this client only. */
async function onHearSound() {
  const animations = game.modules.get(ANIMATIONS)?.active === true;
  const src = lootSoundOf(this.draft.sound, animations);
  if ( !src ) {
    const key = (this.draft.sound?.mode === "none") ? "TrapEditor.Fx.HearNone" : "TrapEditor.Fx.HearAnimations";
    ui.notifications.info(loc(key));
    return;
  }
  try { await foundry.audio.AudioHelper.play({ src, volume: 0.8, loop: false }, false); }
  catch(err) { log.warn(`trap window: cannot play ${src}:`, err?.message ?? err); }
}

/** The actions of this block, merged into the window's `DEFAULT_OPTIONS.actions`. */
export const FX_ACTIONS = { hearSound: onHearSound };
