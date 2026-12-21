/**
 * Lot 4c (TRP-70): the animation and the sound of a trap when it goes off. Each is « Automatic », « None » or a chosen file:
 * `{ mode: "auto" | "none" | "pick", src }`. Pure: no Foundry global.
 *
 * « Automatic » is what happened before lot 4c: DAS · Animations plays both by the trap's identifier when it is active; without it,
 * Loot & Trade plays one of Foundry's own trap sounds (`TRAP_SOUND`). « None » and a chosen file are sent with the
 * `darsh-loot.trapFired` hook (`animation`, `sound`): DAS · Animations following them is that module's business. Loot & Trade plays a
 * chosen sound itself, and nothing for « None ».
 */

export const FX_MODES = Object.freeze(["auto", "none", "pick"]);

/** One of Foundry's own sounds (public/sounds, on every install): a heavy metal clang. */
export const TRAP_SOUND = "sounds/doors/jail/close-heavy.ogg";

/**
 * A stored choice read back: an unknown mode is « Automatic », a missing file is empty. Absent (a trap made before lot 4c) =
 * « Automatic »: no migration.
 * @param {object|null|undefined} raw
 * @returns {{ mode: string, src: string }}
 */
export function normalizeFx(raw) {
  const mode = FX_MODES.includes(raw?.mode) ? raw.mode : "auto";
  const src = (typeof raw?.src === "string") ? raw.src.trim() : "";
  return { mode, src };
}

/**
 * The sound Loot & Trade plays itself when the trap goes off, or null.
 * - « None »: nothing;
 * - a chosen file: that file (a choice with no file yet counts as « Automatic »);
 * - « Automatic »: nothing when DAS · Animations is active (it plays the trap's sound), Foundry's trap sound otherwise.
 * @param {object} sound   a choice (normalized here)
 * @param {boolean} animations  is DAS · Animations active?
 * @returns {string|null}
 */
export function lootSoundOf(sound, animations) {
  const { mode, src } = normalizeFx(sound);
  if ( mode === "none" ) return null;
  if ( (mode === "pick") && src ) return src;
  return animations ? null : TRAP_SOUND;
}
