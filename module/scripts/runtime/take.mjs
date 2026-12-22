/**
 * Prendre dans une source de butin (cadavre ou conteneur, SPEC §3.1–3.2) : le joueur demande, le MJ actif vérifie
 * et exécute (le joueur n'a aucun droit sur la source). Requête du cœur V14 : `User#query`, le gestionnaire reçoit
 * l'utilisateur qui demande (documents/collections/users.mjs:230).
 */
import { MODULE_ID, loc, setting, sceneSetting, log } from "../shared.mjs";
import { transferNow } from "../adapter/dnd5e.mjs";
import { inTurn } from "../adapter/ledger.mjs";
import { resolveSource } from "../adapter/sources.mjs";
import { stolenFlag } from "../core/theft.mjs";
import { clearIfEmpty } from "../adapter/drop.mjs";
import { behaviorConcealed, boxInSight } from "../adapter/hidden.mjs";
import { playForAll, SOUNDS } from "./feedback.mjs";
import { forceableRefusal } from "../core/force.mjs";
import { heldBy, reservedNow } from "../adapter/end-loot.mjs";
import { isPileRegion } from "../adapter/drop.mjs";
import { engineBudgetIssues, engineSpend } from "../adapter/engine.mjs";
import { combatLootMode, lootableInCombat, takeCost, paidKey } from "../core/combat-loot.mjs";
import { askForce, tellForced } from "./force.mjs";
import { freeSource, freeLooter, freeConcealed, looterActor, speakerOf } from "../adapter/free-mode.mjs";
import { sceneOfSource } from "../adapter/party.mjs";
import { refuseWhilePlaying } from "./trap-playing.mjs";

const TAKE_QUERY = `${MODULE_ID}.take`;

/** Les sources où l'on prend (SPEC §3.1–3.2). */
export const TAKE_KINDS = ["corpse", "container"];

/** Ce qui voyage dans une requête pour désigner une source. */
export const sourceRef = source => ({ kind: source.kind, uuid: source.uuid });

/**
 * Envoie une requête au MJ actif (ou l'exécute si l'on est lui). Un refus devient un avertissement, jamais une erreur. `timeout` :
 * pour une requête qui attend exprès (la fouille, qui conclut à la fin de sa durée).
 * `onRefusal(err)` (lot 1): called with a refusal before it is shown; returning `true` means the caller deals with it (a refusal
 * the player may force, runtime/force.mjs) and nothing is notified here.
 */
export async function askGM(name, handler, payload, { timeout=15000, onRefusal=null }={}) {
  const gm = game.users.activeGM;
  if ( !gm ) { ui.notifications.warn(loc("Notice.NoGM")); return null; }
  if ( gm.isSelf ) {
    try { return await handler(payload, { user: game.user }); }
    catch(err) { return refused(name, err, onRefusal); }
  }
  // Lot 0 (audit of 2026-11-26, defect 7): the query used to give up after `timeout` and say « refused » while the GM client,
  // merely slow (a compendium to load, a queue of gestures), carried it out anyway. Now: after `timeout` the player is told the
  // GM has not answered yet, and the wait goes on until the real answer — up to `GM_PATIENCE_MS`, after which the message says
  // the truth: no answer, the gesture may still be done.
  let waiting = null;
  const slow = setTimeout(() => { waiting = ui.notifications.info(loc("Notice.StillWaiting"), { permanent: true }); }, timeout);
  try {
    return await gm.query(name, payload, { timeout: Math.max(timeout, GM_PATIENCE_MS) });
  } catch(err) {
    if ( !/timed? ?out/i.test(err.message) ) return refused(name, err, onRefusal);
    log.warn(`${name}: no answer from the GM client`, err.message);
    ui.notifications.warn(loc("Notice.NoAnswer"));
    return null;
  } finally {
    clearTimeout(slow);
    if ( waiting ) ui.notifications.remove?.(waiting);
  }
}

/** How long a request waits for the GM client before saying it got no answer (ms). */
const GM_PATIENCE_MS = 90000;

/** A refusal: the reason the GM client gave, as a warning — never a console error (the Core scenarios count them). */
function refused(name, err, onRefusal=null) {
  log.warn(`${name} refused:`, err.message);
  if ( onRefusal?.(err) === true ) return null;
  ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
  return null;
}

/**
 * Les contrôles communs chez le MJ : la source et le personnage existent, le joueur le possède, il est à portée.
 * Lot 1 — `canForce`: for a gesture whose « too far » and « a wall is in the way » may be overridden by the player (suite rule).
 * The refusal then carries the mark of core/force.mjs; sent again with `force: true`, the gesture goes on and `forced` gives
 * the reason that was overridden, for the caller to tell the GM. Ownership, a hidden container and « GM only » are never forced.
 * Lot 6 — `free`: for a gesture free mode allows (OBJ-40). The GM decides from the scene whether it is in free mode for this user; then
 * no reach and no wall, and the looter is the user's assigned character (`freeReceiver`), whatever the request named. A scene set to
 * « never », or a gridded scene where the player has a token, goes through the usual checks below, exactly as before.
 * @returns {{ source: object, looter: TokenDocument|Actor, forced?: string, free?: true }}
 */
