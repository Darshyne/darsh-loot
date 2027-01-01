/**
 * Thrown weapons (SPEC §3.10): a **thrown** weapon (the engine's « Lancer » action, or a target beyond reach — see
 * adapter/engine.mjs `thrownAttack`) leaves the thrower's hand.
 *  - Hit: one time in two it stays **stuck** in the target (in its inventory: stealable, recoverable on its
 *    death) — otherwise it **falls to the ground** in the target's square.
 *  - Miss: it flies **past** the target (1 to 3 squares, a bit to the side) and falls, **stopped by walls**.
 * On the active GM's side, once per attack, at the end of the engine's resolution (its public hook). On the ground: a pile (§3.8),
 * **without a flight effect** (user request: the throw is already animated by the engine), the landing sound only;
 * stuck: nothing.
 *
 * 0.15.1: dnd5e already removes the thrown unit from the sheet (documents/activity/attack.mjs:191-192, except a « de retour » weapon) — it
 * is not counted down a second time (`copy`, `alreadySpent`). A returning weapon (`ret`) comes back to the hand: nothing falls.
 * Core §727: a weapon that vanishes after the attack (Core content `vanishes`, Psychic Blade) leaves nothing behind either.
 * From an NPC, the creature's own weapon falls as its « équipement » version, one the GM made or changed as it is (adapter/drop.mjs
 * `keepsItsForm`, issue #34); a creature attack does not fall.
 */
import { setting, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { putOnGround } from "./drop.mjs";
import { RESOLUTION_HOOK, thrownAttack, engineVanishes } from "../adapter/engine.mjs";
import { moveItem, keepsItsForm } from "../adapter/drop.mjs";
import { lodges, missLanding, stopBefore } from "../core/throw.mjs";

/** Attacks already processed (the engine publishes each step, sometimes the last one twice). */
const handled = new Set();

const centerOf = token => {
  const size = token.parent.grid.size;
  const s = token._source;
  return { x: s.x + ((s.width * size) / 2), y: s.y + ((s.height * size) / 2) };
};

const roll = async formula => (await new Roll(formula).evaluate({ allowInteractive: false })).total;

/** The landing point of a missed weapon, brought back in front of the first wall between the target and it (scene viewed by the GM). */
function blockedByWalls(scene, origin, landing) {
  if ( canvas.scene !== scene ) return landing;
  const hit = CONFIG.Canvas.polygonBackends.move.testCollision(origin, landing, { type: "move", mode: "closest" });
  return hit ? stopBefore(origin, hit, scene.grid.size) : landing;
}

async function onResolution(resolution) {
  if ( !setting("thrownWeapons") || (game.users.activeGM?.isSelf !== true) ) return;
  const attack = thrownAttack(resolution);
  if ( !attack || handled.has(attack.id) ) return;
  handled.add(attack.id);
  const { item, thrower, targets } = attack;
  const target = targets[0];
  if ( !target || !thrower.actor.items.get(item.id) ) return;
  if ( item.system.properties?.has("ret") ) return log.info(`${item.name}: a returning weapon, back in hand`);
  // Core §727: a weapon that vanishes after the attack (Psychic Blade): the Core keeps dnd5e from spending it, nothing lands.
  if ( engineVanishes(item) ) return log.info(`${item.name}: vanishes after the attack, nothing lands`);
  const scene = thrower.parent;
  const from = centerOf(thrower);
  const at = centerOf(target.token);
  const level = target.token._source.level ?? thrower._source.level ?? null;
  const elevation = target.token._source.elevation ?? 0;

  if ( target.hit && lodges(await roll("1d2")) && target.token.actor && (target.token.actor !== thrower.actor) ) {
    // Stuck: no effect from us (the throw is already animated by the engine and its animations).
    const moved = await moveItem(thrower.actor, target.token.actor, item.id, 1,
      { copy: true, exact: await keepsItsForm(thrower.actor, item) });
    log.info(moved.kept ? `${item.name}: a creature's attack, nothing lodged` : `${item.name} lodged in ${target.token.name}`);
    return;
  }
  let point = at;
  if ( !target.hit ) {
    const landing = missLanding(from, at, await roll("1d3"), (await roll("1d3")) - 2, scene.grid.size);
    point = blockedByWalls(scene, at, landing);
  }
  const region = await putOnGround({ scene, point, level, elevation, from, item, owner: thrower.actor, quantity: 1, flight: false, alreadySpent: true });
  if ( !region ) return log.info(`${item.name}: a creature's attack, nothing on the ground`);
  log.info(`${item.name} ${target.hit ? "dropped at the feet of" : "missed, landed beyond"} ${target.token.name}`);
}

export function registerThrow() {
  route(RESOLUTION_HOOK, "thrown weapons", resolution => { onResolution(resolution); });
}
