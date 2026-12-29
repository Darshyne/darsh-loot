/**
 * Going to search (SPEC §3.9) — pure rule, tested by tests/approach.test.mjs: the squares from which a character reaches
 * what they want to search. The path and the walk itself belong to the combat engine (SPEC §4).
 */
import { edgeDistance } from "./loot.mjs";

/**
 * The squares (top-left corner of the token, in whole squares) from which a token of `mover` squares reaches the target at `reach`
 * or less, without overlapping it — the closest to the token first.
 * @param {{ col: number, row: number, w: number, h: number }} target  The target, in squares (fractions allowed: a pile).
 * @param {{ col: number, row: number, w: number, h: number }} mover   The walking token, in squares.
 * @param {number} reach          Reach, in scene units.
 * @param {number} cellDistance   Distance of one square.
 * @param {{ col: number, row: number, w: number, h: number }|null} [avoid]  A box the token must not stop on (a trap's spotted
 *   trigger, owner 2026-12-26: walking to disarm a trap must never set it off).
 * @returns {{ i: number, j: number }[]}  i: row, j: column (the core grid's convention).
 */
/** Do these two boxes (in squares) share some surface? Touching edges do not count. */
export function boxesMeet(a, b) {
  return (a.col < b.col + b.w) && (b.col < a.col + a.w) && (a.row < b.row + b.h) && (b.row < a.row + a.h);
}

export function goalCells(target, mover, reach, cellDistance, avoid=null) {
  const span = Math.ceil(reach / cellDistance) + Math.max(mover.w, mover.h);
  const cells = [];
  for ( let row = Math.floor(target.row) - span; row <= Math.ceil(target.row + target.h) + span; row++ ) {
    for ( let col = Math.floor(target.col) - span; col <= Math.ceil(target.col + target.w) + span; col++ ) {
      const box = { col, row, w: mover.w, h: mover.h };
      const overlapX = (col < target.col + target.w) && (target.col < col + mover.w);
      const overlapY = (row < target.row + target.h) && (target.row < row + mover.h);
      if ( overlapX && overlapY ) continue;   // on the target itself
      if ( avoid && boxesMeet(box, avoid) ) continue;
      if ( edgeDistance(box, target, cellDistance) > reach ) continue;
      cells.push({ i: row, j: col, d: Math.hypot(col - mover.col, row - mover.row) });
    }
  }
  return cells.sort((a, b) => a.d - b.d).map(({ i, j }) => ({ i, j }));
}
