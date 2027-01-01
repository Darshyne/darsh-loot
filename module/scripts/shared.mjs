/**
 * What all layers (outside core/) share: identifier, log, translations, settings.
 */
import { feetToSceneUnits } from "./core/units.mjs";

export const MODULE_ID = "darsh-loot";

export const log = {
  info: (...args) => console.log(`${MODULE_ID} |`, ...args),
  warn: (...args) => console.warn(`${MODULE_ID} |`, ...args),
  error: (...args) => console.error(`${MODULE_ID} |`, ...args)
};

/** Translated text of the key `DLO.<key>`. */
export function loc(key, data) {
  const full = `DLO.${key}`;
  return data ? game.i18n.format(full, data) : game.i18n.localize(full);
}

/** A sentence that starts with what it is about ("this door: …"): its first letter, a capital. */
export const sentence = text => text.charAt(0).toUpperCase() + text.slice(1);

export function setting(key) {
  return game.settings.get(MODULE_ID, key);
}

/**
 * A distance setting (`reach`, `searchRadius`), written in feet, in this scene's unit (viewed scene by default):
 * 5 ft = 1.5 m on a scene in metres (issue darsh-loot#1).
 */
export function sceneSetting(key, scene=canvas?.scene) {
  return feetToSceneUnits(Number(setting(key)) || 0, scene?.grid?.units);
}
