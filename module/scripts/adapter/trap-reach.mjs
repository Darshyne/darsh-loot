/**
 * Does this creature set this trap off where it stands? The checks a « DAS · Trap » zone applies to a creature on its trigger, shared by
 * the entry (runtime/traps.mjs `entered`) and a hazard's turn start (runtime/hazards.mjs), so both paths judge alike (lot 3d review).
 * Moved out of runtime/traps.mjs unchanged (2026-12-21).
 */
import { creatureSize } from "./dnd5e.mjs";
import { engineObjectToken } from "./engine.mjs";
import { isTrapToken, enterActivated } from "./trapped.mjs";
import { bigEnough } from "../core/traps.mjs";

/** The floor of the area under this token: the region's bottom when it is finite, else the base of the token's level. */
export function groundOf(region, token) {
  const bottom = region.elevation?.bottom;
  if ( Number.isFinite(bottom) ) return bottom;
  return region.parent.levels?.get?.(token._source.level)?.elevation?.base ?? 0;
}

/** Is the token low enough to set it off (a creature flying above passes)? `region`: the trigger by default. */
export const lowEnough = (h, token, region=h.triggerRegion) =>
  (token._source.elevation ?? 0) <= groundOf(region, token) + (Number(h.trap.height) || 0);

/** 0.17.0: is the creature big enough to set this trap off by stepping on it (Small by default: a rat walks by)? Never asked of a door or a chest. */
const heavyEnough = (h, token) => bigEnough(creatureSize(token), h.trap.minSize);

/**
 * The creature (a token, not an object: a trap token, a spiritual weapon) sets the trap off on its trigger: the trap goes off on entry
 * (not a lever's click-only trap), the creature is low enough and big enough.
 */
export const setsOff = (h, token, region=h?.triggerRegion) => !!h && !!token && !isTrapToken(token) && !engineObjectToken(token)
  && enterActivated(h) && lowEnough(h, token, region) && heavyEnough(h, token);
