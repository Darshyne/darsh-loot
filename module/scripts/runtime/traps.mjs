/**
 * « DAS · Piège » traps (SPEC §3.12).
 *
 * - **Triggering**: a token (any) enters the trigger area, lower than its height. The client
 *   moving it stops it; the active GM stops all movements on the scene, then the trap actor uses its activity
 *   on the tokens of the **effect area** — the resolution (saving throw, damage, conditions) is the combat engine's, which
 *   knows how to play the activity of an actor without a token (checked on 2026-10-06). The trap disarms; it **rearms** never, by
 *   hand (« armé » checkbox), or after a delay in world time, checked on the next entry.
 * - A triggered trap is **spotted** (everyone saw it go off).
 * - **Spotted**: its region is marked « à éviter » for the engine (adapter/engine.mjs, its SPEC §103: its path goes around it) and it glows in
 *   red permanently (runtime/highlight.mjs); **disarmable** with a click (thieves' tools, the trap's DC) — a failure
 *   does nothing, or sets off the trap, according to its setting.
 * - Detection (passive, active search) is that of the « cachée » option (runtime/hidden.mjs).
 *
 * 0.16.0: **trapped chests and doors**. The same trap (actor, activity, effect area, rearm, disarming, detection) is
 * set on a container (`system.trap`) or a door (`flags.darsh-loot.trap`); everything goes through the trap handle
 * (adapter/trapped.mjs). It goes off **on opening** (the chest one opens, the lock that gives; the door that opens, through the core
 * or the engine) and / or **on a failed lockpick**. Without an effect area, it only affects the one who opens. Spotted, opening asks first:
 * disarm, open anyway or give up.
 */
import { MODULE_ID, loc, log, setting, sceneSetting, sentence } from "../shared.mjs";
import { perScene } from "./coalesce.mjs";
import { route } from "./router.mjs";
import { askGM } from "./take.mjs";
import { settled, flashAttackArea, withoutAttacker } from "./trap-attack-area.mjs";
import { aimTrap } from "./trap-aim.mjs";
import { layAttackArea } from "../adapter/trap-attack-area.mjs";
import { favourOf, playsOnNobody, targetModes } from "../core/trap-by-hand.mjs";
import { victimsByHand, tellNobody, publicOwnName } from "./trap-by-hand.mjs";
import { markTrapCard } from "../adapter/trap-card.mjs";
import { channel, feedbackCard, SOUNDS } from "./feedback.mjs";
import { waitForDice, newRollMessage } from "../adapter/dice.mjs";
import { haltScene } from "./hidden.mjs";
import { TRAP_ZONE, TRAP_RELAY, TrapZoneType, TrapRelayType, registerTrapBehavior, sceneTraps, relaysOf, trapFx } from "../adapter/trap-behavior.mjs";
import { setsOff } from "../adapter/trap-reach.mjs";
import { trapHandle, handleKnown, sourceKnown, anyKnown, disarmOffered, trapDistance, allTraps,
  isTokenTrap, disarmPlaces, sceneTrapTokens, enterActivated, trapMasked, publicTrapName } from "../adapter/trapped.mjs";
import { trapChecks, armedAt, firedUpdate, triggersOn, migrateZoneTrap } from "../core/traps.mjs";
import { registerTrapTokens } from "./trap-tokens.mjs";
import { mendTrap } from "./trap-destructible.mjs";
import { rollDisarm, disarmConfirmKey } from "./trap-roll.mjs";
import { disarmSucceeds } from "../core/trap-disarm.mjs";
import { trapGroupEntries } from "./trap-mask.mjs";
import { trapTokenEntries } from "./trap-token-menu.mjs";
import { isHazard, disarmRefused, hazardStrike, refuseHazardDisarm, disarmableHandle } from "./hazards.mjs";
import { trapConfigClass } from "../apps/trap-config.mjs";
import { openTrapEditor } from "./trap-editor.mjs";
import { trapActivity, tellNothingToPlay } from "./trap-ready.mjs";
import { closeLid } from "./trap-lid.mjs";
import { releaseEntries, requestRelease } from "./trap-release.mjs";
import { startRun, trapPlaying, givePass, usePass, holdsClosed } from "./trap-playing.mjs";
import { CONTAINER_TYPE } from "../adapter/container-behavior.mjs";
import { trapTargets } from "../adapter/trap-targets.mjs";
import { combatOn } from "../adapter/trap-rounds.mjs";
import { actsEachRound } from "../core/trap-rounds.mjs";
import { engineUsageConfig, engineGivenTargetsMessage, engineMenuTips, setEngineAvoid,
  DOOR_MENU_HOOK } from "../adapter/engine.mjs";

const DISARM_QUERY = `${MODULE_ID}.disarm`;
const FIRE_QUERY = `${MODULE_ID}.trapFire`;
const TRIGGER_QUERY = `${MODULE_ID}.trapTrigger`;
/** Emitted on the active GM's side when a trap goes off: `{ behavior, region (trigger), effectRegion, source (0.17.0), actor, activity, triggerer, targets, kind, wall }`. */
const TRAP_FIRED_HOOK = `${MODULE_ID}.trapFired`;

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/** A trap handle (adapter/trapped.mjs), from a handle or a document (area, container, wall). */
const asHandle = x => ((x?.kind && x.doc) ? x : trapHandle(x));

