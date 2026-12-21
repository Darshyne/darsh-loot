/**
 * Lot 3d — hazards (mould, gas, brambles, fire): a « DAS · Trap » zone whose `variant` is `hazard` (TRP-53 to TRP-56, TRP-87). The
 * pure rules are in core/hazards.mjs; here, what happens at the table.
 *
 * - **Entry**: runtime/traps.mjs `entered` does not stop a token entering a hazard, and its `fireTrap` hands a hazard over to
 *   `hazardStrike` (one line): no pause, no combat, no advanced mode, no `armed: false` written (TRP-54, TRP-55). It hits only the
 *   creature that entered (TRP-87), at most once per combat turn (`hazardHits`, written by the GM who strikes).
 * - **Turn start**: the core sends `tokenTurnStart` from ONE designated GM to every client (client/documents/combat.mjs `#onStartTurn`,
 *   client/documents/region.mjs `_triggerEvent`). The GM who sent it acts — whether or not it is the module's active GM (lot 3 study §J).
 * - **Disarm**: refused unless the hazard's box is ticked (TRP-56), on the player's side before any roll and again at the GM.
 * - **Feedback**: a public card, floating text and a sound for everyone (runtime/feedback.mjs), then the Core resolves the save (it
 *   waits for Dice So Nice). `darsh-loot.trapFired` is emitted with `kind: "hazard"` (DAS · Animations may play it).
 *
 * The strike itself is runtime/traps.mjs `resolveTrap`, handed over at registration (`registerHazards`) to avoid an import cycle.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { feedbackCard } from "./feedback.mjs";
import { TrapZoneType } from "../adapter/trap-behavior.mjs";
import { trapHandle, trapMasked, isTrapToken } from "../adapter/trapped.mjs";
import { engineObjectToken } from "../adapter/engine.mjs";
import { armedAt } from "../core/traps.mjs";
import { isHazard, disarmRefused, turnKey, hitDue, hitsAfter, hazardChanges } from "../core/hazards.mjs";

export { isHazard, disarmRefused };

/** The sound of a hazard that strikes (a core sound: Loot plays no trap sound of its own, lot 4 study). */
const HIT_SOUND = "sounds/combat/epic-turn-1hit.ogg";

/** runtime/traps.mjs `resolveTrap(h, triggerer, choice)`, given by `registerHazards`. */
let resolve = null;

/** The strikes under way, `hazard uuid|token id`: one at a time per creature and hazard on this client. */
const striking = new Set();

const hazardName = h => h.name || loc("Hazard.ThisHazard");

/** The started combat of this scene, if any. */
const combatOf = scene => game.combats.find(c => c.started && (c.scene?.id === scene?.id)) ?? null;

/** The creatures standing in the hazard's own region (a trap token or a spiritual weapon is not one). */
function creaturesIn(h) {
  const region = h.region;
  return (h.scene?.tokens ?? []).filter(t => !isTrapToken(t) && !engineObjectToken(t) && (t.regions?.has?.(region) === true));
}

/**
 * At a GM: the hazard strikes this creature — unless it was already hit in this combat turn (`key`), the hazard is disarmed or out of
 * play. `force` (the GM's own « Set off »): no memory checked. Resolves to true when it struck.
 */
async function hit(h, token, { key=turnKey(combatOf(h.scene)), force=false }={}) {
  if ( !resolve || !token ) return false;
  const lock = `${h.uuid}|${token.id}`;
  if ( striking.has(lock) ) return false;
  if ( !force && (!armedAt(h.trap, game.time.worldTime) || trapMasked(h) || !hitDue(h.trap.hazardHits, token.id, key)) ) return false;
  striking.add(lock);
  try {
    const memory = hitsAfter(h.trap.hazardHits, token.id, key);
    if ( memory ) {
      await h.update({ hazardHits: memory });
      h.trap.hazardHits = memory;
    }
    const names = { name: token.name ?? "", hazard: hazardName(h) };
    await feedbackCard(token, loc("Hazard.HitCard", names), { kind: "refused", icon: "fa-solid fa-skull-crossbones", sound: HIT_SOUND,
      float: loc("Hazard.FloatHit") });
    log.info(`hazard ${hazardName(h)}: strikes ${token.name}${key ? ` (turn ${key})` : ""}`);
    return await resolve({ ...h, kind: "hazard" }, token, { targets: [token] });
  } catch(err) {
    log.warn(`hazard ${hazardName(h)}:`, err.message);
    return false;
  } finally {
    striking.delete(lock);
  }
}

