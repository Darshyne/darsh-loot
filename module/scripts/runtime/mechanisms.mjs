/**
 * Mechanisms (step 13, SPEC §3.13; issue darsh-loot#4): levers, buttons, plates.
 *
 * - **Operating** a region is setting off with a single gesture what it carries: its « DAS · Mécanisme » set for the click, and the
 *   « DAS · Piège » it is the click trigger of (a booby-trapped lever). On the player's side first: a **spotted** trap asks
 *   « Désamorcer / Actionner quand même / Renoncer » (`trapGate`); then the query to the active GM, who redoes the checks (their own
 *   character, within reach, area not hidden; in combat, the Use action counted by the engine), gives feedback to the whole table (sound, floating
 *   text, card) and performs the actions.
 * - A **plate** (mechanism set for entry) goes off when a token enters it, like a trap: big enough, not flying above.
 * - The **actions** are done by the active GM, the player gets no extra rights: door (open, close, toggle, lock,
 *   unlock), light (light up, put out, toggle), tile (show, hide, toggle), sound (played for all), trap (set it
 *   off), macro (on the GM side, or on the side of whoever operates). When toggling, the return reverses each action; a trap does not go off again.
 */
import { MODULE_ID, loc, log, sceneSetting, sentence } from "../shared.mjs";
import { askGM } from "./take.mjs";
import { feedbackCard, playForAll, SOUNDS } from "./feedback.mjs";
import { fireTrap, trapGate, trapArmed } from "./traps.mjs";
import { onArrival } from "./arrival.mjs";
import { isHazard } from "./hazards.mjs";
import { DOOR_FOR, heldClosed, doorHolds } from "./trap-door.mjs";
import { executeMacro } from "./zones.mjs";
import { pickOnMap } from "./pick.mjs";
import { MechanismConfig } from "../apps/mechanism-config.mjs";
import { MECHANISM_ZONE, MechanismZoneType } from "../adapter/zone-behaviors.mjs";
import { behaviorConcealed, tilesIn } from "../adapter/hidden.mjs";
import { clickTrapsOn, trapHandle, isTrapToken, anyKnown, allTraps } from "../adapter/trapped.mjs";
import { regionDistance, creatureSize } from "../adapter/dnd5e.mjs";
import { engineBudgetIssues, engineSpend, engineObjectToken } from "../adapter/engine.mjs";
import { activatesOn, actuation, actionMode, runsOnReverse, normalizeAction, actionReady, doorChange, visibilityChange, imageFor }
  from "../core/mechanisms.mjs";
import { bigEnough } from "../core/traps.mjs";

const ACTUATE_QUERY = `${MODULE_ID}.actuate`;
const MACRO_QUERY = `${MODULE_ID}.mechanismMacros`;
/** Emitted on the active GM's side after an operation: `{ region, mechanisms, traps, looter, via }`, for an animation module. */
const ACTUATED_HOOK = `${MODULE_ID}.mechanismActuated`;

/** The active mechanisms of this region that go off this way ("click" or "enter"). */
export function mechanismsOn(region, how="click") {
  return (region?.behaviors ?? []).filter(b => (b.type === MECHANISM_ZONE) && !b.disabled && activatesOn(b.system.activation, how));
}

/** Is the region operated by a click (a mechanism set for the click, or a booby-trapped lever)? */
export function clickable(region) {
  return !!region && (mechanismsOn(region, "click").length > 0 || clickTrapsOn(region).length > 0);
}

/** Is this region a part of any trap — a zone's, a chest's, a door's, a token's? The module names the regions it makes after their trap. */
const holdsTrap = region => allTraps(region.parent).some(h => [h.region, h.triggerRegion, h.effectRegion, h.source.doc].includes(region));

/**
 * The name shown for a region one uses. For the GM: its mechanism's, its trap's, otherwise the region's. For a player, and in the chat
 * (`gm` false): the name of a mechanism they may know, or « this mechanism » — never a trap's, spotted or not (TRP-119).
 */
export function actuatedName(region, { gm=game.user.isGM }={}) {
  const m = [...mechanismsOn(region, "click"), ...mechanismsOn(region, "enter")].find(b => gm || !behaviorConcealed(b));
  if ( gm ) return m?.system.displayName || clickTrapsOn(region, false)[0]?.name || region?.name || loc("Mechanism.ThisLever");
  return m?.system.label || (m && !holdsTrap(region) && m.system.displayName) || loc("Mechanism.ThisLever");
}