/* -------------------------------------------- */
/*  Rearm, height, targets                      */
/* -------------------------------------------- */

/**
 * Is the trap armed now? A rearm by delay is seen here (world time). Out of play, it is not: it goes off for nobody, stops nobody, asks
 * nothing (third review of lot 5d: a zone out of play by its own mark still halted the token that entered).
 */
export function armedNow(h) {
  return !!h && !trapMasked(h) && armedAt(h.trap, game.time.worldTime);
}

/** Is the trap (handle or document) armed now? For mechanisms (runtime/mechanisms.mjs). */
export const trapArmed = target => armedNow(asHandle(target));

/**
 * The effect area (adapter/trapped.mjs): for a « DAS · Piège » area, its region; for a chest or a door, the designated region or none
 * (the trap only affects the one who opens).
 */
const effectRegionOf = h => h.effectRegion ?? null;

/* -------------------------------------------- */
/*  Triggering                                  */
/* -------------------------------------------- */

/**
 * A token stopped mid-animation stays astride two squares (seen on 2026-10-06: x = 3571 instead of 3640): the GM
 * places it on the square where its centre is — the plate, where it set foot — by an instant movement (`displace`).
 */
async function snapToCell(token) {
  await new Promise(resolve => setTimeout(resolve, 400));   // time for the moving client to have stopped
  const grid = token.parent.grid;
  if ( grid.isGridless ) return;
  const size = grid.size;
  const center = { x: token._source.x + (token._source.width * size / 2), y: token._source.y + (token._source.height * size / 2) };
  const cell = grid.getTopLeftPoint(grid.getOffset(center));
  // The corner of the square of its centre, minus its half size beyond one square (a large token stays centred).
  const x = cell.x - (Math.floor((token._source.width - 1) / 2) * size);
  const y = cell.y - (Math.floor((token._source.height - 1) / 2) * size);
  if ( (x === token._source.x) && (y === token._source.y) ) return;
  try { await token.move({ x, y, action: "displace" }); }
  catch(err) { log.warn(`trap: ${token.name} not snapped to its cell`, err.message); }
}

/**
 * On the active GM's side: the trap goes off (area, chest or door). It is spotted, disarmed (time noted for a rearm) — and marked disarmed
 * for good if it never rearms (core/traps.mjs `firedUpdate`) —, everything stops.
 * Then it strikes at once, the same in a combat and out of one, by a creature or by hand: no window, no combat started, no pause, nobody
 * Surprised (TRP-151, TRP-166, TRP-172). True once it has gone off.
 * `gm`: set off by hand by a GM, not by a creature; `choice`: what that GM chose (`{ targets, favour }`, see `resolveTrap`),
 * or whom the trap strikes at its own turn (`{ targets, itsTurn: true }`, runtime/trap-rounds.mjs).
 * `onFired` (TRP-113): called as soon as it is certain the trap goes off, before it is played.
 */
export async function fireTrap(target, triggerer=null, { gm=false, choice=null, onFired=null }={}) {
  const h = asHandle(target);
  if ( !h || (trapMasked(h) && !gm) ) return false;   // Lot 1a: masked, only the GM's own « Fire » sets it off.
  if ( isHazard(h.trap) ) return hazardStrike(h, triggerer, { gm, favour: choice?.favour ?? null });   // Lot 3d: no pause, no combat, only the creature (TRP-55)
  const done = startRun(h.uuid);
  if ( !done ) return false;
  try {
    haltScene(h.scene);
    // An area: whoever set it off stepped into it, they are put back on their square. A chest, a door: they are already stopped in front.
    // TRP-159: at the trap's own turn nobody has just moved.
    if ( triggerer && !choice?.itsTurn && ["zone", "token"].includes(h.kind) ) snapToCell(triggerer);
    // TRP-159: in a running combat, one that acts each round stays armed whatever its rearm.
    const stays = actsEachRound(h) && !!combatOn(h.scene);
    await h.update({ ...(stays ? {} : firedUpdate(h.trap, game.time.worldTime)), "hidden.found": true, "source.hidden.found": true });
    if ( h.kind === "container" ) closeLid(h.uuid);   // TRP-113
    givePass(h, triggerer);
    onFired?.();
    return await resolveTrap(h, triggerer, { ...choice, gm });
  } catch(err) {
    log.warn("trap:", err.message);
    return false;
  } finally {
    done();
  }
}

/**
 * The trap strikes: the trap actor uses its activity on the targets, at the tier of their level.
 * @param {object} h
 * @param {TokenDocument|null} triggerer
 * @param {object} [choice]
 * @param {TokenDocument[]} [choice.targets]   who is struck; absent: whoever the trap says (its zone, its attack's area, the opener…)
 * @param {"advantage"|"disadvantage"|null} [choice.favour]   on the trap's attack roll (TRP-172)
 * @param {boolean} [choice.gm]   set off by hand: with nobody to strike, the chat's line is all there is (TRP-172)
 */
