/**
 * TRP-153: a destructible trap (« Destructible » ticked in its window) in play. While it can be attacked (core/trap-body.mjs `attackableIn`) its
 * token carries the Core's mark and is hostile, so that a player aims at it like any enemy; otherwise it is an object of secret disposition, as
 * every trap: Foundry then gives a player neither its hover nor its target ring. Its HP gone, it is « destroyed », its one state
 * (runtime/trap-token-state.mjs), and gets no status of a dead creature: no corpse, no loot, no XP follow from it. Nor « Bloodied »: its look says it is damaged (TRP-181).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route, routeClaim } from "./router.mjs";
import { attackableIn, brokenBy } from "../core/trap-body.mjs";
import { engineAttackable, engineAttackableFlags } from "../adapter/engine.mjs";
import { isTrapToken, trapMasked } from "../adapter/trapped.mjs";
import { tokenTrap, tokenState, setTrapState } from "./trap-token-state.mjs";

const TRAP = `flags.${MODULE_ID}.trap`;
const HP = "system.attributes.hp.value";
/** What a creature gets from its Hit Points, and a trap never does. */
const CREATURE_STATUSES = ["dead", "unconscious", "bloodied"];
const isActiveGM = () => game.users.activeGM?.isSelf === true;

/** Its Hit Points back to their maximum: rearmed, or no longer destroyed. Nothing on a trap that is not destructible. */
export async function mendTrap(h) {
  const actor = h?.trap.destructible ? h.token?.actor : null, hp = actor?.system.attributes?.hp;
  if ( hp && (hp.value < hp.max) ) await actor.update({ [HP]: hp.max });
}

/** The mark and the disposition that go with what the trap is now. */
async function syncAttackable(token) {
  const h = tokenTrap(token);
  if ( !h ) return;
  const on = attackableIn(h.trap, tokenState(h).id);
  const { HOSTILE, SECRET } = CONST.TOKEN_DISPOSITIONS;
  if ( (on === engineAttackable(token)) && (!on || (token.disposition === HOSTILE)) ) return;   // a pasted token keeps the mark, not the disposition
  // Out of the Ctrl+Z history: undoing right after a paste would undo this write, and leave the trap there.
  await token.update({ ...engineAttackableFlags(on), disposition: on ? HOSTILE : SECRET }, { isUndo: true });
  log.info(`trap ${h.name}: ${on ? "can be attacked" : "is no longer a target"}`);
}

async function onHitPoints(token, value) {
  const h = token ? tokenTrap(token) : null;
  if ( !h || !brokenBy(h.trap, value) ) return;
  // TRP-196: out of play it stays there, unseen; it will be destroyed when it comes back.
  if ( trapMasked(h) ) await h.update({ armed: false, disarmed: true, destroyed: true, triggeredAt: null });
  else await setTrapState(h, "destroyed");
}

/**
 * On every client, a trap that has just stopped being a target: the target set on it and the hover are let go. Foundry sends no « pointer
 * out » to a token that takes the mouse no more, and either would still tell a player where a trap hidden again is.
 */
function letGo(token) {
  if ( token?.isTargeted ) token.setTarget(false, { releaseOthers: false });
  if ( token?.hover && token.document.isSecret ) token._onHoverOut(new Event("pointerout"));
}

const failed = err => log.warn("destructible trap:", err.message);

function onUpdateToken(token, changes, options, userId) {
  const trap = foundry.utils.getProperty(changes, TRAP);
  if ( (trap?.destructible === true) && token.actorLink && (userId === game.user.id) ) ui.notifications.warn(loc("TrapToken.Destructible.Linked", { name: foundry.utils.escapeHTML(token.name) }));
  if ( isTrapToken(token) && ("disposition" in changes) && !engineAttackable(token) ) letGo(token.object);
  if ( !isActiveGM() ) return;
  // HP written in the token itself: Foundry announces no `updateActor` then (client/documents/actor-delta.mjs).
  const hp = foundry.utils.getProperty(changes, `delta.${HP}`);
  if ( hp !== undefined ) onHitPoints(token, hp).catch(failed);
  if ( !trap ) return;
  syncAttackable(token).catch(failed);
  const h = tokenTrap(token);
  if ( h && ((trap.destroyed === false) || ((trap.destructible === true) && !(token.actor?.system.attributes?.hp?.value > 0))) ) mendTrap(h).catch(failed);
}

/** Neither dead, unconscious nor bloodied: a trap is damaged, then destroyed. Whoever writes the status, dnd5e or the Core, on whatever client. */
function onPreCreateEffect(effect) {
  const token = effect.parent?.isToken ? effect.parent.token : null;
  if ( token && tokenTrap(token) && CREATURE_STATUSES.some(id => effect.statuses?.has(id)) ) return false;
}

/** A trap is not healed: « Rearm » repairs it. */
function onPreApplyDamage(actor, amount) {
  if ( !(amount < 0) || !actor?.isToken || !tokenTrap(actor.token) ) return;
  ui.notifications.warn(loc("TrapToken.NoHealing"));
  return false;
}

export function registerDestructibleTraps() {
  route("createToken", "destructible trap", token => { if ( isActiveGM() ) syncAttackable(token).catch(failed); });
  route("updateToken", "destructible trap", onUpdateToken);
  route("updateActor", "destructible trap: its Hit Points", (actor, changes) => {
    const hp = foundry.utils.getProperty(changes, HP);
    if ( isActiveGM() && actor.isToken && (hp !== undefined) ) onHitPoints(actor.token, hp).catch(failed);
  });
  // Out of play by its region, back in play.
  route("updateRegion", "destructible trap", (region, changes) => {
    if ( ("hidden" in changes) && isActiveGM() ) for ( const token of region.parent?.tokens ?? [] ) syncAttackable(token).catch(failed);
  });
  routeClaim("preCreateActiveEffect", "destructible trap: no status of a creature", onPreCreateEffect);
  routeClaim("dnd5e.preApplyDamage", "destructible trap: not healed", onPreApplyDamage);
}
