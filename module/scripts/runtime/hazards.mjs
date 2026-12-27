/**
 * Lot 3d — hazards (mould, gas, brambles, fire): a « DAS · Trap » zone whose `variant` is `hazard` (TRP-53 to TRP-56, TRP-87). The
 * pure rules are in core/hazards.mjs; here, what happens at the table.
 *
 * - **One area**: a hazard is its own region; it has no separate trigger (`toHazard` clears it, and gives it back with the rest when the
 *   zone becomes a trap again) — the owner's decision (2026-12-21), set in one place: core/hazards.mjs `HAZARD_ONE_AREA`.
 * - **Entry**: runtime/traps.mjs `entered` does not stop a token entering a hazard, and its `fireTrap` hands a hazard over to
 *   `hazardStrike`: no pause, no combat, no `armed: false` written (TRP-54, TRP-55). It hits only the creature that
 *   entered (TRP-87), at most once per combat turn (`hazardHits`, written by the GM who strikes).
 * - **Turn start**: the core sends `tokenTurnStart` from ONE designated GM to every client (client/documents/combat.mjs `#onStartTurn`,
 *   client/documents/region.mjs `_triggerEvent`). The GM who sent it acts — whether or not it is the module's active GM (lot 3 study §J).
 *   A turn passed over (`skipped`: « Next round », a jump of several turns) strikes nobody. Entry and turn start judge the creature with
 *   the same checks (adapter/trap-reach.mjs `setsOff`: height, size, not an object).
 * - **One strike at a time** on a client: the strike targets through the GM's own targets (runtime/traps.mjs `useOnTargets`), and the
 *   memory is read again just before each write — two creatures entering together are struck one after the other, once each.
 * - **Disarm**: refused unless the hazard's box is ticked (TRP-56), on the player's side before any roll and again at the GM.
 * - **Feedback**: a public card, floating text and a sound for everyone (runtime/feedback.mjs), then the Core resolves the save (it
 *   waits for Dice So Nice). `darsh-loot.trapFired` is emitted with `kind: "hazard"` (DAS · Animations may play it).
 *
 * The strike itself is runtime/traps.mjs `resolveTrap`, handed over at registration (`registerHazards`) to avoid an import cycle.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { feedbackCard } from "./feedback.mjs";
import { tellNobody } from "./trap-by-hand.mjs";
import { TrapZoneType, TRAP_ZONE } from "../adapter/trap-behavior.mjs";
import { trapHandle, trapMasked, isTrapToken } from "../adapter/trapped.mjs";
import { engineObjectToken } from "../adapter/engine.mjs";
import { setsOff } from "../adapter/trap-reach.mjs";
import { armedAt } from "../core/traps.mjs";
import { isHazard, disarmRefused, turnKey, hitDue, hitsAfter, toHazard, toTrap } from "../core/hazards.mjs";

export { isHazard, disarmRefused };

/** The sound of a hazard that strikes (a core sound: Loot plays no trap sound of its own, lot 4 study). */
const HIT_SOUND = "sounds/combat/epic-turn-1hit.ogg";

/** Where a trap keeps what it had before it became a hazard (core/hazards.mjs `toHazard`). */
const MEMO_FLAG = "beforeHazard";

/** Our own writes of the variant: the « switched by hand » watcher leaves them alone. */
const OWN_WRITE = "dloHazardSet";

/** runtime/traps.mjs `resolveTrap(h, triggerer, choice)`, given by `registerHazards`. */
let resolve = null;

/** The strikes of this client, one after the other. */
let queue = Promise.resolve();

const hazardName = h => h.name || loc("Hazard.ThisHazard");

/** The started combat of this scene, if any. */
const combatOf = scene => game.combats.find(c => c.started && (c.scene?.id === scene?.id)) ?? null;

/** The creatures standing in the hazard's own region (a trap token or a spiritual weapon is not one). */
function creaturesIn(h) {
  const region = h.region;
  return (h.scene?.tokens ?? []).filter(t => !isTrapToken(t) && !engineObjectToken(t) && (t.regions?.has?.(region) === true));
}

/** The « once per turn » memory as stored now (a handle is a snapshot: another strike may have written since). */
const memoryOf = h => h.doc?.system?.hazardHits ?? h.trap.hazardHits;

/**
 * At a GM, in the queue: the hazard strikes this creature — unless it was already hit in this combat turn (`key`), the hazard is disarmed
 * or out of play. `force` (the GM's own « Set off »): no memory checked. Resolves to true when it struck.
 */
async function hitNow(h, token, { key, force, favour }) {
  const hits = memoryOf(h);
  if ( !force && (!armedAt(h.trap, game.time.worldTime) || trapMasked(h) || !hitDue(hits, token.id, key)) ) return false;
  const memory = hitsAfter(hits, token.id, key);
  if ( memory ) {
    await h.update({ hazardHits: memory });
    h.trap.hazardHits = memory;
  }
  const names = { name: token.name ?? "", hazard: hazardName(h) };
  await feedbackCard(token, loc("Hazard.HitCard", names), { kind: "refused", icon: "fa-solid fa-skull-crossbones", sound: HIT_SOUND,
    float: loc("Hazard.FloatHit") });
  log.info(`hazard ${hazardName(h)}: strikes ${token.name}${key ? ` (turn ${key})` : ""}`);
  return resolve({ ...h, kind: "hazard" }, token, { targets: [token], favour });
}