export async function resolveTrap(h, triggerer, { targets: chosen=null, favour=null, gm=false }={}) {
  const scene = h.scene;
  await settled(h, triggerer);   // TRP-157
  const area = layAttackArea(h, triggerer);
  const targets = chosen ?? area?.targets ?? trapTargets(h, triggerer);
  if ( area ) flashAttackArea(area.region);
  const { activity, reason } = await trapActivity(h, targets);
  if ( !activity ) { tellNothingToPlay(h, reason); return false; }   // TRP-111: it went off all the same, the GMs know why nothing rolls
  log.info(`trap ${h.name || h.kind}: ${activity.name || activity.item.name} on ${targets.map(t => t.name).join(", ") || "nobody"}`
    + (triggerer ? ` (triggered by ${triggerer.name})` : "") + (favour ? ` — ${favour} on its attack` : ""));
  // Public hook: an animation module can play the trap (BLFX plays nothing without a source token, and the trap actor has
  // none). Who listens is not known. `behavior`: the behaviour (area or container), null for a door (`wall`).
  Hooks.callAll(TRAP_FIRED_HOOK, { behavior: h.wall ? null : h.doc, region: h.triggerRegion ?? h.region, effectRegion: effectRegionOf(h),
    source: h.source.doc,
    actor: activity.actor, activity, triggerer, targets, kind: h.kind, wall: h.wall, token: h.token ?? null, ...trapFx(h) });
  if ( !targets.length ) await tellNobody(h);   // TRP-172, TRP-197: whatever set it off
  if ( targets.length || playsOnNobody(activity.type, gm) ) await useOnTargets(activity, scene, targets, targetModes(favour, activity.type, targets.map(t => t.uuid)), h);
  return true;
}

/**
 * The activity used by the GM on these targets: dnd5e reads the user's targets at the time of use, so they must
 * be designated, on the scene viewed by the GM. Their previous targets are given back. `given`: each target's mode (core/trap-by-hand.mjs).
 */
async function useOnTargets(activity, scene, targets, given, h) {
  if ( canvas.scene !== scene ) log.warn("trap: the GM is not viewing the trap's scene, the activity goes off without targets");
  const before = [...game.user.targets].map(t => t.id);
  const viewed = canvas.scene === scene;
  if ( viewed ) canvas.tokens.setTargets(targets.map(t => t.id), { mode: "replace" });
  try {
    // Without a template: the effect area is ours. A DMG 2024 trap declares one (the Fire-breathing Statue: a
    // 15 ft cone) that dnd5e would have placed with the mouse (activity/mixin.mjs:449-451, `create.measuredTemplate`).
    await activity.use({ ...engineUsageConfig(), consume: false, create: { measuredTemplate: false } }, { configure: false },
      markTrapCard(withoutAttacker(engineGivenTargetsMessage(given), activity, h.token), activity, publicOwnName(h)));   // TRP-171
  } finally {
    if ( viewed ) canvas.tokens.setTargets(before.filter(id => canvas.tokens.get(id)), { mode: "replace" });
  }
}

/**
 * The core event: a token enters the trigger area. Its client stops it (only the moving client
 * can, documents/token.mjs:762); the active GM judges and triggers.
 */
function onEnter(behavior, event) {
  // 0.17.0: the trap's region is only its trigger if no other is designated (otherwise it is the relay that informs).
  const h = trapHandle(behavior);
  if ( h && (h.triggerRegion === behavior.region) ) entered(h, event);
}

/** The core event on a relay (0.17.0): a token enters the designated trigger of a trap placed elsewhere. */
function onRelayEnter(relay, event) {
  const h = trapHandle(relay);
  if ( h && ["zone", "token"].includes(h.kind) && (h.triggerRegion === relay.region) ) entered(h, event);
}

function entered(h, event) {
  const token = event.data?.token;
  // An object does not set it off; a lever's click-only trap neither (step 13); height and size (adapter/trap-reach.mjs, shared with hazards).
  if ( !setsOff(h, token) || !armedNow(h) ) return;
  if ( event.user?.isSelf && !isHazard(h.trap) ) { try { token.stopMovement(); } catch(err) { /* already stopped */ } }
  if ( isActiveGM() ) fireTrap(h, token);
}

/* -------------------------------------------- */
/*  Chests and doors: opening                   */
/* -------------------------------------------- */

/**
 * On the active GM's side: a trapped chest or door has just been opened (`open`) or its lock has just resisted (`pick`) by this
 * token. The trap goes off if it is armed and set for this moment. Returns true if it went off.
 */
export async function springTrap(target, looter, moment, { onFired=null }={}) {
  const h = asHandle(target);
  if ( !h || (h.kind === "zone") || !armedNow(h) || !triggersOn(h.trap, moment) ) return false;
  // A creature of any size: the smallest size is for what one steps on (owner, 2026-12-22; until then a Tiny familiar opened it freely).
  if ( (moment === "open") && usePass(h, looter) ) return false;   // TRP-113: a delay of 0, already set off by this opener
  return fireTrap(h, looter, { onFired });
}

/** Answered as soon as the trap is sure to go off (or not): the opener does not wait for it to be played (TRP-113). */
const answered = run => new Promise(resolve => {
  run(() => resolve(true)).then(resolve, err => { log.warn("trap:", err.message); resolve(false); });
});
export const springNow = (target, looter, moment) => answered(onFired => springTrap(target, looter, moment, { onFired }));
export const fireNow = (target, triggerer, options) => answered(onFired => fireTrap(target, triggerer, { ...options, onFired }));

