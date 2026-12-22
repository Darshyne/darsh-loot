/**
 * Ce que toutes les couches (hors core/) partagent : identifiant, journal, traductions, réglages.
 */
import { feetToSceneUnits } from "./core/units.mjs";

export const MODULE_ID = "darsh-loot";

export const log = {
  info: (...args) => console.log(`${MODULE_ID} |`, ...args),
  warn: (...args) => console.warn(`${MODULE_ID} |`, ...args),
  error: (...args) => console.error(`${MODULE_ID} |`, ...args)
};

/** Texte traduit de la clé `DLO.<key>`. */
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
 * Un réglage de distance (`reach`, `searchRadius`), écrit en pieds, dans l'unité de cette scène (scène affichée par défaut) :
 * 5 ft = 1,5 m sur une scène en mètres (issue darsh-loot#1).
 */
export function sceneSetting(key, scene=canvas?.scene) {
  return feetToSceneUnits(Number(setting(key)) || 0, scene?.grid?.units);
}
