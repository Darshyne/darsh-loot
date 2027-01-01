/**
 * TRP-142, TRP-143 (they replace TRP-13 and the lot 5 part of TRP-44 / TRP-45): the GM drops a trap on the canvas — a trap actor (world,
 * DMG, a world compendium), a DMG trap item from the sidebar or a compendium, an item of the GM's own marked « trap »
 * (runtime/trap-mark.mjs) — and one hidden trap token is placed where it lands, on the viewed level, and nothing else
 * (runtime/trap-token-create.mjs). On a chest or a door, the GM is first asked whether the object is to carry the trap itself (TRP-150).
 *
 * Foundry's `dropCanvasData` (client/canvas/board.mjs) is called with `Hooks.call` and is synchronous: the decision is taken from
 * what is already loaded (core/trap-drop.mjs), `false` stops Foundry's own drop (which would import a second copy of a compendium's
 * actor), and the token is placed afterwards. runtime/drop.mjs listens to the same hook (an item on the ground) and asks
 * `isTrapDrop` first, whatever the order of the two.
 */
import { log } from "../shared.mjs";
import { routeClaim } from "./router.mjs";
import { dropKind } from "../core/trap-drop.mjs";
import { actorDropFacts, warmTrapActorIndex } from "../adapter/trap-carrier.mjs";
import { dmgTrapActorOf } from "../core/dmg-traps.mjs";
import { isMarkedTrapItem, trapActorForItem } from "../adapter/trap-actor.mjs";
import { placeTrapToken } from "./trap-token-create.mjs";
import { createAndOpen } from "./trap-gesture.mjs";
import { askTrapPlace } from "./trap-onto.mjs";
import { actorToPlace } from "./trap-ready.mjs";
import { zonesOfActor } from "./trap-actor-zones.mjs";
import { modelDropped, dropSimpleTrap } from "./simple-trap-drop.mjs";

/**
 * An item's drop facts: on a sheet (an embedded item: loot, decision 3), a DMG trap item (its actor), marked « trap » (a world item).
 */
function itemFacts(uuid) {
  const owned = (foundry.utils.parseUuid(uuid)?.embedded?.length ?? 0) > 0;
  const dmgActor = owned ? null : dmgTrapActorOf(uuid);
  const doc = (owned || dmgActor) ? null : fromUuidSync(uuid, { strict: false });
  return { owned, dmgActor, marked: isMarkedTrapItem(doc) };
}

/** The facts of what is dropped, read synchronously, and whether it makes a trap. */
function trapDropOf(data) {
  if ( !game.user.isGM || !data?.uuid ) return null;
  const facts = { gm: true };
  if ( data.type === "Actor" ) facts.actor = actorDropFacts(data.uuid);
  else if ( data.type === "Item" ) facts.item = itemFacts(data.uuid);
  return dropKind(data, facts);
}

/** Is this drop a trap (then runtime/drop.mjs leaves it: no pile on the ground)? */
export const isTrapDrop = data => !!trapDropOf(data);

/** `dropCanvasData`: a trap dropped makes a trap token — `false` and Foundry places nothing itself. */
function onDropCanvasData(board, data, event) {
  const drop = trapDropOf(data);
  if ( !drop ) return undefined;
  const point = { x: data.x, y: data.y, elevation: data.elevation };
  placeTrap(drop, data.uuid, point, { snap: !event?.shiftKey }).catch(err => log.warn("trap drop: failed:", err.message));
  return false;
}

/** The trap of a drop: a marked item first gets (or finds) its carrier actor. On a chest or a door, the GM chooses (TRP-150). */
async function placeTrap(drop, uuid, point, options) {
  // An item of the GM's own has an actor only once dropped: none is made to answer the question.
  const actorUuid = (drop.kind === "markedItem") ? null : (drop.actor ?? uuid);
  const place = await askTrapPlace(point, async () => !!actorUuid && (zonesOfActor(await actorToPlace(actorUuid)).length > 0));
  if ( !place ) return null;
  const model = (drop.kind === "actor") ? modelDropped(uuid) : null;   // « Simple trap »: a new trap of the GM's own (TRP-168)
  if ( model ) return dropSimpleTrap(model, { point, force: place.answered, carrier: place.carrier, ...options });
  let actor = drop.actor;
  if ( drop.kind === "markedItem" ) actor = (await trapActorForItem(fromUuidSync(uuid))).uuid;
  if ( place.carrier ) return createAndOpen({ carrier: place.carrier, actor });
  return placeTrapToken({ actor, point, force: place.answered, ...options });
}

/** GM: places a trap actor of this world at this point of the viewed scene, as if it had been dropped there. Null: given up or refused. */
export const placeTrapActor = (uuid, point) => placeTrap({ kind: "actor", actor: uuid }, uuid, point, { snap: true });

export function registerTrapDrop() {
  routeClaim("dropCanvasData", "drop a trap actor or item: a trap token", onDropCanvasData);
  if ( game.user.isGM ) warmTrapActorIndex().catch(err => log.warn("trap drop: actor index:", err.message));
}