export function checkAccess({ source: ref, looter: looterUuid, force=false }, user, { canForce=false, free=false }={}) {
  const source = resolveSource(ref);
  // Out of play (masked) and to discover stay refused in free mode (OBJ-41); the lock and the trap are each caller's, as before.
  if ( free && source?.exists() && freeSource(source, user) ) {
    if ( freePending.has(source.doc.uuid) ) throw new Error(loc("FreeMode.TrapPending"));   // the GM decides its trap (TRP-58)
    return { source, looter: freeReceiverFor(source, user), free: true };
  }
  const looter = fromUuidSync(looterUuid, { strict: false });
  if ( !source || !looter?.actor || !source.exists() ) throw new Error(loc("Refus.Introuvable"));
  if ( !looter.actor.testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
  if ( user.isGM ) return { source, looter };
  // Lot 1a (OBJ-30): a forged request on an object masked from players is refused like one still to discover.
  if ( concealedFrom(source) ) throw new Error(loc("Refus.Introuvable"));
  if ( (source.kind === "corpse") && (setting("whoLoots") === "gm") ) throw new Error(loc("Refus.MJSeul"));
  // Lot 0 (defect 16): within reach is not enough — no wall between the character and what it searches.
  const obstacle = (source.distance(looter) > sceneSetting("reach", looter.parent)) ? loc("Refus.Loin")
    : (!boxInSight(looter, source.box()) ? loc("Refus.Mur") : null);
  if ( !obstacle ) return { source, looter };
  if ( !canForce ) throw new Error(obstacle);
  if ( !force ) throw forceableRefusal(obstacle);
  return { source, looter, forced: obstacle };
}

/** A container or a zone out of play (masked) or still to discover: a player's request on it is refused as « not found ». */
const concealedFrom = source => ["container", "zone"].includes(source.kind)
  && (behaviorConcealed(source.doc) || !!source.doc.parent?.hidden);

/** At the GM: containers whose trap, opened in free mode with no token, waits for the GM's choice (runtime/free-trap.mjs). */
export const freePending = new Set();

/**
 * At the GM, in free mode: the user's assigned character (its linked token on the scene when there is one), which they must own.
 * No character assigned: the refusal says so (OBJ-43).
 */
export function freeReceiver(scene, user) {
  const looter = freeLooter(scene, user);
  if ( !looter ) throw new Error(loc("FreeMode.NoCharacter"));
  if ( !looterActor(looter).testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
  return looter;
}

/**
 * At the GM, in free mode, for this source: refused when players cannot see it (`freeConcealed`: hidden merchant token, region or tile,
 * out of play, to discover — review of lot 6, point 2), else the receiving character (`freeReceiver`).
 * @param {string} gone  The refusal's key when the source is hidden from players.
 */
export function freeReceiverFor(source, user, gone="Refus.Introuvable") {
  if ( freeConcealed(source) ) throw new Error(loc(gone));
  return freeReceiver(sceneOfSource(source), user);
}

/**
 * Demande au MJ actif de déplacer des objets de la source vers le personnage du token qui agit.
 * @param {object} source
 * @param {TokenDocument} looter
 * @param {{ itemIds?: string[], coins?: boolean, quantities?: Record<string, number> }} what
 *   quantities (lot 1): how many of a stack, by item id; the whole stack without it.
 */
export function requestTake(source, looter, what) {
  // 0.25.0: in combat, a missing action (or not this character's turn) is a refusal the player may force.
  return askForce(TAKE_QUERY, handleTake,
    { source: sourceRef(source), looter: looter.uuid, itemIds: what.itemIds ?? [], coins: !!what.coins,
      ...(what.quantities ? { quantities: what.quantities } : {}) });
}

/** Chez le MJ : contrôle puis transfert. Une erreur levée ici revient au joueur comme refus. */
async function handleTake(payload, { user }) {
  const { source, looter } = checkAccess(payload, user, { free: true });
  // Prendre ne vaut que pour un cadavre ou un conteneur : un marchand se paie (`shopDeal`), des poches se volent (`steal`)
  // (journal, 2026-11-18 ; refus non forçable).
  if ( !user.isGM && !TAKE_KINDS.includes(source.kind) ) throw new Error(loc("Refus.Introuvable"));
  if ( source.locked() ) throw new Error(loc("Lock.Locked"));
  refuseWhilePlaying(source, user);   // TRP-113
  if ( !source.actor ) throw new Error(loc("Refus.Introuvable"));
  // Lot 3: a corpse held for the end-of-combat loot is not taken from before the GM validates (forcing goes through the search).
  // 0.25.0: the same while its combat runs, when the end-of-combat loot will hold it.
  if ( !user.isGM && (source.kind === "corpse") && (heldBy(source.doc) || reservedNow(source.doc)) ) throw new Error(loc("EndLoot.Held"));
  const cost = combatCost(source, looter, user, !!payload.force);
  const owner = (source.kind === "container") ? source.doc.system.owner : "";
  const stolen = owner ? stolenFlag({ from: owner, fromUuid: source.uuid, place: source.doc.parent?.parent?.name,
    time: game.time.worldTime }) : null;
  // Deux prises à la même source (deux joueurs sur « Tout prendre ») passent l'une après l'autre : la seconde ne voit que
  // ce que la première a laissé.
  const taken = await inTurn([source.actor, looterActor(looter)], async () => {
    // Le tour venu, la source a pu disparaître : un tas vidé par la prise d'avant est parti avec sa région.
    if ( !source.exists() ) throw new Error(loc("Refus.Introuvable"));
    const quantities = (payload.quantities && (typeof payload.quantities === "object")) ? payload.quantities : null;
    const moved = await transferNow(source.actor, looterActor(looter), { itemIds: payload.itemIds, coins: payload.coins, stolen, quantities });
    if ( source.kind === "container" ) await clearIfEmpty(source.doc.parent);   // un tas au sol vidé disparaît (§3.8)
    return moved;
  });
  if ( cost.spend && (taken.names.length || taken.coins.length) ) await payAction(cost, looter);
  if ( cost.forced && (taken.names.length || taken.coins.length) ) tellForced(user, loc("CombatLoot.ForcedWhat", { name: looter.name, source: source.name }), cost.forced);
  announce(looter, source, taken, !!stolen);
  if ( taken.names.length || taken.coins.length ) playForAll(SOUNDS.coins, 0.6);   // 2026-10-28 : prendre s'entend (les pièces)
  return taken;
}

/* ---- 0.25.0: looting during a combat (core/combat-loot.mjs) ---- */

/** The started combat this token takes part in, or null. */
function combatOfToken(token) {
  return game.combats?.find(c => c.started && c.combatants.some(cb => (cb.tokenId === token.id) && (cb.sceneId === token.parent?.id))) ?? null;
}

/** Sources already paid for this turn, by `paidKey` (GM side, in memory: a reload at worst asks once more). */
const paid = new Set();

/**
 * At the GM: what taking from this source costs now. Throws when the world closes looting in combat (`combatLoot: off`), or when the
 * Utilize action is missing — a refusal the player may force (suite rule). Returns `{ spend, key, actor }` to pay after the take, or
 * `{ forced }` (the reason set aside) when forced. The GM's own gestures cost nothing.
 */
export function combatCost(source, looter, user, force) {
  if ( user.isGM || !game.combats?.some(c => c.started) ) return {};
  const mode = combatLootMode(setting("combatLoot"));
  const combat = combatOfToken(looter) ?? (game.combat?.started ? game.combat : null);
  if ( combat && !lootableInCombat(mode, source.kind) ) {
    if ( !force ) throw forceableRefusal(loc("CombatLoot.Closed"));
    return { forced: loc("CombatLoot.Closed") };
  }
  const fighting = !!combatOfToken(looter);
  const pile = (source.kind === "container") && isPileRegion(source.doc?.parent);
  const cost = takeCost({ mode, kind: source.kind, pile, fighting });
  if ( !cost ) return {};
  const actor = looterActor(looter);
  const key = paidKey(combatOfToken(looter), actor.id, source.uuid);
  if ( paid.has(key) ) return {};
  const issues = engineBudgetIssues(actor, cost);
  if ( !issues.length ) return { spend: cost, key, actor };
  const reason = loc(`Hidden.Budget.${issues[0]}`, { name: actor.name });
  if ( !force ) throw forceableRefusal(reason);
  return { forced: reason };
}

/** Spends the Utilize action once for this source this turn, and says so to the table (floating text over the looter). */
export async function payAction(cost, looter) {
  if ( paid.has(cost.key) ) return;
  paid.add(cost.key);
  await engineSpend(cost.actor, cost.spend);
  log.info(`${looter.name} used the Utilize action to loot`);
}

/** What was taken, as text: item names (with their quantity) and coin amounts. */
export function takenText(taken) {
  const coins = taken.coins.map(c => `${c.value} ${CONFIG.DND5E.currencies[c.key]?.abbreviation ?? c.key}`);
  return [...taken.names, ...coins].join(", ");
}

/** Message de ce qui a été pris, au MJ seulement ou à tous (réglage `announce`). Le vrai nom de la source, côté MJ. */
export function announce(looter, source, taken, stolen=false) {
  const mode = setting("announce");
  if ( (mode === "none") || (!taken.names.length && !taken.coins.length) ) return;
  const content = `<p>${loc(stolen ? "Chat.Stole" : "Chat.Took", { looter: looter.name, corpse: source.name, what: takenText(taken) })}</p>`;
  const whisper = (mode === "gm") ? game.users.filter(u => u.isGM).map(u => u.id) : [];
  ChatMessage.implementation.create({ content, whisper, speaker: ChatMessage.implementation.getSpeaker(speakerOf(looter)),
    flags: { [MODULE_ID]: { take: true } } });
}

export function registerTake() {
  CONFIG.queries[TAKE_QUERY] = handleTake;
}
