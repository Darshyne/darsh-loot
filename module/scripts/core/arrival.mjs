/**
 * TRP-198 to TRP-200: the decisions of a creature's arrival on what it sets off (runtime/arrival.mjs waits and writes).
 */

/**
 * The square a creature stands on, from where its entry was recorded (stopped at the edge of a trigger, it is astride two squares): the
 * corner of the square of its centre, minus its half size beyond one square (a large creature stays centred). Without a grid: where it is.
 * @param {{ x: number, y: number, width: number, height: number }} at  its size in squares
 * @param {object} grid  the scene's grid
 */
export function squareAt(at, grid) {
  if ( grid.isGridless ) return { x: at.x, y: at.y };
  const size = grid.size;
  const cell = grid.getTopLeftPoint(grid.getOffset({ x: at.x + (at.width * size / 2), y: at.y + (at.height * size / 2) }));
  return { x: cell.x - (Math.floor((at.width - 1) / 2) * size), y: cell.y - (Math.floor((at.height - 1) / 2) * size) };
}

/**
 * TRP-200: did a GM move the creature again since it entered? The rest of the same path is not « again ».
 * @param {{ id: string }} entry    the movement that entered
 * @param {{ id: string, chain?: string[], user?: { isGM: boolean } }} current  the creature's movement now
 */
export function takenAway(entry, current) {
  if ( !current || (current.id === entry.id) || current.chain?.includes(entry.id) ) return false;
  return current.user?.isGM === true;
}
