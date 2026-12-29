/**
 * The only file that knows the combat engine `dnd5e-combat` (a dependency of this module since 2026-09-30, not
 * the other way round). Only its public API (`game.modules.get("dnd5e-combat").api`) and its public hooks are called, never
 * its files.
 */
import { tokenDistance } from "./dnd5e.mjs";
import { log } from "../shared.mjs";

const ENGINE_ID = "dnd5e-combat";

/**
 * The engine's public hook at each step of an action (its SPEC §5.6, runtime/engine.mjs `publish`):
 * `(resolution, event)`, resolution read-only.
 */
export const RESOLUTION_HOOK = `${ENGINE_ID}.resolution`;

/**
 * The hook through which the engine asks whether a module claims a left click (its SPEC §39.3, 0.145.1): `(event)`, answer
 * `false` so that it ignores it (no movement, no attack). Called by `Hooks.call`.
 */
export const CLAIM_CLICK_HOOK = `${ENGINE_ID}.claimClick`;

/**
 * The hook through which the engine lets modules add entries to a token's context menu (its SPEC §39.4,
 * 0.145.2): `(entries, { token, target, aggressive })`, push `{ icon, label, run(event) }` into `entries`.
 */
export const TOKEN_MENU_HOOK = `${ENGINE_ID}.tokenMenu`;

/**
 * The hook through which the engine lets modules add entries to a square's context menu (its SPEC §243):
 * `(entries, { token, point })`, push `{ icon, label, run(event) }` into `entries`; they go before its own.
 * An older engine does not call it: the entry is missing, nothing else.
 */
export const GROUND_MENU_HOOK = `${ENGINE_ID}.groundMenu`;

/**
 * What lies under the pointer besides tokens and doors, for the portraits of the Core's menu (its spec MNU-130, 0.308.0): `(targets,
 * { token, point })`, push `{ id, name, img | icon, entries(), bounds? }`. An older Core never calls it.
 */
export const POINT_TARGETS_HOOK = `${ENGINE_ID}.pointTargets`;
/**
 * The state badge of an object's chip in the unfolded stack (its STACK.md STK-100): `(badges, { token })`, on the client that draws it, several
 * times a second; `{ img, label }` pushed, only what this user may know. An older Core never calls it.
 */
export const STACK_BADGE_HOOK = `${ENGINE_ID}.stackBadge`;

/**
 * The hook through which the engine offers to put on the ground what a creature drops (Command « Lâche », its SPEC §40.3,
 * 0.146.0): `(takers, { token, items })`, on the active GM's side; push into `takers` a function `async () => boolean`
 * (true: the objects have left the sheet and are on the ground).
 */
export const DROP_ITEMS_HOOK = `${ENGINE_ID}.dropItems`;

/**
 * The hook through which the engine announces that its targeting opens or closes on this client (its SPEC §118, 0.203.0): `(state)`,
 * `{ token, activity, identifier }` or null. While it is open, the left click belongs to it.
 */
export const TARGETING_HOOK = `${ENGINE_ID}.targeting`;

/**
 * The hook through which the engine lets a module take over a summon cast on targets (its SPEC §118, 0.203.0):
 * `(takers, { activity, caster, targets })` on the casting client; push into `takers` a function
 * `async ({ profile }) => boolean` (true: done) — dnd5e then places nothing.
 */
export const SUMMON_ON_TARGETS_HOOK = `${ENGINE_ID}.summonOnTargets`;

/**
 * The hook through which the engine announces, on the active GM's side, a judged attempt on a door's lock: `({ door, token, method,
 * outcome, total })`, `method` pick / force / key, `outcome` success / failure / gm. Used for trapped doors (failed lockpick).
 * An older engine does not call it: the trap then only goes off on opening.
 */
export const LOCK_ATTEMPT_HOOK = `${ENGINE_ID}.lockAttempt`;

/**
 * The hook through which the engine lets modules add entries to a door's menu: `(entries, { token, wall })`, push
 * `{ icon, label, run(event) }`. An older engine does not call it: the trap is then disarmed by trying to open the door.
 */
export const DOOR_MENU_HOOK = `${ENGINE_ID}.doorMenu`;

/**
 * The engine announces a noise at the active GM's: `({ token, point, scene, cause, wall })`; `cause: "forceDoor"` comes right before it judges
 * a forced lock and opens the door, which is how a trapped door knows who forces it.
 */
export const NOISE_HOOK = `${ENGINE_ID}.noise`;

