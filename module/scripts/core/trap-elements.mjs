/**
 * Lot 4 (TRP-63): an element of a trap (trigger, origin, effect area) described in words instead of an id — its kind, its name, its
 * size in squares and its level. Pure: the caller reads the document (adapter or window) and translates the result.
 */

/** The kinds of element a trap can name, and the scene objects that may hold each of its parts. */
export const ELEMENT_TYPES = Object.freeze({
  trigger: ["Region"],
  origin: ["Region", "Tile"],
  area: ["Region"]
});

/**
 * @param {object} info
 * @param {string} info.type        "Region", "Tile", "Token", "Wall"
 * @param {string} [info.name]
 * @param {number} [info.width]     its box, in pixels (a region's bounds, a tile's size, a token's)
 * @param {number} [info.height]
 * @param {number} [info.gridSize]  pixels per square
 * @param {string[]} [info.levels]  the names of the scene levels it is on (empty: every level, or a scene without levels)
 * @returns {{ type: string, name: string, cells: { w: number, h: number }|null, level: string }}
 *   `cells`: its size in squares, at least 1 × 1, null for a wall or without a grid
 */
export function describeElement({ type, name="", width=0, height=0, gridSize=0, levels=[] }={}) {
  const sized = (type !== "Wall") && (gridSize > 0) && (width > 0) && (height > 0);
  const cells = sized ? { w: Math.max(1, Math.round(width / gridSize)), h: Math.max(1, Math.round(height / gridSize)) } : null;
  return { type, name: String(name ?? "").trim(), cells, level: levels.filter(Boolean).join(", ") };
}
