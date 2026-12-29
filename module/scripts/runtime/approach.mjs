/**
 * Going to search (SPEC §3.9): a click on a corpse, a chest, a pile or pockets out of reach makes the
 * character walk to a square from which they reach it, along the **combat engine's** path (A*, doors, stairs, budget,
 * opportunity attacks), then opens the window on arrival. Outside combat only (in combat, the click belongs to the engine).
 * As long as the engine does not expose `api.approach` (SPEC §4), nothing changes: « trop loin » cursor.
 */
import { sceneSetting, log } from "../shared.mjs";
import { goalCells } from "../core/approach.mjs";
import { engineApproach } from "../adapter/engine.mjs";

/** Can one walk over to search? */
export function canApproach() {
  return !!engineApproach() && !game.combat?.started;
}

/** Walk within reach of the source. true: arrived within reach. */
export async function approachSource(source, looter) {
  const approach = engineApproach();
  // Another scene or level: infinite distance, no walking.
  if ( !approach || !looter || !Number.isFinite(source.distance(looter)) ) return false;
  const scene = looter.parent;
  const size = scene.grid.size;
  const s = looter._source;
  const mover = { col: s.x / size, row: s.y / size, w: s.width, h: s.height };
  const cells = goalCells(source.box(), mover, sceneSetting("reach", scene), scene.grid.distance, source.avoid?.() ?? null);
  if ( !cells.length ) return false;
  try {
    await approach(looter, { cells, level: s.level ?? null });
  } catch(err) {
    log.warn("walk to search:", err.message);
    return false;
  }
  return source.distance(looter) <= sceneSetting("reach", scene);
}