/**
 * Core#327: the engine's Search action was used, on the searcher's client, after its Perception roll: `({ actor, token, roll,
 * total, found, alsoFound, die })`. With "One Search" on, the surroundings are judged with that same total. A promise pushed into `alsoFound`, at
 * once, and resolved to true: something was found, the engine does not say « finds nothing » (an older engine has no `alsoFound`). `die`: what the player
 * chose to add to this search, already in `total`, for `engineSearchDie.roll`; never shown to a player.
 */
export const SEARCHED_HOOK = `${ENGINE_ID}.searched`;

/**
 * Core VIS-112 to VIS-114 (0.308.0): on the searcher's client, the Search action used, before its Perception roll: `({ actor, token,
 * waits })`. A promise pushed into `waits`, at once, holds the roll; resolved to false, there is no roll and no `searched`.
 */
export const BEFORE_SEARCH_HOOK = `${ENGINE_ID}.beforeSearch`;

/**
 * Core#327: the engine asks its neighbours for their reasons against a use, synchronously: `({ activity, actor, basicAction,
 * inCombat, reasons })`; translated strings pushed into `reasons` become forceable refusals of its legality window.
 */
export const USE_ISSUES_HOOK = `${ENGINE_ID}.useIssues`;

/** The actor's engine Search item (`flags.dnd5e-combat.basicAction` = "search"), or null. */
export const engineSearchItem = actor => actor?.items?.find(i => i.flags?.[ENGINE_ID]?.basicAction === "search") ?? null;

/**
 * Uses the engine's Search item like a click on it: the engine's legality window (forceable), roll and hook follow. `own`: what the use
 * carries for Loot, under its own key. The engine starts a refused use again with the same configuration, so it is still there.
 */
export const engineUseSearch = (item, own={}) => item.use({ "darsh-loot": own }, { configure: false });

/** Is it a use of the engine's Search? */
export const isEngineSearch = activity => activity?.item?.flags?.[ENGINE_ID]?.basicAction === "search";

/**
 * The options of a roll no player may read: the engine then offers nothing after it (Heroic Inspiration, added dice), since its offers quote
 * the skill and the total to the player (its spec VIS-175). An older engine ignores the mark and still offers.
 */
export const engineHiddenRoll = () => ({ [ENGINE_ID]: { hidden: true } });

/**
 * OBJ-60: the engine's window « Search: add a die? » (its VIS-177 to VIS-182, `api.searchDie`). An older engine has none: no window, no die.
 */
export const engineSearchDie = Object.freeze({
  /** Would the window open for this character? */
  available: actor => engineApi()?.searchDie?.available(actor) === true,
  /** Asks whoever plays the character, and spends the choice; null: a search without a die. */
  ask: async actor => (await engineApi()?.searchDie?.ask(actor)) ?? null,
  /** One hidden roll with the choice: `{ roll, total, before }`, or null. */
  roll: async (actor, skill, die) => (await engineApi()?.searchDie?.roll(actor, skill, die)) ?? null
});

/** The targeting the engine is waiting for on this client (`api.ui.targeting()`, its §118), or null — without the engine, or an older one: null. */
export function engineTargeting() {
  const fn = engineApi()?.ui?.targeting;
  if ( typeof fn !== "function" ) return null;
  try { return fn() ?? null; }
  catch(err) { return null; }
}

/**
 * The token (its document) that a plain left click of this client at this point of the scene would attack with the engine's click
 * attack (`api.ui.clickAttackAt`, its §813: a living enemy while its setting allows it — the hovered one, or the one under a hovered
 * corpse); null when that click attacks nobody. Without the engine, or with an older one: null.
 */
export function engineClickAttackAt(point) {
  const fn = engineApi()?.ui?.clickAttackAt;
  return ((typeof fn === "function") && fn(point)) || null;
}

/**
 * The use configuration that lets an activity used by a module skip the engine's legality check
 * (« confirmé »: a trap has neither turn nor budget).
 */
export const engineUsageConfig = () => ({ [ENGINE_ID]: { confirmed: true } });

/**
 * The use message configuration that tells the engine the targets are provided (its SPEC §104): an area activity
 * (a DMG trap declares a cone) then resolves on the message's targets, without waiting for a template to be placed.
 */
export const engineGivenTargetsMessage = (targetModes=null) => ({ data: { flags: { [ENGINE_ID]: {
  givenTargets: true,
  // Its §249 (0.265.0): the Advantage or Disadvantage given per target, applied to its saving throw and reversed on the attack roll against
  // it. A list `[{ token, mode }]` (the core would expand the dots of a UUID used as a key). An older engine ignores it.
  ...(targetModes && Object.keys(targetModes).length
    ? { targetModes: Object.entries(targetModes).map(([token, mode]) => ({ token, mode })) } : {})
} } } });