/** The traps that this region's mechanisms will set off on the way out (« piège » action). */
function targetedTraps(mechanisms) {
  const out = [];
  for ( const b of mechanisms ) {
    const plan = actuation(b.system);
    if ( !plan.run || plan.reverse ) continue;
    for ( const action of (b.system.actions ?? []).map(normalizeAction) ) {
      if ( (action.type !== "trap") || !action.target ) continue;
      const h = trapHandle(fromUuidSync(action.target, { strict: false }));
      if ( h ) out.push(h);
    }
  }
  return out;
}

/* -------------------------------------------- */
/*  Operate (on the player's side)              */
/* -------------------------------------------- */

/**
 * Operate this region for this character (null: the GM without a token). A spotted trap asks first; returns the GM's result, or
 * null (given up, refused).
 * @param {RegionDocument} region
 * @param {TokenDocument|null} looter
 */
export async function actuate(region, looter=null) {
  if ( !region ) return null;
  const mechanisms = mechanismsOn(region, "click").filter(b => game.user.isGM || !behaviorConcealed(b));
  const traps = clickTrapsOn(region);
  if ( !mechanisms.length && !traps.length ) return null;
  if ( !looter && !game.user.isGM ) { ui.notifications.warn(loc("Window.NoLooter")); return null; }
  // A spotted and armed trap: disarm, operate anyway, or give up. Disarmed just now, it no longer goes off.
  if ( looter ) {
    for ( const h of [...traps, ...targetedTraps(mechanisms)] ) {
      if ( !anyKnown(h) || !trapArmed(h) ) continue;
      if ( !(await trapGate(h, looter, [h.trap.trigger ?? "open"], { use: true })) ) return null;
    }
  }
  const result = await askGM(ACTUATE_QUERY, handleActuate, { region: region.uuid, looter: looter?.uuid ?? null, via: "click" });
  if ( result?.macros?.length ) await runUserMacros(result.macros, looter);
  return result;
}

/* -------------------------------------------- */
/*  On the GM side                              */
/* -------------------------------------------- */

/** Is the token in the current combat? */
const fighting = token => (game.combat?.started === true) && game.combat.combatants.some(c => c.tokenId === token?.id);

