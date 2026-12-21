/**
 * Lot 1a (OBJ-07, OBJ-08): a ground pile has neither lock nor trap. Pure rules: which sections of a container's settings window a
 * pile shows, and the changes that make a pile a container (« Make it a container ») or give it back (« Back to a pile »).
 *
 * A pile is a region flagged `pile: { tile, … }` whose tile is flagged `pileTile`; a placed container is a region flagged
 * `tile: <id>` whose tile is flagged `objectTile` (adapter/drop.mjs). The pile's own flag is kept as `wasPile` on the converted
 * region, so that the way back gives it exactly as it was (the end-of-combat chest's `encounter` included).
 */

/** The sections a pile does not offer: the lock, and every part of a trap. */
export const PILE_LOCK_SECTIONS = Object.freeze(["Lock"]);
export const PILE_TRAP_SECTIONS = Object.freeze(["Trap", "Area", "Source", "Trigger", "Arming"]);

/**
 * How a section of the container window shows (apps/trap-config.mjs): `show`, `hide`, or `readonly` — a pile already locked or
 * trapped in an existing world keeps its settings, shown read-only with « Make it a container » (OBJ-08).
 * @param {string} key  the section's key
 * @param {{ pile?: boolean, locked?: boolean, trapped?: boolean }} state
 * @returns {"show"|"hide"|"readonly"}
 */
export function pileSectionMode(key, { pile=false, locked=false, trapped=false }={}) {
  if ( !pile ) return "show";
  if ( PILE_LOCK_SECTIONS.includes(key) ) return locked ? "readonly" : "hide";
  if ( PILE_TRAP_SECTIONS.includes(key) ) return trapped ? "readonly" : "hide";
  return "show";
}

/** A pile whose settings a pile no longer offers: locked, or trapped. */
export const pileNeedsContainer = ({ locked=false, trapped=false }={}) => !!(locked || trapped);

/**
 * The region and tile changes that make a pile a container: the region's `pile` flag becomes `tile` (same tile), kept as `wasPile`;
 * the tile's `pileTile` becomes `objectTile` (an object's size, OBJ-15). Null when the region is not a pile.
 * @param {object|null} pile    the region's `pile` flag
 * @param {{ region: string, tile: string|null }} ids
 * @param {string} scope        the flags' scope (the module id)
 */
export function pileToContainer(pile, ids, scope) {
  if ( !pile?.tile || !ids?.region ) return null;
  return {
    region: { _id: ids.region, [`flags.${scope}.tile`]: pile.tile, [`flags.${scope}.wasPile`]: { ...pile }, [`flags.${scope}.-=pile`]: null },
    tile: ids.tile ? { _id: ids.tile, [`flags.${scope}.objectTile`]: true, [`flags.${scope}.-=pileTile`]: null } : null
  };
}

/** The way back: the region becomes the pile it was, its tile a pile's tile again. Null when it was never a pile. */
export function containerToPile(wasPile, ids, scope) {
  if ( !wasPile?.tile || !ids?.region ) return null;
  return {
    region: { _id: ids.region, [`flags.${scope}.pile`]: { ...wasPile }, [`flags.${scope}.-=tile`]: null, [`flags.${scope}.-=wasPile`]: null },
    tile: ids.tile ? { _id: ids.tile, [`flags.${scope}.pileTile`]: true, [`flags.${scope}.-=objectTile`]: null } : null
  };
}
