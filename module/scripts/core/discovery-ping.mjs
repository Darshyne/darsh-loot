/**
 * Lot 1b (OBJ-47): who sees the ping that shows where something to discover was found. Taken from darsh-loot#23 (JRII972). Pure.
 */

/** The world setting's choices: the finder's players only, or the whole table. The GM always sees it. */
export const DISCOVERY_VISIBILITY = Object.freeze({ finder: "finder", table: "table" });

/**
 * Who is shown the discovery: `all` (the whole table) or `users` (the players who own the character who found it).
 * @param {string} visibility  the `discoveryVisibility` setting
 * @param {string[]} finderUserIds
 */
export function spottedMark(visibility, finderUserIds=[]) {
  return (visibility === DISCOVERY_VISIBILITY.table) ? { all: true, users: [] } : { all: false, users: [...new Set(finderUserIds)] };
}

/** Does this user see it? The GM always does; without a mark, nobody. */
export function spottedFor(mark, userId, isGM=false) {
  if ( !mark || (typeof mark !== "object") ) return false;
  return isGM || (mark.all === true) || (Array.isArray(mark.users) && mark.users.includes(userId));
}
