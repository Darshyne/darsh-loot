/**
 * Lot 4c (TRP-70): the animation and the sound of a trap when it goes off. Each is « Automatic », « None » or a chosen file:
 * `{ mode: "auto" | "none" | "pick", src }`. Pure: no Foundry global.
 *
 * Before lot 4c, Loot & Trade played no sound of its own when a trap went off; DAS · Animations, when active, plays the trap's
 * animation and sound by its identifier. « Automatic » stays exactly that (owner's decision, 2026-12-21: « pas de son par défaut,
 * comme aujourd'hui. Le son reste un choix que tu fais piège par piège. »). Loot & Trade plays a sound only when the GM chose a file
 * for that trap. The choices are sent with the `darsh-loot.trapFired` hook (`animation`, `sound`): DAS · Animations following them
 * is that module's business (not yet: with it active, its own sound is still heard, and « None » does not silence it).
 */

export const FX_MODES = Object.freeze(["auto", "none", "pick"]);

/**
 * A stored choice read back: an unknown mode is « Automatic », a missing file is empty. Absent (a trap made before lot 4c) =
 * « Automatic »: no migration.
 * @param {object|null|undefined} raw
 * @returns {{ mode: string, src: string, loop?: true }}   `loop` (TRP-212): for as long as the trap has gone off; absent, once
 */
export function normalizeFx(raw) {
  const mode = FX_MODES.includes(raw?.mode) ? raw.mode : "auto";
  const src = (typeof raw?.src === "string") ? raw.src.trim() : "";
  return { mode, src, ...((raw?.loop === true) ? { loop: true } : {}) };
}

/**
 * The sound Loot & Trade plays itself when the trap goes off: the chosen file, or null (« Automatic », « None », or a choice with no
 * file yet). Whether DAS · Animations is active changes nothing here.
 * @param {object} sound   a choice (normalized here)
 * @returns {string|null}
 */
export function lootSoundOf(sound) {
  const { mode, src } = normalizeFx(sound);
  return ((mode === "pick") && src) ? src : null;
}
