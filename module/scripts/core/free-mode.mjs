/**
 * Free mode (lot 6, OBJ-40 to OBJ-43): a scene played without a grid or without tokens (theatre of the mind, an illustration as
 * scene). A player opens a pile, a container or a merchant with one click, with no distance and no token, and what they take goes to
 * their assigned character. Pure rules: the GM client feeds them from documents (adapter/free-mode.mjs).
 */

/** The three choices of a scene, and of the world setting that gives the default (OBJ-42). */
export const FREE_MODES = Object.freeze(["auto", "always", "never"]);

/** The value of a scene's field that follows the world setting (no choice made on the scene). */
export const FREE_MODE_DEFAULT = "default";

/**
 * The choice that applies to a scene: its own, else the world's, else « automatic ».
 * @param {string|undefined|null} sceneValue  The scene's flag (`flags.darsh-loot.freeMode`); unset or "default": the world's.
 * @param {string|undefined|null} worldValue  The world setting `freeModeDefault`.
 * @returns {"auto"|"always"|"never"}
 */
export function freeModeChoice(sceneValue, worldValue) {
  if ( FREE_MODES.includes(sceneValue) ) return sceneValue;
  return FREE_MODES.includes(worldValue) ? worldValue : "auto";
}

/**
 * Is this scene in free mode for this player? Never on a scene the player is not viewing (review of lot 6, point 1: a request naming
 * a chest on another scene, an unvisited dungeon, is refused). Then « always » and « never » decide alone; « automatic »: a scene
 * without a grid, and nothing else — owner's decision 2026-12-21, « Scène sans grille seulement » (a gridded scene played without
 * tokens is set to « always » by the GM). The last line is the one that says what « automatic » means.
 * @param {{ choice: string, gridless: boolean, viewing?: boolean }} facts
 *   viewing: the player is viewing this scene (`false` refuses; the GM client always passes it, read from the user document).
 * @returns {boolean}
 */
export function isFreeMode({ choice, gridless, viewing=true }) {
  if ( viewing === false ) return false;
  if ( choice === "never" ) return false;
  if ( choice === "always" ) return true;
  return !!gridless;
}

/** The source kinds a player opens in free mode (OBJ-40): piles and containers (both "container"), merchants. */
export const FREE_KINDS = Object.freeze(["container", "merchant"]);

/** Does free mode apply to this kind of source? Corpses, pockets, levers, zones and traps keep needing a token. */
export const freeKind = kind => FREE_KINDS.includes(kind);
