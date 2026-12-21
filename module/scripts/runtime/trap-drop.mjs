/**
 * Lot 5a (TRP-44 replaced, TRP-45): the GM drops a trap on the canvas — a trap actor (world, DMG, a world compendium) — and an image
 * trap is made where it lands (its one-square trigger, its effect area, its origin tile) on the viewed level, then its window opens
 * (runtime/trap-gesture.mjs). Never a token any more: a trap token is still made by ticking « Trap » in a placed token's window (TRP-71).
 *
 * Foundry's `dropCanvasData` (client/canvas/board.mjs) is called with `Hooks.call` and is synchronous: the decision is taken from
 * what is already loaded (core/trap-drop.mjs), `false` stops Foundry's own drop (no token), and the creation runs afterwards.
 * runtime/drop.mjs listens to the same hook (an item on the ground) and asks `isTrapDrop` first, whatever the order of the two.
 */
import { log } from "../shared.mjs";
import { routeClaim } from "./router.mjs";
import { dropKind } from "../core/trap-drop.mjs";
import { actorDropFacts, warmTrapActorIndex } from "../adapter/trap-carrier.mjs";
import { createAndOpen } from "./trap-gesture.mjs";

/** The facts of what is dropped, read synchronously, and whether it makes a trap. */
function trapDropOf(data) {
  if ( !game.user.isGM || !data?.uuid ) return null;
  const facts = { gm: true };
  if ( data.type === "Actor" ) facts.actor = actorDropFacts(data.uuid);
  const kind = dropKind(data, facts);
  return kind ? { ...kind, system: facts.actor?.system ?? null } : null;
}

/** Is this drop a trap (then runtime/drop.mjs leaves it: no pile on the ground)? */
export const isTrapDrop = data => !!trapDropOf(data);

/** `dropCanvasData`: a trap dropped makes an image trap — `false` and Foundry places nothing itself. */
function onDropCanvasData(board, data) {
  const drop = trapDropOf(data);
  if ( !drop ) return undefined;
  const point = { x: data.x, y: data.y };
  createAndOpen({ point, actor: drop.actor, system: drop.system })
    .catch(err => log.warn("trap drop: failed:", err.message));
  return false;
}

export function registerTrapDrop() {
  routeClaim("dropCanvasData", "drop a trap actor: an image trap", onDropCanvasData);
  if ( game.user.isGM ) warmTrapActorIndex().catch(err => log.warn("trap drop: actor index:", err.message));
}
