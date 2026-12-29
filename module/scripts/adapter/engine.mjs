/**
 * Le seul fichier qui connaît le moteur de combat `dnd5e-combat` (dépendance de ce module depuis le 2026-09-30, pas
 * l'inverse). On n'appelle que son API publique (`game.modules.get("dnd5e-combat").api`) et ses hooks publics, jamais
 * ses fichiers.
 */
import { tokenDistance } from "./dnd5e.mjs";
import { log } from "../shared.mjs";

const ENGINE_ID = "dnd5e-combat";

export const engineScrollIdentifier = item => item?.flags?.[ENGINE_ID]?.scroll?.identifier;

/**
 * Le hook public du moteur à chaque étape d'une action (son SPEC §5.6, runtime/engine.mjs `publish`) :
 * `(resolution, event)`, résolution en lecture seule.
 */
export const RESOLUTION_HOOK = `${ENGINE_ID}.resolution`;

/**
 * Le hook par lequel le moteur demande si un module réclame un clic gauche (son SPEC §39.3, 0.145.1) : `(event)`, répondre
 * `false` pour qu'il l'ignore (ni déplacement, ni attaque). Appelé par `Hooks.call`.
 */
export const CLAIM_CLICK_HOOK = `${ENGINE_ID}.claimClick`;

/**
 * Le hook par lequel le moteur laisse les modules ajouter des entrées au menu contextuel d'un token (son SPEC §39.4,
 * 0.145.2) : `(entries, { token, target, aggressive })`, pousser `{ icon, label, run(event) }` dans `entries`.
 */
export const TOKEN_MENU_HOOK = `${ENGINE_ID}.tokenMenu`;

/**
 * Le hook par lequel le moteur laisse les modules ajouter des entrées au menu contextuel d'une case (son SPEC §243) :
 * `(entries, { token, point })`, pousser `{ icon, label, run(event) }` dans `entries` ; elles passent avant les siennes.
 * Un moteur plus ancien ne l'appelle pas : l'entrée manque, rien d'autre.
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
 * Le hook par lequel le moteur propose de poser au sol ce qu'une créature lâche (Injonction « Lâche », son SPEC §40.3,
 * 0.146.0) : `(takers, { token, items })`, chez le MJ actif ; pousser dans `takers` une fonction `async () => boolean`
 * (vrai : les objets ont quitté la fiche et sont au sol).
 */
export const DROP_ITEMS_HOOK = `${ENGINE_ID}.dropItems`;

/**
 * Le hook par lequel le moteur annonce que sa visée s'ouvre ou se ferme sur ce client (son SPEC §118, 0.203.0) : `(state)`,
 * `{ token, activity, identifier }` ou null. Tant qu'elle est ouverte, le clic gauche est à lui.
 */
export const TARGETING_HOOK = `${ENGINE_ID}.targeting`;

/**
 * Le hook par lequel le moteur laisse un module reprendre une invocation lancée sur des cibles (son SPEC §118, 0.203.0) :
 * `(takers, { activity, caster, targets })` sur le client qui lance ; pousser dans `takers` une fonction
 * `async ({ profile }) => boolean` (vrai : fait) — dnd5e ne pose alors rien.
 */
export const SUMMON_ON_TARGETS_HOOK = `${ENGINE_ID}.summonOnTargets`;

/**
 * Le hook par lequel le moteur annonce, chez le MJ actif, un essai jugé sur la serrure d'une porte : `({ door, token, method,
 * outcome, total })`, `method` pick / force / key, `outcome` success / failure / gm. Sert aux portes piégées (crochetage raté).
 * Un moteur plus ancien ne l'appelle pas : le piège ne part qu'à l'ouverture.
 */
export const LOCK_ATTEMPT_HOOK = `${ENGINE_ID}.lockAttempt`;

