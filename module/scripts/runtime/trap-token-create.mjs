/**
 * TRP-142, TRP-143: a trap dropped on the scene is one hidden trap token, and nothing else — no region, no window. The token is an
 * unlinked one of the world actor of that kind of trap: the actor dropped when it is a world one, else its one world copy, in the
 * folder « DAS · Traps » (adapter/trap-actor.mjs). Its trigger is its own squares, its effect whoever sets it off
 * (core/trap-token.mjs `bornTrap`) or, for an attack with an area of its own, that area (TRP-157, runtime/trap-attack-area.mjs); the GM opens its menu for the rest.
 * An actor that carries zones (TRP-203) is laid with them, in one gesture: both or neither (runtime/trap-actor-zones.mjs).
 * Feedback: a notification to the GM. No sound, no animation: the players do not see it.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { bornTrap } from "../core/trap-token.mjs";
import { placeableActor } from "./trap-ready.mjs";
import { confirmOccupied } from "./trap-gesture.mjs";
import { zonesOfActor, layActorZones, takeBackZones, tellLeftOut } from "./trap-actor-zones.mjs";

function refused(key, data) {
  ui.notifications.warn(loc(key, data));
  return null;
}

/**
 * GM: place the trap token of this actor where it was dropped, on the viewed level.
 * @param {{ actor?: string, make?: () => Promise<Actor|null>, point: {x: number, y: number, elevation?: number}, snap?: boolean,
 *   force?: boolean, quiet?: boolean }} options  `actor`: its UUID, of the world or of a compendium; `make`: instead, makes the actor once
 *   the drop is accepted; `force`: skip the question of an occupied square (already answered); `quiet`: the caller tells the GM
 * @returns {Promise<TokenDocument|null>}  null: refused or given up, nothing placed
 */
export async function placeTrapToken({ actor: uuid, make=null, point, snap=true, force=false, quiet=false }) {
  if ( !game.user.isGM ) return null;
  const scene = canvas?.scene;
  if ( !game.user.can("TOKEN_CREATE") ) return refused("TrapToken.NoRight");
  if ( !scene || !canvas.dimensions.rect.contains(point.x, point.y) ) return refused("TrapGesture.OutOfScene");
  if ( !force && !(await confirmOccupied(point)) ) return null;
  const actor = await (make ? make() : placeableActor(uuid));
  if ( !actor ) return refused("TrapToken.NoActor");
  const zones = zonesOfActor(actor), own = zones.length ? { _id: foundry.utils.randomID() } : {};   // its zones name it before it is there
  let laid = null;
  try {
    const token = await actor.getTokenDocument({
      ...own,
      hidden: true, actorLink: false, displayName: CONST.TOKEN_DISPLAY_MODES.OWNER_HOVER, displayBars: CONST.TOKEN_DISPLAY_MODES.NONE,
      // A thing on the ground, under whoever stands there now or steps on it: on top, it would take their hover, click and drag.
      sort: Math.min(0, ...scene.tokens.map(t => t.sort ?? 0)) - 1,
      locked: true   // TRP-160: neither dragged nor taken by the selection rectangle; its menu unlocks it
    }, { parent: scene });
    token.updateSource({ [`flags.${MODULE_ID}.trap`]: bornTrap(actor.prototypeToken?.flags?.[MODULE_ID]?.trap) });
    token.updateSource(CONFIG.Token.objectClass._getDropActorPosition(token, point, { snap }));
    if ( zones.length ) {
      laid = await layActorZones(token, zones);
      token.updateSource(laid.links);
    }
    const made = await token.constructor.create(token, { parent: scene, ...(zones.length ? { keepId: true } : {}) });
    if ( !made ) { await takeBackZones(scene, laid); return null; }   // another module's veto
    log.info(`trap token placed: ${made.uuid} (${actor.uuid})`);
    if ( !quiet ) ui.notifications.info(loc("TrapToken.Placed", { name: foundry.utils.escapeHTML(made.name) }));
    if ( laid?.left.length ) tellLeftOut(made, laid.left);
    return made;
  } catch(err) {
    if ( !scene.tokens.has(own._id) ) await takeBackZones(scene, laid);
    log.warn("trap token: not placed:", err.message);
    return refused("TrapGesture.Refused", { reason: err.message });
  }
}