/** Queue a strike: each one waits for the one before, whatever happened to it. */
function hit(h, token, { key=turnKey(combatOf(h.scene)), force=false, favour=null }={}) {
  if ( !resolve || !token ) return Promise.resolve(false);
  const run = queue.then(() => hitNow(h, token, { key, force, favour })).catch(err => {
    log.warn(`hazard ${hazardName(h)}:`, err.message);
    return false;
  });
  queue = run;
  return run;
}

/**
 * runtime/traps.mjs `fireTrap` on a hazard, at the active GM: a creature that entered (or a lever's user) is struck alone, once per
 * turn; the GM's own « Set off » (no creature) strikes every creature inside, memory or not; with nobody inside, the chat says so
 * (TRP-172). Never a pause or a combat (TRP-55).
 */
export async function hazardStrike(h, triggerer=null, { gm=false, favour=null }={}) {
  if ( triggerer ) return hit(h, triggerer);
  if ( !gm ) return false;
  const inside = creaturesIn(h);
  if ( !inside.length ) await tellNobody(h);
  let struck = false;
  for ( const token of inside ) struck = (await hit(h, token, { force: true, favour })) || struck;
  return struck;
}

/**
 * A creature starts its turn in this hazard's region (the core's `tokenTurnStart`): struck if the turn is really played (not
 * `skipped`), the region is the hazard's area, and the creature passes the same checks as on entry. Resolves to true when it struck.
 */
export function turnStartStrike(h, region, event) {
  const data = event?.data ?? {};
  const token = data.token;
  if ( !h || !isHazard(h.trap) || data.skipped || (h.triggerRegion !== region) || !setsOff(h, token, region) ) return Promise.resolve(false);
  const combat = data.combat ?? combatOf(h.scene);
  const key = turnKey(combat ? { id: combat.id, round: data.round ?? combat.round, turn: data.turn ?? combat.turn } : null);
  return hit(h, token, { key });
}

/** The core's event on the behavior: only the GM who sent it acts (study §J), not every client. */
function onTurnStart(behavior, event) {
  if ( !event.user?.isSelf || !game.user.isGM ) return;
  turnStartStrike(trapHandle(behavior), behavior.region, event);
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

const prefixed = changes => Object.fromEntries(Object.entries(changes).map(([k, v]) => [`system.${k}`, v]));

/**
 * Write the switch: to a hazard, keeping what the trap had (its first memo only); back to a trap, giving it back and forgetting it.
 * `system`: the settings the trap had just before (for a switch by hand, the update already carried the new variant).
 */
async function writeSwitch(behavior, hazard, { disarmable=false, system=behavior.system }={}) {
  if ( hazard ) {
    const { changes, memo } = toHazard(system, { disarmable });
    const flags = memo ? { [`flags.${MODULE_ID}.${MEMO_FLAG}`]: memo } : {};
    await behavior.update({ ...prefixed(changes), ...flags }, { [OWN_WRITE]: true });
  } else {
    const memo = behavior.getFlag(MODULE_ID, MEMO_FLAG) ?? null;
    await behavior.update(prefixed(toTrap(memo)), { [OWN_WRITE]: true });
    if ( memo ) await behavior.unsetFlag(MODULE_ID, MEMO_FLAG);
  }
}

/**
 * At a GM's: make a « DAS · Trap » zone a hazard — one area visible to everyone at once, not disarmable unless `disarmable` — or a trap
 * again (`hazard: false`), with what it had before. Takes the behavior or its region. TRP-138: an inner function — a trap and a hazard are
 * made apart (runtime/trap-create.mjs) and nothing the GM or another module reaches turns one into the other; the bench calls it through
 * `api.mcp` (runtime/testing.mjs), to check what a zone converted by an older version keeps.
 */
export async function setHazard(target, { hazard=true, disarmable=false }={}) {
  if ( !game.user.isGM ) return null;
  const behavior = (target?.documentName === "Region") ? target.behaviors.find(b => b.type === TRAP_ZONE) : target;
  if ( behavior?.type !== TRAP_ZONE ) return null;
  if ( !hazard && !isHazard(behavior.system) ) return behavior;   // a trap that never was a hazard is left as it is
  await writeSwitch(behavior, hazard, { disarmable });
  log.info(`trap ${behavior.system.label || behavior.name}: ${hazard ? "hazard" : "trap"}${hazard && disarmable ? " (disarmable)" : ""}`);
  return behavior;
}

/** Before an update by hand (the old settings sheet): note what the trap had, the switch is written after it. */
function onPreSwitch(behavior, changes, options) {
  const variant = changes.system?.variant;
  if ( (behavior.type !== TRAP_ZONE) || options[OWN_WRITE] || !variant || (variant === behavior.system.variant) ) return;
  options.dloHazardBefore = behavior.system.toObject();
}

/** At the GM who made it: a variant switched by hand gets the same visibility, memo and give-back as `setHazard`. */
function onSwitch(behavior, changes, options, userId) {
  if ( (userId !== game.user.id) || !options.dloHazardBefore ) return;
  return writeSwitch(behavior, isHazard(behavior.system), { disarmable: behavior.system.disarmable, system: options.dloHazardBefore });
}

/** At init: the strike of runtime/traps.mjs, and the turn-start handler of the « DAS · Trap » behavior. */
export function registerHazards(resolveTrap) {
  resolve = resolveTrap;
  TrapZoneType.onTurnStart = onTurnStart;
  route("preUpdateRegionBehavior", "hazard: note the trap before a switch by hand", onPreSwitch);
  route("updateRegionBehavior", "hazard: a switch by hand, visible and given back", onSwitch);
}