/**
 * TRP-172: the engine's menu draws an entry's icon and label only. The entries that carry a `title` get it as their button's tooltip once
 * the menu is drawn (it is, before the next frame). To drop the day the engine draws it itself: a title already there is left alone.
 * @template {{ label: string, title?: string }} E
 * @param {E[]} entries
 * @returns {E[]}  the same entries
 */
export function engineMenuTips(entries) {
  const tips = new Map(entries.filter(e => e.title).map(e => [e.label, e.title]));
  if ( tips.size ) globalThis.requestAnimationFrame?.(() => {
    for ( const button of document.querySelectorAll(`.${ENGINE_ID}-menu > button`) ) {
      const tip = tips.get(button.textContent.trim());
      if ( tip && !button.title ) button.title = tip;
    }
  });
  return entries;
}

/**
 * TRP-157: an attack rolled by a trap token is judged as a trap's without a token: what the engine added for the place, the sight and
 * the condition of its « attacker » is taken off (Advantage of an attacker nobody sees, a creature next to it…), at the end of
 * `dnd5e.preRollAttackV2`. Kept: a reaction played against the roll, and the Advantage or Disadvantage the GM gave per target.
 * @param {object} config         the roll configuration (its first roll)
 * @param {object} messageConfig
 */
export function engineForgetAttacker(config, messageConfig) {
  const flags = messageConfig?.data?.flags?.[ENGINE_ID];
  const roll = config.rolls?.[0];
  if ( !flags || !roll ) return;
  const usage = game.messages.get(messageConfig.data?.system?.origin);
  const modes = new Set((usage?.flags?.[ENGINE_ID]?.targetModes ?? []).filter(m => [...game.user.targets].some(t => t.document.uuid === m.token)).map(m => m.mode));
  const mods = flags.modifiers;
  if ( mods?.agreed ) {
    for ( const side of ["advantage", "disadvantage"] ) {
      const kept = (mods[side] ?? []).filter(r => r.who === "reaction");
      if ( mods[side]?.length && !kept.length && !modes.has(side) ) roll.options[side] = false;
      mods[side] = kept;
    }
  }
  if ( mods && !mods.advantage?.length && !mods.disadvantage?.length ) delete flags.modifiers;
  for ( const b of flags.bonuses ?? [] ) {
    const at = roll.parts?.lastIndexOf(b.formula) ?? -1;
    if ( at >= 0 ) roll.parts.splice(at, 1);
  }
  delete flags.bonuses;
}

/**
 * Events in the initiative (its §250, 0.265.0): a temporary combatant without token or actor, with a fixed initiative; the engine emits
 * `dnd5e-combat.eventTurn` (`{ combat, combatant, key, data }`) on the active GM's side when its turn comes, and removes it after its last
 * round. null without this API (older engine).
 */
export const EVENT_TURN_HOOK = `${ENGINE_ID}.eventTurn`;

/**
 * End of a combat (Core §555, after 0.294.0): on the active GM, when a combat that was played is deleted —
 * `({ combat, scene, round, combatants, defeated })`, `defeated` the TokenDocuments dead, ticked defeated or a non-character at 0 HP.
 */
export const COMBAT_ENDED_HOOK = `${ENGINE_ID}.combatEnded`;

/**
 * A creature defeated (Core §555, after 0.294.0): on the active GM, once per creature until it is back —
 * `({ token, actor, combat, cause })`, `combat` the running combat it takes part in or null, characters included.
 */
export const CREATURE_DEFEATED_HOOK = `${ENGINE_ID}.creatureDefeated`;
export function engineCombatEvents() {
  const api = engineApi()?.combat;
  return (typeof api?.addEvent === "function") ? api : null;
}

/** The key an initiative event was added with, or null (a creature, an event without one). */
export const engineEventKey = combatant => combatant?.getFlag(ENGINE_ID, "event")?.key ?? null;

/**
 * A region the engine's path must go around (its SPEC §103, `flags.dnd5e-combat.avoid`): a spotted trap. On the GM side.
 */
export const engineAvoids = region => region.getFlag(ENGINE_ID, "avoid") === true;
export function setEngineAvoid(region, avoid) {
  if ( engineAvoids(region) === avoid ) return null;
  return avoid ? region.setFlag(ENGINE_ID, "avoid", true) : region.unsetFlag(ENGINE_ID, "avoid");
}

