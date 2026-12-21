/**
 * Lot 4c (TRP-70): the single trap window's « Sound » block — a list (« Default », « None », « Choose a file… ») and, for « Choose… »,
 * a file. Saved with the draft like any setting (core/trap-draft.mjs `sound`). « Listen » plays, for the GM only, the sound Loot &
 * Trade would play (core/trap-fx.mjs `lootSoundOf`). A hint says, when DAS · Animations is active, that its own sound is still heard.
 *
 * The animation list (same three choices) is hidden for now, owner's decision (2026-12-21: « Cache les listes pour l'instant »), until
 * DAS · Animations follows `payload.animation`: nothing is shown or written, the schema field and the payload stay. To show it again,
 * set `ANIMATION_CHOICE` below to true (templates/trap-editor/fx.hbs already draws it, with its texts in lang/).
 *
 * « None » in the sound list is hidden the same way (`NONE_SOUND_CHOICE`): for Loot & Trade it plays nothing, like « Default », and
 * DAS · Animations does not follow it yet. A trap that already stores « None » keeps it, shown and read as silence, never rewritten.
 */
import { loc, log } from "../shared.mjs";
import { lootSoundOf } from "../core/trap-fx.mjs";

/** DAS · Animations (read by id). */
const ANIMATIONS = "darsh-animations";

/** The animation list of the window: hidden until DAS · Animations honours it (see above). */
const ANIMATION_CHOICE = false;

/** « None » in the sound list: hidden until DAS · Animations honours it (see above). */
const NONE_SOUND_CHOICE = false;

/** The lists, translated, and what the block shows. */
export function fxContext(app) {
  const none = NONE_SOUND_CHOICE || (app?.draft?.sound?.mode === "none");
  return {
    showAnimation: ANIMATION_CHOICE,
    animationsActive: game.modules.get(ANIMATIONS)?.active === true,
    animationModes: { auto: loc("TrapEditor.Fx.Mode.autoAnimation"), none: loc("TrapEditor.Fx.Mode.noneAnimation"),
      pick: loc("TrapEditor.Fx.Mode.pickAnimation") },
    soundModes: { auto: loc("TrapEditor.Fx.Mode.autoSound"), ...(none ? { none: loc("TrapEditor.Fx.Mode.noneSound") } : {}),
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
  try { await foundry.audio.AudioHelper.play({ src, volume: 0.8, loop: false }, false); }
  catch(err) { log.warn(`trap window: cannot play ${src}:`, err?.message ?? err); }
}

/** The actions of this block, merged into the window's `DEFAULT_OPTIONS.actions`. */
export const FX_ACTIONS = { hearSound: onHearSound };