/** Did this chest's trap go off already? Whether it is still being played is known at the GM's only (`trapPlaying`). */
export const wentOff = h => (h?.kind === "container") && Number.isFinite(h.trap.triggeredAt);

/**
 * Ask the GM to set off the trap of this chest or door, opened by this token.
 * @returns {Promise<{ fired: boolean, playing?: boolean }|null>}  `playing`: gone off a moment ago, not played to its end (TRP-113); null: asked, no answer
 */
export function requestSpring(target, looter, moment) {
  const h = asHandle(target);
  if ( !h || !looter ) return Promise.resolve({ fired: false });
  const again = (moment === "open") && wentOff(h) && !!game.users.activeGM;
  if ( !again && (!armedNow(h) || !triggersOn(h.trap, moment)) ) return Promise.resolve({ fired: false });
  return askGM(TRIGGER_QUERY, handleTrigger, { target: h.uuid, looter: looter.uuid, moment }).catch(err => {
    log.warn("trap:", err.message);
    return null;
  });
}

async function handleTrigger({ target, looter: looterUuid, moment }, { user }) {
  const h = trapHandle(fromUuidSync(target, { strict: false }));
  const looter = fromUuidSync(looterUuid, { strict: false });
  if ( !h || !looter?.actor ) throw new Error(loc("Refus.Introuvable"));
  if ( !looter.actor.testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
  if ( (moment === "open") && (h.kind === "container") && trapPlaying(h) ) return { fired: false, playing: true };
  const fired = await springNow(h, looter, moment);
  // Two openers at once: the second one's answer is « still being played », not « nothing went off ».
  return { fired, playing: !fired && (moment === "open") && (h.kind === "container") && trapPlaying(h) };
}

/**
 * On the player's side, before opening a chest or a door whose trap is **spotted** and armed for one of these moments: disarm,
 * open anyway, or give up. Returns true if they can open (unknown trap, disarmed just now, or opened anyway).
 */
export async function trapGate(target, looter, moments=["open"], { use=false }={}) {
  const h = asHandle(target);
  if ( !h || !anyKnown(h) || !armedNow(h) || !moments.some(m => triggersOn(h.trap, m)) ) return true;
  // Step 13: in front of a booby-trapped lever, « Actionner quand même » instead of « Ouvrir quand même ».
  const own = (game.user.isGM || (h.kind === "container")) && h.name;   // TRP-119
  const name = foundry.utils.escapeHTML(own || loc(use ? "TrappedTrap.ThisLever" : h.wall ? "TrappedTrap.ThisDoor" : "TrappedTrap.ThisContainer"));
  const choice = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "das-themed"],
    window: { title: loc("TrappedTrap.GateTitle"), icon: "fa-solid fa-burst" },
    content: `<p>${loc(use ? "TrappedTrap.GateTextUse" : "TrappedTrap.GateText", { name })}</p>`,
    buttons: [
      { action: "disarm", label: loc("TrappedTrap.GateDisarm"), icon: "fa-solid fa-screwdriver-wrench", default: true },
      { action: "open", label: loc(use ? "TrappedTrap.GateUse" : "TrappedTrap.GateOpen"), icon: "fa-solid fa-triangle-exclamation" },
      { action: "cancel", label: loc("TrapZone.ConfirmNo") }
    ],
    rejectClose: false
  }).catch(() => null);
  if ( choice === "open" ) return true;
  if ( choice !== "disarm" ) return false;
  const result = await requestDisarm(h, looter, { confirm: false });
  return result?.ok === true;
}

/* -------------------------------------------- */
/*  Spotted: avoid, disarm                      */
/* -------------------------------------------- */

/**
 * On the GM side: the trigger of a spotted (and not disarmed) trap is to be avoided by the engine's path; otherwise, no longer. Only the
 * « DAS · Piège » areas: a trapped chest or door does not go off when one passes by. 0.17.0: the trigger can be another
 * region than the trap's; it is noted on the region that it was we who marked it (`avoidByTrap`), so as to remove only our marks
 * (darsh-npc and others also set regions to avoid).
 */
async function syncAvoid(scene) {
  if ( !scene ) return;
  const wanted = new Set([...sceneTraps(scene), ...sceneTrapTokens(scene)].map(trapHandle).filter(h => h?.triggerRegion && handleKnown(h) && enterActivated(h) && !trapMasked(h))
    .map(h => h.triggerRegion));
  for ( const region of scene.regions ) {
    const ours = region.getFlag(MODULE_ID, "avoidByTrap") === true;
    if ( wanted.has(region) && !ours ) {
      await setEngineAvoid(region, true);
      await region.setFlag(MODULE_ID, "avoidByTrap", true);
    } else if ( !wanted.has(region) && ours ) {
      await setEngineAvoid(region, false);
      await region.unsetFlag(MODULE_ID, "avoidByTrap");
    }
  }
}

/* -------------------------------------------- */
/*  Relays and migration from 0.16.0            */
/* -------------------------------------------- */