/** An object for the engine (its §16.60, `flags.dnd5e-combat.object`): neither target nor creature. */
export const engineObjectToken = token => !!token?.flags?.[ENGINE_ID]?.object;

/** The flags that make a token an object for the engine (a trap token, 0.17.0), or undo it (`false`), for `updateSource` / `update`. */
export const engineObjectFlags = (on=true) => (on ? { [`flags.${ENGINE_ID}.object`]: true } : { [`flags.${ENGINE_ID}.-=object`]: null });

/**
 * TRP-153: the mark of an object the engine lets everyone aim at, attack and take in an area, although it is no creature
 * (`flags.dnd5e-combat.attackable`). An older Core does not read it: the trap stays impossible to aim at.
 */
export const engineAttackable = token => token?.flags?.[ENGINE_ID]?.attackable === true;
export const engineAttackableFlags = on => ({ [`flags.${ENGINE_ID}.attackable`]: on ? true : new foundry.data.operators.ForcedDeletion() });

/** The engine's public API, if it is active. */
function engineApi() {
  const engine = game.modules.get(ENGINE_ID);
  return engine?.active ? engine.api ?? null : null;
}

/**
 * The identifier under which an item is recognised: the one the engine gives it (`api.content.identifierOf` — it knows the
 * SRD aliases, the compendium source, the original name of a translated item, a scroll's spell), otherwise its own. A spell
 * created by hand or imported keeps a `system.identifier` drawn from its displayed name: comparing it directly to "animate-dead"
 * would miss it. Without the engine, or if it fails: `system.identifier`.
 */
export function engineIdentifier(item) {
  const own = item?.system?.identifier ?? "";
  try { return engineApi()?.content?.identifierOf?.(item)?.id ?? own; }
  catch { return own; }
}

/**
 * Core §727 (Core #372): a weapon the Core's content says vanishes after the attack (`vanishes`: Psychic Blade) leaves nothing
 * behind when thrown. Read through `api.content.of` (the item's effective entry). An older Core without the key, or without the
 * function, answers false: the weapon is then handled as any thrown weapon, as before.
 */
export function engineVanishes(item) {
  const of = engineApi()?.content?.of;
  if ( typeof of !== "function" ) return false;
  try { return of(item)?.entry?.vanishes === true; }
  catch ( err ) {
    log.warn(`${item?.name ?? "?"}: the Core could not say whether it vanishes`, err);
    return false;
  }
}

/**
 * The engine's walk towards squares (SPEC §4, requested on 2026-09-30, not written on the engine side yet):
 * `api.approach(tokenDocument, { cells: [{ i, j }], level? }) → Promise<{ arrived: boolean, reason?: string }>`.
 * null as long as the engine does not expose it: a remote search then stays « Trop loin ».
 */
export function engineApproach() {
  const fn = engineApi()?.approach;
  return (typeof fn === "function") ? fn : null;
}

/**
 * Stop the engine walks started by this client (« cachée » option, SPEC §3.12: a discovery stops everything). Requested
 * from the engine (SPEC §4): as long as it does not expose it (`api.stopWalks`), nothing — the core's stop (`stopMovement`) remains.
 */
export function engineStopWalks() {
  const fn = engineApi()?.stopWalks;
  if ( typeof fn !== "function" ) return false;
  try { fn(); return true; }
  catch(err) { return false; }
}

/**
 * The turn's budget, held by the engine (its SPEC §102, `api.budget`): what prevents a spend ("notYourTurn",
 * "noAction"…) and the spend itself, on the active GM's side. Without the engine, or without this API: nothing costs.
 */
export function engineBudgetIssues(actor, cost="action") {
  const fn = engineApi()?.budget?.issues;
  return (typeof fn === "function") ? fn(actor, cost) : [];
}

export async function engineSpend(actor, cost="action") {
  const fn = engineApi()?.budget?.spend;
  return (typeof fn === "function") ? fn(actor, cost) : false;
}

/**
 * A floating text above a token, drawn by the engine (hook `dnd5e-combat.notice`, the engine's ui/feedback.mjs; `kind`:
 * gain, refused, ended, prompt…). Local to this client: the hook goes to nobody else. Without the engine, nothing.
 */
export const NOTICE_HOOK = `${ENGINE_ID}.notice`;

/**
 * 2026-10-28: the engine's timer above the token (§272, `api.ui.timer`) — gear and gauge, seen by everyone who sees the
 * token. Returns `{ id, done, stop() }`, or null with an engine that lacks it (the notification bar then serves as fallback).
 * `icon`: a picture in place of the gear ("eye" for a search), asked only of an engine that lists it (`api.ui.timerIcons`): an older
 * engine would write the word above the token, so it keeps its gear.
 */
