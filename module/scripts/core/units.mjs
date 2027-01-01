/**
 * Distance units — pure rules. This module's distances (settings, hidden objects, spell ranges) are written in
 * feet, like the D&D rules and dnd5e data; they are converted into the scene's unit at comparison time.
 */

/** Scene unit names read as metres, without accents (« mètres » reduces to it). */
export const METRIC_UNITS = new Set(["m", "mt", "meter", "meters", "metre", "metres"]);

/**
 * A distance in feet expressed in the scene's units (feet by default, metres: 5 ft = 1.5 m). The unit name is
 * compared without case or accents: what the GM typed, whatever the client's language.
 */
export function feetToSceneUnits(feet, units) {
  const u = String(units ?? "ft").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();
  if ( METRIC_UNITS.has(u) ) return feet * 0.3;
  return feet;
}