async function handleActuate({ region: regionUuid, looter: looterUuid }, { user }) {
  // A query only comes from a click (or from the menu): a token's entry is judged by the GM themselves (`onEnter`).
  const via = "click";
  const region = fromUuidSync(regionUuid ?? "", { strict: false });
  if ( region?.documentName !== "Region" ) throw new Error(loc("Refus.Introuvable"));
  const looter = looterUuid ? fromUuidSync(looterUuid, { strict: false }) : null;
  if ( looter && !looter.actor?.testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
  if ( !looter && !user.isGM ) throw new Error(loc("Refus.PasAToi"));
  const mechanisms = mechanismsOn(region, via).filter(b => user.isGM || !behaviorConcealed(b));
  const traps = (via === "click") ? clickTrapsOn(region, user.isGM) : [];
  if ( !mechanisms.length && !traps.length ) throw new Error(loc("Refus.Introuvable"));
  if ( !user.isGM ) {
    if ( region.hidden ) throw new Error(loc("Refus.Introuvable"));
    const needsReach = traps.length || mechanisms.some(b => b.system.reach);
    if ( needsReach && (regionDistance(looter, region) > sceneSetting("reach", looter.parent)) ) throw new Error(loc("Refus.Loin"));
  }
  // In combat, operating a lever is the Use action (PHB 2024): the engine says whether it is possible and counts it.
  const combat = looter && fighting(looter);
  if ( combat ) {
    const issues = engineBudgetIssues(looter.actor, "action");
    if ( issues.length ) throw new Error(loc(`Hidden.Budget.${issues[0]}`, { name: looter.actor.name }));
  }
  const outcome = await actuateHere(region, looter, { mechanisms, traps, via });
  if ( combat && outcome.did ) await engineSpend(looter.actor, "action");
  return outcome;
}

/**
 * On the active GM's side: the feedback (sound, floating text, card) then the mechanisms and the traps. Returns `{ did, fired, macros }` — `macros`:
 * those to run on the side of whoever operates.
 */
async function actuateHere(region, looter, { mechanisms, traps, via }) {
  const plans = mechanisms.map(b => ({ b, plan: actuation(b.system) }));
  const armed = traps.filter(h => trapArmed(h));
  const did = plans.some(p => p.plan.run) || (armed.length > 0);
  // DAS rule: feedback visible and audible to everyone, before what follows.
  const sound = plans.find(p => p.b.system.sound)?.b.system.sound || (did ? SOUNDS.lever : SOUNDS.nothing);
  const names = { name: looter?.name ?? "", thing: actuatedName(region, { gm: false }) };
  if ( looter ) {
    const enter = via === "enter";
    const card = !did ? "Mechanism.NothingCard" : enter ? "Mechanism.EnterCard" : "Mechanism.UseCard";
    const float = !did ? "Mechanism.FloatNothing" : enter ? "Mechanism.FloatEnter" : "Mechanism.FloatUse";
    await feedbackCard(looter, loc(card, names), {
      kind: did ? "gain" : "ended", icon: enter ? "fa-solid fa-shoe-prints" : "fa-solid fa-hand", sound, float: loc(float) });
  } else playForAll(sound);
  const macros = [];
  const { held, opened } = await tryHeldDoors(plans, looter);
  for ( const { b, plan } of plans ) {
    if ( !plan.run || held ) continue;
    const ran = await runMechanism(b, plan, looter, opened);
    macros.push(...ran.macros);
  }
  let fired = 0;
  for ( const h of armed ) if ( await fireTrap(h, looter) ) fired++;
  log.info(`mechanism ${actuatedName(region, { gm: true })}: ${did ? "actuated" : "nothing happens"}${looter ? ` by ${looter.name}` : ""}`
    + (fired ? `, ${fired} trap(s) fired` : ""));
  Hooks.callAll(ACTUATED_HOOK, { region, mechanisms, traps: armed, looter, via });
  return { did, fired, macros };
}

/**
 * 2026-11-06 (user request: two visuals for a lever): the mechanism's tile — the one chosen, otherwise the one of
 * the « tuile → zone » tool (the region's `flags.darsh-loot.tile`), otherwise the first tile placed in the region.
 */
export function mechanismTile(behavior) {
  const chosen = behavior.system.tile ? fromUuidSync(behavior.system.tile, { strict: false }) : null;
  if ( chosen?.documentName === "Tile" ) return chosen;
  const region = behavior.region;
  const linked = region?.parent?.tiles.get(region.getFlag(MODULE_ID, "tile") ?? "");
  return linked ?? (region ? tilesIn(region)[0] : null) ?? null;
}

/** The lever's two images: those set; without a rest image, the one the tile had before the first operation. */
function leverImages(behavior) {
  return { imageOn: behavior.system.imageOn || "", imageOff: behavior.system.imageOff || behavior.getFlag(MODULE_ID, "imageOff") || "" };
}

/** Set the lever's tile to the image of this position (nothing without an image for it). */
async function showLever(behavior, active) {
  const tile = mechanismTile(behavior);
  if ( !tile ) return;
  // No rest image set: the tile's starting image is kept, to come back to it.
  if ( !behavior.system.imageOff && behavior.system.imageOn && !behavior.getFlag(MODULE_ID, "imageOff") && tile.texture?.src ) {
    await behavior.setFlag(MODULE_ID, "imageOff", tile.texture.src);
  }
  const src = imageFor(active, leverImages(behavior));
  if ( src && (tile.texture?.src !== src) ) await tile.update({ "texture.src": src });
}

/** What this mechanism does on this pull. */
const actionsOf = (behavior, plan) => (behavior.system.actions ?? []).map(normalizeAction).filter(actionReady).filter(a => !plan.reverse || runsOnReverse(a));

/**
 * TRP-22: the doors these mechanisms open and whose trap keeps them closed are tried first. `held` when one stayed closed: the lever stays
 * as it was, even a single-use one, and does nothing else — the next pull does it all, once. `opened`: those that opened after all.
 */
async function tryHeldDoors(plans, looter) {
  let held = false;
  const opened = new Set();
  for ( const { b, plan } of plans ) {
    if ( !plan.run ) continue;
    for ( const action of actionsOf(b, plan) ) {
      if ( action.type !== "door" ) continue;
      const wall = fromUuidSync(action.target, { strict: false });
      const mode = actionMode(action, plan.reverse);
      if ( (wall?.documentName !== "Wall") || (doorChange(mode, wall.ds, CONST.WALL_DOOR_STATES)?.ds !== CONST.WALL_DOOR_STATES.OPEN) || !doorHolds(wall, looter) ) continue;
      if ( (await runAction(action, mode, looter, {}))?.held ) held = true;
      else opened.add(action.target);
    }
  }
  if ( held ) log.info("mechanism: a trapped door stays closed, the lever springs back");
  return { held, opened };
}

/**
 * A mechanism: its new state, its tile's image, then its actions (in reverse on a toggle coming back). Returns the macros to run
 * on the side of whoever operates. A failing action (deleted target) does not stop the others.
 */
async function runMechanism(behavior, plan, looter, opened) {
  const system = behavior.system;
  await behavior.update(Object.fromEntries(Object.entries(plan.next).map(([k, v]) => [`system.${k}`, v])));
  const active = plan.next.active ?? system.active;
  await showLever(behavior, active);
  const macros = [];
  const scope = { behavior, region: behavior.region, looter, reverse: plan.reverse, active };
  for ( const action of actionsOf(behavior, plan) ) {
    if ( (action.type === "door") && opened.has(action.target) ) continue;
    const mode = actionMode(action, plan.reverse);
    try {
      const done = await runAction(action, mode, looter, scope);
      if ( done?.macro ) macros.push(done.macro);
    } catch(err) {
      log.warn(`mechanism ${system.displayName || behavior.id}: ${action.type} action failed —`, err.message);
    }
  }
  return { macros };
}

/** An action, on the active GM's side. Returns `{ macro }` for a macro to run on the side of whoever operates. */
async function runAction(action, mode, looter, scope) {
  const target = action.target ? await fromUuid(action.target) : null;
  switch ( action.type ) {
    case "door": {
      if ( (target?.documentName !== "Wall") || !(Number(target.door) > 0) ) throw new Error(`no door ${action.target}`);
      const change = doorChange(mode, target.ds, CONST.WALL_DOOR_STATES);
      // A door without a core sound: the click of the lock (DAS rule: every action is heard).
      if ( change && !target.doorSound ) playForAll(SOUNDS.use, 0.6);
      if ( change ) await target.update(change, looter ? { [DOOR_FOR]: looter.uuid } : {});
      return (change?.ds === CONST.WALL_DOOR_STATES.OPEN) && (await heldClosed(target)) ? { held: true } : null;
    }
    case "light":
    case "tile": {
      const type = (action.type === "light") ? "AmbientLight" : "Tile";
      if ( target?.documentName !== type ) throw new Error(`no ${type} ${action.target}`);
      const change = visibilityChange(mode, !!target.hidden);
      if ( change ) {
        playForAll(SOUNDS.click, 0.5);
        await target.update(change);
      }
      return null;
    }
    case "sound":
      playForAll(action.src, action.volume);
      return null;
    case "trap": {
      const h = trapHandle(target);
      if ( !h ) throw new Error(`no trap ${action.target}`);
      if ( trapArmed(h) ) await fireTrap(h, looter);
      return null;
    }
    case "macro": {
      if ( target?.documentName !== "Macro" ) throw new Error(`no macro ${action.target}`);
      if ( mode === "user" ) return { macro: target.uuid };
      await executeMacro(target, looter, scope);
      return null;
    }
  }
  return null;
}

/** On the side of whoever operates: the macros set « chez celui qui actionne ». */
async function runUserMacros(uuids, looter) {
  for ( const uuid of uuids ) {
    const macro = await fromUuid(uuid);
    if ( macro?.documentName !== "Macro" ) continue;
    try { await executeMacro(macro, looter, { looter }); }
    catch(err) { log.warn(`mechanism macro ${macro.name}:`, err.message); }
  }
}

/**
 * On the side of whoever operates, at the request of the active GM (`onEnter`). Registered on all clients: only a GM can ask for it
 * (journal, 2026-11-18; refusal cannot be forced).
 */
function handleMacros({ macros=[], looter: looterUuid=null }={}, { user=null }={}) {
  if ( !user?.isGM ) {
    log.warn(`mechanism macros refused: requested by ${user?.name ?? "unknown user"}, not a GM`);
    return false;
  }
  const looter = looterUuid ? fromUuidSync(looterUuid, { strict: false }) : null;
  return runUserMacros(macros, looter).then(() => true);
}

/* -------------------------------------------- */
/*  Plates: a token's entry                     */
/* -------------------------------------------- */

/** The region's floor under this token (as for a trap): a creature flying above a plate does not press it. */
function grounded(region, token) {
  const bottom = region.elevation?.bottom;
  const floor = Number.isFinite(bottom) ? bottom : (region.parent.levels?.get?.(token._source.level)?.elevation?.base ?? 0);
  return (token._source.elevation ?? 0) <= floor;
}

const entering = new Set();

/** Is this plate about to set off an armed trap? The trap then stops the creature, a hazard does not (TRP-199). */
function setsTrapOff(behavior) {
  const plan = actuation(behavior.system);
  return plan.run && actionsOf(behavior, plan).some(a => {
    const h = (a.type === "trap") ? trapHandle(fromUuidSync(a.target, { strict: false })) : null;
    return !!h && !isHazard(h.trap) && trapArmed(h);
  });
}

/** The core event: a token enters a mechanism's region. Judged now; the active GM operates it once the token has arrived (runtime/arrival.mjs). */
function onEnter(behavior, event) {
  const token = event.data?.token;
  if ( !token || isTrapToken(token) || engineObjectToken(token) ) return;
  if ( behavior.disabled || !activatesOn(behavior.system.activation, "enter") ) return;
  if ( !bigEnough(creatureSize(token), behavior.system.minSize) || !grounded(behavior.region, token) ) return;
  onArrival(event, { stops: setsTrapOff(behavior), play: () => press(behavior, token, event.user) });
}

/**
 * At the active GM: the token stands on the plate. While another creature's press is being played, the plate is already down: whoever steps
 * on it then presses nothing. Put out of use meanwhile, it does nothing.
 */
async function press(behavior, token, user) {
  if ( behavior.disabled ) return;
  if ( entering.has(behavior.uuid) ) {
    log.info(`mechanism ${behavior.system.displayName || behavior.id}: already pressed, ${token.name} presses nothing`);
    return;
  }
  entering.add(behavior.uuid);
  try {
    // A hidden plate that is pressed is found.
    if ( behavior.system.hidden?.enabled && !behavior.system.hidden.found ) await behavior.update({ "system.hidden.found": true });
    const outcome = await actuateHere(behavior.region, token, { mechanisms: [behavior], traps: [], via: "enter" });
    // Macros « chez celui qui actionne »: on the side of whoever moved the token in.
    if ( outcome.macros.length && user && !user.isSelf && user.active ) {
      await user.query(MACRO_QUERY, { macros: outcome.macros, looter: token.uuid }, { timeout: 15000 });
    } else if ( outcome.macros.length ) await runUserMacros(outcome.macros, token);
  } catch(err) { log.warn("mechanism:", err.message); }
  finally { entering.delete(behavior.uuid); }
}

/* -------------------------------------------- */
/*  GM gestures                                 */
/* -------------------------------------------- */

/** Put a mechanism back to its first position (not used, lever up, original image), without doing its actions. */
export async function resetMechanism(behavior) {
  await behavior.update({ "system.active": false, "system.used": false });
  await showLever(behavior, false);
  ui.notifications.info(sentence(loc("Mechanism.ResetDone", { name: behavior.system.displayName || loc("Mechanism.ThisLever") })));
}

/** The GM's entries on a region's mechanisms: reset, settings. */
export function gmMechanismEntries(region) {
  if ( !game.user.isGM ) return [];
  const out = [];
  for ( const b of (region?.behaviors ?? []).filter(x => (x.type === MECHANISM_ZONE) && !x.disabled) ) {
    const name = b.system.displayName || loc("Mechanism.ThisLever");
    out.push({ icon: "fa-solid fa-rotate-left", label: loc("Mechanism.Reset", { name }), run: () => resetMechanism(b) });
    out.push({ icon: "fa-solid fa-gear", label: loc("Mechanism.Configure", { name }), run: () => b.sheet?.render(true) });
  }
  return out;
}

export function registerMechanismsInit() {
  MechanismZoneType.onEnter = onEnter;
  MechanismConfig.pick = pickOnMap;
  foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.RegionBehavior, MODULE_ID, MechanismConfig,
    { types: [MECHANISM_ZONE], makeDefault: true, label: "DLO.MechanismZone.Sheet" });
  CONFIG.queries[ACTUATE_QUERY] = handleActuate;
  CONFIG.queries[MACRO_QUERY] = handleMacros;
}

/** For the tests (runtime/testing.mjs): operate on the GM side, without a window or feedback to the player. */
export const testActuate = (region, looter, via="click") => actuateHere(region, looter,
  { mechanisms: mechanismsOn(region, via), traps: (via === "click") ? clickTrapsOn(region) : [], via });
