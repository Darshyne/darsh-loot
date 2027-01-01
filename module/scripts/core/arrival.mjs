/**
 * TRP-198 to TRP-200: the decisions of a creature's arrival on what it sets off (runtime/arrival.mjs waits and writes).
 */

/**
 * TRP-200: did a GM move the creature again since it entered? The rest of the same path is not « again ».
 * @param {{ id: string }} entry    the movement that entered
 * @param {{ id: string, chain?: string[], user?: { isGM: boolean } }} current  the creature's movement now
 */
export function takenAway(entry, current) {
  if ( !current || (current.id === entry.id) || current.chain?.includes(entry.id) ) return false;
  return current.user?.isGM === true;
}