/**
 * runtime/traps.mjs `fireTrap` on a hazard, at the active GM: a creature that entered (or a lever's user) is struck alone, once per
 * turn; the GM's own « Set off » (no creature) strikes every creature inside, memory or not. Never a pause or a combat (TRP-55).
 */
export async function hazardStrike(h, triggerer=null, { gm=false }={}) {
  if ( triggerer ) return hit(h, triggerer);
  if ( !gm ) return false;
  let struck = false;
  for ( const token of creaturesIn(h) ) struck = (await hit(h, token, { force: true })) || struck;
  return struck;
}

/** The core's `tokenTurnStart` on a hazard's region: the GM who sent the event acts (study §J), not every client. */
function onTurnStart(behavior, event) {
  if ( !event.user?.isSelf || !game.user.isGM ) return;
  const h = trapHandle(behavior);
  const token = event.data?.token;
  if ( !h || !isHazard(h.trap) || !token || isTrapToken(token) || engineObjectToken(token) ) return;
  const combat = event.data.combat ?? combatOf(h.scene);
  const key = turnKey(combat ? { id: combat.id, round: event.data.round ?? combat.round, turn: event.data.turn ?? combat.turn } : null);
  hit(h, token, { key });
}

/** At the player's: a hazard that cannot be disarmed is refused before any roll (TRP-56). True when refused. */
export function refuseHazardDisarm(h) {
  if ( !h || !disarmRefused(h.trap) ) return false;
  ui.notifications.warn(loc("Hazard.NotDisarmable", { hazard: hazardName(h) }));
  return true;
}

/** At the GM (disarm query): the same refusal, whoever asks. Returns the handle. */
export function disarmableHandle(h) {
  if ( h && disarmRefused(h.trap) ) throw new Error(loc("Hazard.NotDisarmable", { hazard: hazardName(h) }));
  return h;
}

/**
 * GM (module API, macro; the trap window gets its « hazard view » at lot 4c): make a « DAS · Trap » zone a hazard — visible to everyone
 * at once, not disarmable unless `disarmable` — or a trap again (`hazard: false`). Takes the behavior or its region.
 */
export async function setHazard(target, { hazard=true, disarmable=false }={}) {
  if ( !game.user.isGM ) return null;
  const behavior = (target?.documentName === "Region") ? target.behaviors.find(b => b.type === `${MODULE_ID}.trap`) : target;
  if ( behavior?.type !== `${MODULE_ID}.trap` ) return null;
  const changes = hazardChanges({ hazard, disarmable });
  await behavior.update(Object.fromEntries(Object.entries(changes).map(([k, v]) => [`system.${k}`, v])));
  log.info(`trap ${behavior.system.label || behavior.name}: ${hazard ? "hazard" : "trap"}${hazard && disarmable ? " (disarmable)" : ""}`);
  return behavior;
}

/**
 * At the GM who made the change: a trap zone that just became a hazard (its settings form, a macro) is visible at once (TRP-53) and
 * set off by any creature — unless that is already so (`setHazard` writes it all in one go).
 */
function onHazardSwitch(behavior, changes, options, userId) {
  if ( (userId !== game.user.id) || (behavior.type !== `${MODULE_ID}.trap`) || (changes.system?.variant !== "hazard") ) return;
  if ( !behavior.system.hidden?.enabled && (behavior.system.minSize === "tiny") ) return;
  const { variant, disarmable, hazardHits, ...visible } = hazardChanges();
  return behavior.update(Object.fromEntries(Object.entries(visible).map(([k, v]) => [`system.${k}`, v])));
}

/** At init: the strike of runtime/traps.mjs, and the turn-start handler of the « DAS · Trap » behavior. */
export function registerHazards(resolveTrap) {
  resolve = resolveTrap;
  TrapZoneType.onTurnStart = onTurnStart;
  route("updateRegionBehavior", "hazard: visible from the start", onHazardSwitch);
}