/**
 * On the GM side: each trap whose trigger is another region has a relay there, and only one; a relay whose trap no longer
 * exists, or designates another region, is removed.
 */
async function syncRelays(scene) {
  if ( !scene ) return;
  const wanted = new Map();   // trigger region → UUIDs of the traps
  // 0.17.0 (step 11 bis): a trap token always has its relay, on its trigger or on the region placed under it.
  for ( const h of [...sceneTraps(scene).map(trapHandle).filter(Boolean), ...sceneTrapTokens(scene).map(trapHandle)] ) {
    if ( !h.triggerRegion || ((h.kind === "zone") && (h.triggerRegion === h.region)) ) continue;
    if ( !wanted.has(h.triggerRegion) ) wanted.set(h.triggerRegion, new Set());
    wanted.get(h.triggerRegion).add(h.uuid);
  }
  for ( const region of scene.regions ) {
    const want = wanted.get(region) ?? new Set();
    const have = relaysOf(region);
    const stale = have.filter(r => !want.has(r.system.trap)).map(r => r.id);
    const missing = [...want].filter(uuid => !have.some(r => r.system.trap === uuid));
    try {
      if ( stale.length ) await region.deleteEmbeddedDocuments("RegionBehavior", stale);
      if ( missing.length ) await region.createEmbeddedDocuments("RegionBehavior", missing.map(uuid => ({
        type: TRAP_RELAY, name: loc("TrapRelay.Name"), system: { trap: uuid }
      })));
    } catch(err) {
      log.warn(`trap relays of ${region.name}:`, err.message);
    }
  }
}

/**
 * On the active GM's side, once per world: the 0.16.0 area traps placed on their plate with a separate effect area are re-placed
 * on their effect area, the plate designated as trigger (core/traps.mjs `migrateZoneTrap`). The new behaviour is created
 * before the old one is removed, so that the plate stays hidden all along. Returns the number of traps migrated.
 */
export async function migrateTraps() {
  let moved = 0;
  for ( const scene of game.scenes ) {
    for ( const behavior of sceneTraps(scene) ) {
      const region = behavior.region;
      const m = migrateZoneTrap(behavior.system.toObject(), region.uuid);
      if ( !m ) continue;
      const effect = fromUuidSync(m.effectRegion, { strict: false });
      if ( (effect?.documentName !== "Region") || (effect.parent !== scene) ) {
        log.warn(`trap ${behavior.uuid}: effect area ${m.effectRegion} not found, left as it is`);
        continue;
      }
      try {
        await effect.createEmbeddedDocuments("RegionBehavior", [{ type: TRAP_ZONE, name: behavior.name, disabled: behavior.disabled,
          system: m.system, flags: foundry.utils.deepClone(behavior.flags ?? {}) }]);
        await behavior.delete({ dloTrapDelete: true });
        moved++;
        log.info(`trap ${behavior.system.displayName || region.name}: moved onto its effect area ${effect.name}, triggered by ${region.name}`);
      } catch(err) {
        log.warn(`trap ${behavior.uuid} not migrated:`, err.message);
      }
    }
  }
  return moved;
}

/** On startup, on the active GM's side: the trap migration, once per world (hidden setting `trapsVersion`). */
async function migrateOnce() {
  if ( !isActiveGM() || (setting("trapsVersion") >= 2) ) return;
  const moved = await migrateTraps();
  for ( const scene of game.scenes ) { await syncRelays(scene); await syncAvoid(scene); }
  await game.settings.set(MODULE_ID, "trapsVersion", 2);
  if ( moved ) log.info(`traps: ${moved} trap(s) moved onto their effect area (0.17.0)`);
}

/**
 * Disarm: the player rolls their thieves' tools check (visible dice, without dialog, like lockpicking), the GM compares
 * with the trap's DC. Failure: nothing, or the trap goes off, according to its setting.
 */
export async function requestDisarm(target, looter, { confirm=true }={}) {
  const h = asHandle(target);
  if ( !h || refuseHazardDisarm(h) ) return null;
  if ( !looter ) { ui.notifications.warn(loc("Window.NoLooter")); return null; }
  // 0.14.3 (session feedback): confirm before the roll — a click on the trap must not roll the dice by mistake. Neither the DC nor
  // the outcome of a failure is told. (Already asked by `trapGate` in front of a chest or a door.)
  if ( confirm ) {
    const ok = await foundry.applications.api.DialogV2.confirm({
      classes: ["dlo-loot", "das-themed"],
      window: { title: loc("TrapZone.ConfirmTitle"), icon: "fa-solid fa-screwdriver-wrench" },
      content: `<p>${loc(disarmConfirmKey(h.trap), { name: foundry.utils.escapeHTML(looter.name ?? ""), trap: foundry.utils.escapeHTML((game.user.isGM && h.name) || publicTrapName(h)) })}</p>`,
      yes: { label: loc("TrapZone.ConfirmYes"), icon: "fa-solid fa-dice-d20" },
      no: { label: loc("TrapZone.ConfirmNo") },
      rejectClose: false
    }).catch(() => false);
    if ( !ok ) return null;
  }
  // 0.17.1 (DAS rules of 2026-10-27): disarming takes time — public announcement, progress bar, ping and tool
  // noise for `disarmDuration` seconds; moving interrupts it. Then the roll, and nothing is judged before the 3D dice have ended.
  const names = { name: looter.name ?? "", trap: publicTrapName(h) };
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ token: looter, actor: looter.actor }),
    content: `<p><i class="fa-solid fa-screwdriver-wrench"></i> ${foundry.utils.escapeHTML(loc("TrapZone.DisarmStart", names))}</p>`
  });
  if ( !(await channel(looter, { seconds: Number(setting("disarmDuration")) || 0, label: loc("TrapZone.Disarming", names), timerLabel: loc("Timer.Disarm") })) ) {
    ui.notifications.info(loc("TrapZone.DisarmInterrupted", names));
    return null;
  }
  const known = new Set(game.messages.keys());
  const total = (await rollDisarm(looter.actor, h.trap))?.[0]?.total;   // lot 3e: thieves' tools or Arcana
  if ( total === undefined ) return null;
  await waitForDice(newRollMessage(known));
  const result = await askGM(DISARM_QUERY, handleDisarm, { behavior: h.uuid, looter: looter.uuid, total });
  if ( result?.ok === true ) ui.notifications.info(loc("TrapZone.Disarmed"));
  else if ( result?.ok === false ) ui.notifications.warn(loc(result.fired ? "TrapZone.DisarmFired" : "TrapZone.DisarmFailed"));
  return result;
}