export function engineTimer(token, { seconds, label="", icon=null }={}) {
  const ui = engineApi()?.ui;
  if ( typeof ui?.timer !== "function" ) return null;
  const picture = (icon && ui.timerIcons?.includes?.(icon)) ? { icon } : {};
  return ui.timer({ token, seconds, label, ...picture });
}
export function engineNotice(token, text, kind="prompt") {
  const uuid = token?.uuid ?? token?.document?.uuid ?? token ?? null;
  if ( uuid && text ) Hooks.callAll(NOTICE_HOOK, { token: uuid, text, kind });
}

/** Final steps of an engine action (core/action.mjs `STEPS`). */
const FINAL_STEPS = new Set(["done", "missed"]);

/**
 * A finished thrown weapon attack, read from an engine resolution — or null. Shape of the resolution (engine,
 * core/action.mjs `open`): `{ id, activity (UUID), source (actor UUID), plan: { attack }, step, attack: { messageId },
 * targets: [{ token (UUID), hit }] }`; the « lancer » mode is carried by the attack roll (`rolls[0].options.attackMode`).
 * @returns {{ id: string, item: Item, thrower: TokenDocument, targets: { token: TokenDocument, hit: boolean }[] }|null}
 */
export function thrownAttack(resolution) {
  if ( !resolution?.plan?.attack || !FINAL_STEPS.has(resolution.step) || !resolution.attack?.messageId ) return null;
  const message = game.messages.get(resolution.attack.messageId);
  const rolledMode = message?.rolls?.[0]?.options?.attackMode ?? "";
  if ( !rolledMode.startsWith("thrown") ) return null;
  const activity = fromUuidSync(resolution.activity ?? "", { strict: false });
  const item = activity?.item;
  if ( (item?.type !== "weapon") || !item.actor ) return null;
  const speaker = message.speaker ?? {};
  const scene = game.scenes.get(speaker.scene) ?? canvas.scene;
  const thrower = scene?.tokens.get(speaker.token) ?? scene?.tokens.find(t => t.actor === item.actor) ?? null;
  if ( !thrower ) return null;
  const targets = (resolution.targets ?? [])
    .map(t => ({ token: fromUuidSync(t.token ?? "", { strict: false }), hit: t.hit === true }))
    .filter(t => t.token);
  // Only the « Lancer » action counts (user request 2026-09-30). dnd5e remembers a weapon's last mode
  // (activity/attack.mjs:95) and the engine keeps it (its runtime/turn.mjs:257): after a throw, a melee attack
  // still goes out in « lancer » mode. So a throw is: « Lancer » chosen in the engine's menu (`attackMode`
  // flag on the use message, its runtime/actions.mjs:556), or a target beyond the weapon's reach.
  const chosen = game.messages.get(resolution.origin ?? "")?.getFlag(ENGINE_ID, "attackMode") ?? "";
  const reach = item.system.range?.reach ?? 5;
  const beyondReach = !!targets[0] && (tokenDistance(thrower, targets[0].token) > reach);
  if ( !chosen.startsWith("thrown") && !beyondReach ) return null;
  return { id: resolution.id, item, thrower, targets };
}

/**
 * The test pass (runtime/selftest.mjs, 2026-10-28) reads the engine as a player would see it: its test functions (`api.mcp`:
 * menus, path) and its vision (`api.vision.canHear`). Null without the engine.
 */
/**
 * Lot 2: how two tokens stand towards each other for the engine (`api.factions.relation`): "hostile", "neutral" or "allied"
 * (its faction matrix, else the dispositions). Null without the engine, or when it fails: the caller reads the dispositions.
 */
export function engineRelation(a, b) {
  const fn = engineApi()?.factions?.relation;
  if ( (typeof fn !== "function") || !a || !b ) return null;
  try { return fn(a, b) ?? null; }
  catch { return null; }
}

export function engineTestApi() {
  const api = game.modules.get(ENGINE_ID)?.api;
  return api ? { mcp: api.mcp ?? null, canHear: api.vision?.canHear ?? null } : null;
}

/**
 * The shared settings window of the DAS modules (`api.settings.registerWindow`, engine ≥ 0.241.0): `registerWindow(def)` files this
 * module's settings into tabs and removes them from Foundry's list. Null with an older engine: the list stays.
 */
export function engineSettingsWindow() {
  const register = game.modules.get(ENGINE_ID)?.api?.settings?.registerWindow;
  return (typeof register === "function") ? register : null;
}
