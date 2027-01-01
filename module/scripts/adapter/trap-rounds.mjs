/**
 * TRP-159, read on the scene: the running combat of a scene, and whom a trap that acts each round strikes at its turn. The rules of the
 * line are pure (core/trap-rounds.mjs).
 */
import { MODULE_ID } from "../shared.mjs";
import { engineEventKey } from "./engine.mjs";
import { strikesWithArea, asksAim } from "../core/trap-attack-area.mjs";
import { layAttackArea, tokenArea } from "./trap-attack-area.mjs";
import { trapTargets } from "./trap-targets.mjs";
import { setsOff } from "./trap-reach.mjs";

/** The running combat of this scene, or null: its own, else one tied to no scene with a combatant here. The one on screen first. */
export function combatOn(scene) {
  if ( !scene ) return null;
  const here = (game.combats ?? []).filter(c => c.started && (c.scene ? (c.scene.id === scene.id)
    : !!c.combatants?.some(x => x.sceneId === scene.id)));
  return here.find(c => c.active) ?? here[0] ?? null;
}

/** The key of a trap's line in the tracker, before the trap's uuid. */
export const LINE_KEY = `${MODULE_ID}.trap:`;

/** The id of this trap's line in the running combat of its scene, or null. */
export const lineIdOf = h => combatOn(h.scene)?.combatants.find(c => engineEventKey(c) === LINE_KEY + h.uuid)?.id ?? null;

const alive = token => !token.actor?.statuses?.has("dead");

/** The creatures standing on a trap's trigger that would set it off by stepping there. */
function onTrigger(h) {
  const region = h.triggerRegion;
  if ( !region ) return [];
  const size = h.scene.grid.size;
  return h.scene.tokens.filter(t => {
    const s = t._source;
    if ( !setsOff(h, t) || (s.level && (typeof region.includedInLevel === "function") && !region.includedInLevel(s.level)) ) return false;
    return region.polygonTree.testPoint({ x: s.x + (s.width * size / 2), y: s.y + (s.height * size / 2) });
  });
}

/**
 * Whom the trap strikes at its turn, and whom it goes at: its zone or its squares as ever; its attack's own area, along its stored
 * direction, else at a creature on its trigger; « whoever sets it off », those on its trigger. The dead are left alone.
 * @returns {{ setter: TokenDocument|null, targets: TokenDocument[] }}   nobody: it does nothing this turn
 */
export function roundTargets(h) {
  if ( h.effectRegion ) return { setter: null, targets: trapTargets(h, null).filter(alive) };
  const standing = onTrigger(h).filter(alive), setter = standing[0] ?? null;
  if ( !strikesWithArea(h.trap) ) return { setter, targets: standing };
  if ( !setter && asksAim(h.trap, tokenArea(h.token, h.trap.activity)) ) return { setter: null, targets: [] };
  const area = layAttackArea(h, setter);
  return { setter, targets: (area?.targets ?? standing).filter(alive) };
}