async function handleDisarm({ behavior: uuid, looter: looterUuid, total }, { user }) {
  const h = disarmableHandle(trapHandle(fromUuidSync(uuid, { strict: false })));
  const looter = fromUuidSync(looterUuid, { strict: false });
  if ( !h || !looter?.actor ) throw new Error(loc("Refus.Introuvable"));
  if ( !looter.actor.testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
  // 0.17.0: it is disarmed from what is spotted of it, its trigger or its source.
  if ( !user.isGM && (!anyKnown(h) || trapMasked(h)) ) throw new Error(loc("Refus.Introuvable"));
  if ( !user.isGM && (trapDistance(looter, h) > sceneSetting("reach", looter.parent)) ) throw new Error(loc("Refus.Loin"));
  if ( h.trap.disarmed ) return { ok: true };
  // 0.17.1: the outcome is seen and heard by everyone — public card, floating text above the token, sound (runtime/feedback.mjs).
  const names = { name: looter.name ?? "", trap: publicTrapName(h) };
  if ( disarmSucceeds(h.trap, total) ) {
    await h.update({ disarmed: true, armed: false });
    log.info(`trap ${h.name || h.kind}: disarmed by ${looter.name} (${total})`);
    await feedbackCard(looter, loc("TrapZone.DisarmCard", names), { kind: "gain", sound: SOUNDS.success, float: loc("TrapZone.FloatDisarmed") });
    return { ok: true };
  }
  if ( (h.trap.failure === "trigger") && armedNow(h) ) {
    await feedbackCard(looter, loc("TrapZone.DisarmFireCard", names), { kind: "refused", sound: SOUNDS.failure, float: loc("TrapZone.FloatFired") });
    await fireTrap(h, looter);
    return { ok: false, fired: true };
  }
  await feedbackCard(looter, loc("TrapZone.DisarmFailCard", names), { kind: "refused", sound: SOUNDS.failure, float: loc("TrapZone.FloatFailed") });
  return { ok: false, fired: false };
}

/* -------------------------------------------- */
/*  DCs read from a DMG trap                    */
/* -------------------------------------------- */

/**
 * On the GM side: when a trap receives its actor (creation, or changed actor), its detection and disarming DCs are read
 * from the text of its features (core/traps.mjs: the DMG 2024 roll links). Only once per actor (mark
 * `checksFrom` on an area, `trapChecksFrom` on a chest or door): a hand edit is not overwritten. An actor
 * without a check (homemade): nothing.
 */
export async function applyTrapChecks(target) {
  const h = asHandle(target);
  const uuid = h?.trap.actor;
  const flag = (h?.kind === "zone") ? "checksFrom" : "trapChecksFrom";
  // TRP-174: a trap token whose kind already has its DCs (« Every trap of this kind ») is born with the kind's mark.
  if ( !uuid || [uuid, h.token?.baseActor?.uuid].includes(h.doc.getFlag(MODULE_ID, flag) ?? null) ) return;
  const actor = await fromUuid(uuid);
  if ( !actor ) return;
  const texts = actor.items.contents.flatMap(i => [i.system.description?.value ?? "",
    ...(i.system.activities?.contents ?? []).map(a => a.description?.chatFlavor ?? "")]);
  const found = trapChecks(texts);
  if ( found ) {
    await h.update({ "hidden.skill": found.hidden.skill, "hidden.dc": found.hidden.dc, disarmDc: found.disarmDc, failure: found.failure });
    log.info(`trap ${h.name || h.kind}: DCs read from ${actor.name} — detection ${found.hidden.skill} ${found.hidden.dc}, `
      + `disarm ${found.disarmDc} (${found.failure})`);
  }
  // A token's own actor changes id with each paste: its kind is noted, or the DCs would be read again over the GM's own.
  await h.doc.setFlag(MODULE_ID, flag, h.token?.baseActor?.uuid ?? uuid);
}

/**
 * The spotted places of a scene's traps, to disarm with a click (for the mouse): `{ h, place }`, where `place` is the trigger
 * of a « DAS · Piège » area (a region) or a trap's source (a region or a tile). A chest and a door are also disarmed
 * through their menu.
 */
export function knownTrapPlaces(scene) {
  const out = [];
  for ( const h of allTraps(scene) ) {
    if ( h.trap.disarmed || disarmRefused(h.trap) || (trapMasked(h) && !game.user.isGM) ) continue;
    if ( (h.kind === "zone") && h.triggerRegion && handleKnown(h) ) out.push({ h, place: h.triggerRegion });
    // TRP-148, TRP-149: a trap token is pointed at by its squares — the token itself is secret, or not shown to the players at all.
    if ( isTokenTrap(h) ) {
      if ( handleKnown(h) ) for ( const place of disarmPlaces(h) ) out.push({ h, place });
      continue;
    }
    // 0.17.0: a spotted trap token is also disarmed with a click on it (or on its trigger designated elsewhere).
    if ( (h.kind === "token") && handleKnown(h) ) out.push({ h, place: (h.triggerRegion === h.region) ? h.token : h.triggerRegion });
    if ( h.source.doc && sourceKnown(h) ) out.push({ h, place: h.source.doc });
  }
  return out;
}

/* -------------------------------------------- */
/*  GM gestures (context menu, 0.17.0)          */
/* -------------------------------------------- */

/**
 * The GM's entries on a trap, in the engine's context menu (token, square, door, chest): set it off, restore it (armed,
 * not disarmed, trigger and source hidden again), disarm it without a roll, show it to players or hide it from them, open its
 * settings. Nothing for a player.
 */
export function gmTrapEntries(target) {
  const h = asHandle(target);
  if ( !h || !game.user.isGM ) return [];
  const inMenu = list => engineMenuTips(list.map(entry => ({ ...entry, group: "trap" })));   // TRP-115: the menu's categories
  if ( isTokenTrap(h) ) {   // TRP-146
    return inMenu(trapTokenEntries(h, { fire: gmFire, reset: resetTrap, settings: t => openTrapEditor(t.doc) }));
  }
  const entries = [
    ...releaseEntries(h),   // TRP-113: its chest is held closed
    { icon: "fa-solid fa-burst", label: loc("TrapMenu.Fire"), title: loc("TrapMenu.FireTip"), run: event => gmFire(h, event) },
    { icon: "fa-solid fa-rotate-left", label: loc("TrapMenu.Reset"), run: () => resetTrap(h) }
  ];
  if ( !h.trap.disarmed ) entries.push({ icon: "fa-solid fa-screwdriver-wrench", label: loc("TrapMenu.GmDisarm"),
    run: () => gmDisarm(h) });
  entries.push(anyKnown(h)
    ? { icon: "fa-solid fa-eye-slash", label: loc("TrapMenu.Conceal"), run: () => h.update({ "hidden.found": false, "source.hidden.found": false }) }
    : { icon: "fa-solid fa-eye", label: loc("TrapMenu.Reveal"), run: () => h.update({ "hidden.found": true, "source.hidden.found": true }) });
  // TRP-111: out of play because no trap is chosen — the entry says so.
  const idle = trapMasked(h) && !h.trap.actor;
  entries.push({ icon: "fa-solid fa-gear", label: loc(idle ? "TrapMenu.ConfigureNoTrap" : "TrapMenu.Configure"), run: () => openTrapEditor(h.doc) });   // lot 4: the single trap window
  entries.push(...trapGroupEntries(h));   // lot 3a: mask the group, delete the whole trap (runtime/trap-mask.mjs)
  return inMenu(entries);
}

/** The GM disarms it, without a roll. */
async function gmDisarm(h) {
  await h.update({ disarmed: true, armed: false });
  ui.notifications.info(loc("TrapZone.Disarmed"));
}

/**
 * A GM's own « Set off », in a combat or not (TRP-172): no window. An attack's own area is aimed (TRP-163); a trap that hits « whoever sets
 * it off » strikes the GM's targets or the creature clicked; given up, the trap stays as it was. A chest's or a door's is played by the
 * active GM, who answers for it being held closed (TRP-113); any other trap here, on the scene this GM is looking at.
 * @param {object} target
 * @param {Event|null} [event]   the click on « Set off »: Alt, Advantage on the trap's attack; Ctrl, Disadvantage
 */
export async function gmFire(target, event=null) {
  const h = asHandle(target);
  if ( !h || !game.user.isGM ) return false;
  const favour = favourOf(event);
  const aimed = await aimTrap(h);
  if ( aimed === null ) return false;
  const targets = aimed ? undefined : await victimsByHand(h);
  if ( targets === null ) return false;
  const now = trapHandle(h.doc);
  if ( !now ) return false;   // taken away while the GM was choosing
  if ( !holdsClosed(now) || isActiveGM() ) return fireTrap(aimed ? { ...now, aimed } : now, null, { gm: true, choice: { targets, favour } });
  return (await askGM(FIRE_QUERY, handleFire, { target: now.uuid, targets: targets?.map(t => t.uuid) ?? null, favour }))?.fired === true;
}

/** At the active GM. Answered as soon as the trap goes off: the other GM does not wait for it to be played. */
async function handleFire({ target, targets=null, favour=null }, { user }) {
  if ( !user.isGM ) throw new Error(loc("TrapCreate.GmOnly"));
  const h = trapHandle(fromUuidSync(target, { strict: false }));
  if ( !holdsClosed(h) ) throw new Error(loc("Refus.Introuvable"));
  const struck = targets?.map(uuid => fromUuidSync(uuid, { strict: false })).filter(Boolean);
  return { fired: await fireNow(h, null, { gm: true, choice: { targets: struck, favour } }) };
}

/** Restore a trap: armed, not disarmed, trigger and source hidden again. */
export async function resetTrap(target) {
  const h = asHandle(target);
  if ( !h ) return;
  await h.update({ armed: true, disarmed: false, ...(h.trap.destroyed ? { destroyed: false } : {}), triggeredAt: null, "hidden.found": false, "source.hidden.found": false });
  if ( h.token ) await mendTrap(h);   // TRP-153
  if ( holdsClosed(h) ) await requestRelease(h.uuid, { reset: true });   // TRP-113: nothing holds it closed any more
  log.info(`trap ${h.name || h.kind}: reset by the GM`);
  ui.notifications.info(sentence(loc("TrapMenu.ResetDone", { name: h.name || loc("TrapZone.ThisTrap") })));
}

/** The engine's door menu (public hook `doorMenu`): « Désamorcer le piège » on a door with a spotted trap, and in play. */
function onDoorMenu(entries, { token, wall }={}) {
  const h = trapHandle(wall?.document ?? wall);
  const looter = token?.document ?? token;
  if ( !h ) return;
  if ( disarmOffered(h) && looter?.actor ) entries.push({ group: "trap", icon: "fa-solid fa-screwdriver-wrench", label: loc("TrappedTrap.Disarm"), run: () => requestDisarm(h, looter) });
  entries.push(...gmTrapEntries(h));   // 0.17.0
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

export function registerTrapsInit() {
  registerTrapBehavior();
  // 0.17.2: a container's window, in sections (apps/trap-config.mjs); lot 4: a trap zone's is the trap window (runtime/trap-entry.mjs).
  const sheets = foundry.applications.apps.DocumentSheetConfig;
  sheets.registerSheet(foundry.documents.RegionBehavior, MODULE_ID, trapConfigClass("container"), { types: [CONTAINER_TYPE], makeDefault: true,
    label: "DLO.TrapSections.SheetContainer" });
  TrapZoneType.onEnter = onEnter;
  TrapRelayType.onEnter = onRelayEnter;
  game.settings.register(MODULE_ID, "trapsVersion", { scope: "world", config: false, type: Number, default: 1 });
  CONFIG.queries[DISARM_QUERY] = handleDisarm;
  CONFIG.queries[TRIGGER_QUERY] = handleTrigger;
  CONFIG.queries[FIRE_QUERY] = handleFire;
}

export function registerTraps() {
  // 0.17.0: relays of triggers placed elsewhere, regions to avoid. Once at a time per scene: the writes of one pass
  // (created relays) fire the same hooks.
  const syncNow = perScene(async scene => {
    try { await syncRelays(scene); await syncAvoid(scene); }
    catch(err) { log.warn("trap sync:", err.message); }
  });
  const syncScene = scene => { if ( isActiveGM() && scene ) syncNow(scene); };
  const sync = behavior => {
    if ( !isActiveGM() || (behavior.type !== TRAP_ZONE) ) return;
    syncScene(behavior.parent?.parent);
    applyTrapChecks(behavior).catch(err => log.warn("trap DCs:", err.message));
  };
  route("updateRegionBehavior", "spotted trap", sync);
  route("createRegionBehavior", "spotted trap", sync);
  route("deleteRegionBehavior", "spotted trap", behavior => { if ( behavior.type === TRAP_ZONE ) syncScene(behavior.parent?.parent); });
  route("createRegion", "spotted trap", region => { for ( const b of region.behaviors ) sync(b); });
  route("deleteRegion", "spotted trap", region => syncScene(region.parent));
  route("updateRegion", "spotted trap", (region, changes) => { if ( "hidden" in changes ) syncScene(region.parent); });   // out of play: no longer avoided
  migrateOnce().catch(err => log.warn("trap migration:", err.message));
  // 0.16.0: trapped chests and doors — DCs read from the trap actor, opening, failed lockpick, door menu.
  const syncTrapped = doc => {
    if ( !isActiveGM() || [TRAP_ZONE, TRAP_RELAY].includes(doc.type) || !trapHandle(doc) ) return;
    applyTrapChecks(doc).catch(err => log.warn("trap DCs:", err.message));
  };
  route("updateRegionBehavior", "trapped container", syncTrapped);
  route("createRegionBehavior", "trapped container", syncTrapped);
  route("updateWall", "trapped door", syncTrapped);
  route("createWall", "trapped door", syncTrapped);
  route(DOOR_MENU_HOOK, "menu: disarm a trapped door", onDoorMenu);
  registerTrapTokens({ syncScene, applyTrapChecks });   // runtime/trap-tokens.mjs
}