/**
 * Le hook par lequel le moteur laisse les modules ajouter des entrées au menu d'une porte : `(entries, { token, wall })`, pousser
 * `{ icon, label, run(event) }`. Un moteur plus ancien ne l'appelle pas : on désamorce alors en tentant d'ouvrir la porte.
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

/** La visée que le moteur attend sur ce client (`api.ui.targeting()`, son §118), ou null — sans le moteur, ou plus ancien : null. */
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
 * La configuration d'utilisation qui fait passer une activité utilisée par un module sans le contrôle de légalité du moteur
 * (« confirmé » : un piège n'a ni tour ni budget).
 */
export const engineUsageConfig = () => ({ [ENGINE_ID]: { confirmed: true } });

/**
 * La configuration du message d'utilisation qui dit au moteur que les cibles sont fournies (son SPEC §104) : une activité à
 * zone (un piège du DMG déclare un cône) se résout alors sur les cibles du message, sans attendre la pose d'un gabarit.
 */
export const engineGivenTargetsMessage = (targetModes=null) => ({ data: { flags: { [ENGINE_ID]: {
  givenTargets: true,
  // Son §249 (0.265.0) : l'Avantage ou le Désavantage donné par cible, appliqué à sa sauvegarde et inversé sur le jet d'attaque contre
  // elle. Une liste `[{ token, mode }]` (le cœur développerait les points d'un UUID pris pour clé). Un moteur plus ancien l'ignore.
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
 * Évènements dans l'initiative (son §250, 0.265.0) : un combattant temporaire sans token ni acteur, à l'initiative fixe ; le moteur émet
 * `dnd5e-combat.eventTurn` (`{ combat, combatant, key, data }`) chez le MJ actif quand vient son tour, et le retire après son dernier
 * round. null sans cette API (moteur plus ancien).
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
 * Une région que le chemin du moteur doit contourner (son SPEC §103, `flags.dnd5e-combat.avoid`) : un piège repéré. Chez le MJ.
 */
export const engineAvoids = region => region.getFlag(ENGINE_ID, "avoid") === true;
export function setEngineAvoid(region, avoid) {
  if ( engineAvoids(region) === avoid ) return null;
  return avoid ? region.setFlag(ENGINE_ID, "avoid", true) : region.unsetFlag(ENGINE_ID, "avoid");
}

/** Un objet pour le moteur (son §16.60, `flags.dnd5e-combat.object`) : ni cible, ni créature. */
export const engineObjectToken = token => !!token?.flags?.[ENGINE_ID]?.object;

/** Les drapeaux qui font d'un token un objet pour le moteur (un token piège, 0.17.0), ou qui le défont (`false`), pour `updateSource` / `update`. */
export const engineObjectFlags = (on=true) => (on ? { [`flags.${ENGINE_ID}.object`]: true } : { [`flags.${ENGINE_ID}.-=object`]: null });

/**
 * TRP-153: the mark of an object the engine lets everyone aim at, attack and take in an area, although it is no creature
 * (`flags.dnd5e-combat.attackable`). An older Core does not read it: the trap stays impossible to aim at.
 */
export const engineAttackable = token => token?.flags?.[ENGINE_ID]?.attackable === true;
export const engineAttackableFlags = on => ({ [`flags.${ENGINE_ID}.attackable`]: on ? true : new foundry.data.operators.ForcedDeletion() });

/** L'API publique du moteur, s'il est actif. */
function engineApi() {
  const engine = game.modules.get(ENGINE_ID);
  return engine?.active ? engine.api ?? null : null;
}

/**
 * L'identifiant sous lequel un item est reconnu : celui que le moteur lui donne (`api.content.identifierOf` — il connaît les
 * alias du SRD, la source de compendium, le nom d'origine d'un item traduit, le sort d'un parchemin), sinon le sien. Un sort
 * créé à la main ou importé garde un `system.identifier` tiré de son nom affiché : le comparer directement à « animate-dead »
 * le manquerait. Sans moteur, ou s'il échoue : `system.identifier`.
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
 * La marche du moteur vers des cases (SPEC §4, demandée le 2026-09-30, pas encore écrite côté moteur) :
 * `api.approach(tokenDocument, { cells: [{ i, j }], level? }) → Promise<{ arrived: boolean, reason?: string }>`.
 * null tant que le moteur ne l'expose pas : la fouille à distance reste alors « Trop loin ».
 */
export function engineApproach() {
  const fn = engineApi()?.approach;
  return (typeof fn === "function") ? fn : null;
}

/**
 * Arrêter les marches du moteur lancées par ce client (option « cachée », SPEC §3.12 : une découverte arrête tout). Demandé
 * au moteur (SPEC §4) : tant qu'il ne l'expose pas (`api.stopWalks`), rien — l'arrêt du cœur (`stopMovement`) reste.
 */
export function engineStopWalks() {
  const fn = engineApi()?.stopWalks;
  if ( typeof fn !== "function" ) return false;
  try { fn(); return true; }
  catch(err) { return false; }
}

/**
 * Le budget du tour, tenu par le moteur (son SPEC §102, `api.budget`) : ce qui empêche une dépense (« notYourTurn »,
 * « noAction »…) et la dépense elle-même, chez le MJ actif. Sans le moteur, ou sans cette API : rien ne coûte.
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
 * Un texte flottant au-dessus d'un token, dessiné par le moteur (hook `dnd5e-combat.notice`, ui/feedback.mjs du moteur ; `kind` :
 * gain, refused, ended, prompt…). Local à ce client : le hook ne part chez personne d'autre. Sans le moteur, rien.
 */
export const NOTICE_HOOK = `${ENGINE_ID}.notice`;

/**
 * 2026-10-28 : la minuterie du moteur au-dessus du token (§272, `api.ui.timer`) — engrenage et jauge, vus de tous ceux qui voient le
 * token. Rend `{ id, done, stop() }`, ou null avec un moteur qui ne l'a pas (la barre de notification sert alors de repli).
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

/** Étapes finales d'une action du moteur (core/action.mjs `STEPS`). */
const FINAL_STEPS = new Set(["done", "missed"]);

/**
 * Une attaque d'arme de jet terminée, lue dans une résolution du moteur — ou null. Forme de la résolution (moteur,
 * core/action.mjs `open`) : `{ id, activity (UUID), source (UUID d'acteur), plan: { attack }, step, attack: { messageId },
 * targets: [{ token (UUID), hit }] }` ; le mode « lancer » est porté par le jet d'attaque (`rolls[0].options.attackMode`).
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
  // Seule l'action « Lancer » compte (demande utilisateur 2026-09-30). dnd5e mémorise le dernier mode d'une arme
  // (activity/attack.mjs:95) et le moteur le garde (son runtime/turn.mjs:257) : après un lancer, une attaque au contact
  // part encore en mode « lancer ». Un lancer, c'est donc : « Lancer » choisi dans le menu du moteur (drapeau
  // `attackMode` sur le message d'utilisation, son runtime/actions.mjs:556), ou une cible hors d'allonge de l'arme.
  const chosen = game.messages.get(resolution.origin ?? "")?.getFlag(ENGINE_ID, "attackMode") ?? "";
  const reach = item.system.range?.reach ?? 5;
  const beyondReach = !!targets[0] && (tokenDistance(thrower, targets[0].token) > reach);
  if ( !chosen.startsWith("thrown") && !beyondReach ) return null;
  return { id: resolution.id, item, thrower, targets };
}

/**
 * La passe de test (runtime/selftest.mjs, 2026-10-28) lit le moteur comme un joueur le verrait : ses fonctions de test (`api.mcp` :
 * menus, chemin) et sa vision (`api.vision.canHear`). Null sans moteur.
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
 * La fenêtre de réglages partagée des modules DAS (`api.settings.registerWindow`, moteur ≥ 0.241.0) : `registerWindow(def)` range les réglages
 * de ce module dans des onglets et les retire de la liste de Foundry. Null avec un moteur plus ancien : la liste reste.
 */
export function engineSettingsWindow() {
  const register = game.modules.get(ENGINE_ID)?.api?.settings?.registerWindow;
  return (typeof register === "function") ? register : null;
}
