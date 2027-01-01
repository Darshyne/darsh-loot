/**
 * Pickpocketing (SPEC §3.3). The player rolls their Sleight of Hand check (visible dice, without dialog); the GM computes the DC
 * (the victim's passive Perception, or their roll if they are on their guard, raised by value and weight — the exact
 * DC is never shown), decides, moves the object marked stolen, or has the thief spotted.
 * Outside combat, at contact (reach setting), a single try per object and per thief.
 *
 * 0.21.0 (issue #5): setting `pickpocket` (enabled / disabled / GM consent), entry visible in combat with its reason, and theft by a
 * GM's NPC from a character (`npcSteal`, hidden roll, secret success, failure seen and heard by everyone).
 */
import { MODULE_ID, loc, setting, sceneSetting, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { TOKEN_MENU_HOOK, engineNotice } from "../adapter/engine.mjs";
import { pocketSource, victimSource } from "../adapter/sources.mjs";
import { askGM, checkAccess, sourceRef, announce, takenText } from "./take.mjs";
import { ensureRolled } from "./treasure.mjs";
import { transfer } from "../adapter/dnd5e.mjs";
import { livingNPC, livingPC, stealDC, triedBy, victimView, victimDC, moveCoins, theftShare } from "../adapter/theft.mjs";
import { stolenFlag, pickpocketMode, stealMenuState, purseHandful, pickRandom } from "../core/theft.mjs";
import { coinsOf } from "../core/loot.mjs";
import { feedbackCard, SOUNDS } from "./feedback.mjs";
import { isMerchant, recordSale } from "../adapter/shop.mjs";
import { landingSound } from "./drop-fx.mjs";
import { waitForDice, newRollMessage, showDiceLocally } from "../adapter/dice.mjs";
import { canApproach, approachSource } from "./approach.mjs";
import { NpcStealWindow } from "../apps/npc-steal-window.mjs";

const STEAL_QUERY = `${MODULE_ID}.steal`;
const APPROVAL_QUERY = `${MODULE_ID}.stealApproval`;
/** The GM has one minute to answer; a consent is valid for ten minutes for this thief and this victim. */
const APPROVAL_MS = 60000;
const APPROVAL_VALID_MS = 10 * 60000;
const escape = s => foundry.utils.escapeHTML(String(s ?? ""));
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);

/** Pending GM consents (on the active GM's side, in memory): `thief|victim` → end of validity. */
const approvals = new Map();
const approvalKey = (thiefActorId, victimUuid) => `${thiefActorId}|${victimUuid}`;
function approved(thiefActorId, victimUuid) {
  const until = approvals.get(approvalKey(thiefActorId, victimUuid));
  return !!until && (until > Date.now());
}

/** A menu refusal: notification and floating text above one's token (on one's own side). */
function refuse(token, text) {
  ui.notifications.warn(text);
  engineNotice(token, text, "refused");
  return null;
}

/**
 * Attempt to steal an object (or the purse, `"coins"`) from the source's pockets.
 * @returns {Promise<{ ok: boolean }|null>}
 */
export async function requestSteal(source, thief, itemId) {
  if ( game.combat?.started ) return ui.notifications.warn(loc("Steal.InCombat"));
  // 0.21.0: disabled, the player does not even roll their die (the GM would refuse anyway).
  if ( !game.user.isGM && (pickpocketMode(setting("pickpocket")) === "off") ) return ui.notifications.warn(loc("Steal.Disabled"));
  // Lot 0 (audit of 2026-11-26, defect 8): the GM's agreements live in the memory of the GM client. One lost since the pockets
  // were opened (the GM reloaded, another GM took over, the ten minutes ran out) used to refuse the theft **after** the dice had
  // rolled. It is asked again here, before the roll: a GM who still remembers answers at once, one who forgot is asked anew.
  if ( !game.user.isGM && (pickpocketMode(setting("pickpocket")) === "approval") ) {
    const answer = await askGM(APPROVAL_QUERY, handleApproval, { source: sourceRef(source), looter: thief.uuid }, { timeout: APPROVAL_MS + 15000 });
    if ( !answer ) return null;
    if ( !answer.ok ) return refuse(thief, loc("Steal.ApprovalRefused"));
  }
  const known = new Set(game.messages.keys());
  const rolls = await thief.actor.rollSkill({ skill: "slt" }, { configure: false });
  const total = rolls?.[0]?.total;
  if ( total === undefined ) return null;
  // 0.17.2 (DAS rules of 2026-10-27): the verdict only arrives after the 3D dice have ended.
  await waitForDice(newRollMessage(known));
  const result = await askGM(STEAL_QUERY, handleSteal, { source: sourceRef(source), looter: thief.uuid, itemId, total });
  // Success: discreet by nature — only the thief sees and hears (the GM has the `announce` message). Failure: for everyone (`caught`).
  if ( result?.ok === true ) {
    ui.notifications.info(loc("Steal.SuccessWhat", { what: result.what }));
    engineNotice(thief, loc("Steal.FloatStolen"), "gain");
    landingSound("coins");
  }
  else if ( result?.ok === false ) ui.notifications.warn(loc("Steal.Caught", { name: source.name }));
  return result;
}

/** What one theft moves of this item, for `transfer`: one weapon of a line (`theftShare`), the whole line of anything else. */
const stolenShare = item => (item?.type === "weapon") ? { quantities: { [item.id]: theftShare(item) } } : {};

/** One of several identical weapons was taken: the next one is another object, with its own try. */
async function reopenLine(actor, thiefId, item) {
  if ( (item?.type !== "weapon") || !actor.items.has(item.id) ) return;
  await actor.setFlag(MODULE_ID, `tried.${thiefId}`, [...triedBy(actor, thiefId)].filter(id => id !== item.id));
}

async function handleSteal(payload, { user }) {
  const { source, looter } = checkAccess(payload, user);
  const victim = source.doc;
  if ( (source.kind !== "pocket") || !livingNPC(victim) ) throw new Error(loc("Refus.Introuvable"));
  if ( game.combat?.started ) throw new Error(loc("Steal.InCombat"));
  // 0.21.0 (issue #5): the setting is checked on the GM side — a player cannot get past it with a macro.
  if ( !user.isGM ) {
    const mode = pickpocketMode(setting("pickpocket"));
    if ( mode === "off" ) throw new Error(loc("Steal.Disabled"));
    if ( (mode === "approval") && !approved(looter.actor.id, victim.uuid) ) throw new Error(loc("Steal.NeedApproval"));
  }
  const actor = victim.actor;
  const thiefId = looter.actor.id;
  const tried = triedBy(actor, thiefId);
  if ( tried.has(payload.itemId) ) throw new Error(loc("Steal.AlreadyTried"));
  const dc = await stealDC(actor, payload.itemId);
  if ( dc === null ) throw new Error(loc("Steal.Impossible"));

  await actor.setFlag(MODULE_ID, `tried.${thiefId}`, [...tried, payload.itemId]);
  const target = actor.items.get(payload.itemId);
  const itemName = (payload.itemId === "coins") ? loc("Shop.LogCoins") : (target?.name ?? "?");
  const ok = Number(payload.total) >= dc;
  let shown = "";
  if ( ok ) {
    const stolen = stolenFlag({ from: victim.name, fromUuid: actor.uuid, place: victim.parent?.name, time: game.time.worldTime });
    const what = (payload.itemId === "coins") ? { coins: true }
      : { itemIds: [payload.itemId], stolen, exact: isMerchant(actor), ...stolenShare(target) };
    const taken = await transfer(actor, looter.actor, what);
    // Lot 0 (audit of 2026-11-26, defect 19): another thief took it while this request waited its turn — the second used to read
    // « stolen » and receive nothing.
    if ( !taken.names.length && !taken.coins.length ) throw new Error(loc("Steal.Gone"));
    await reopenLine(actor, thiefId, target);
    announce(looter, source, taken, true);
    shown = takenText(taken);
    whisperStolen(looter, shown);
  } else {
    await caught(victim, looter, payload.total, dc);
  }
  // A merchant keeps its thefts in its sales log (2026-11-27): what was taken, by whom, or who was caught trying.
  if ( isMerchant(actor) ) {
    recordSale(actor, { kind: ok ? "theft" : "caught", who: looter.name, user: user.name, item: itemName }).catch(err => log.warn("sales log:", err.message));
  }
  return { ok, what: shown };
}

/**
 * A successful theft tells the thief what was taken, as a whisper to the thief's player(s) and the GM(s) only, never the table.
 * A GM already has the take announcement unless the world setting `announce` is off, so the GMs are added only then.
 */
function whisperStolen(looter, what) {
  const owners = game.users.filter(u => !u.isGM && looter.actor.testUserPermission(u, "OWNER")).map(u => u.id);
  const gms = (setting("announce") === "none") ? gmIds() : [];
  const whisper = [...new Set([...owners, ...gms])];
  if ( !whisper.length || !what ) return;
  ChatMessage.implementation.create({ content: `<p>${escape(loc("Steal.SuccessWhat", { what }))}</p>`, whisper,
    speaker: ChatMessage.implementation.getSpeaker({ token: looter }), flags: { [MODULE_ID]: { stolenWhat: true } } });
}

/** Failure: the victim notices — they become wary, the GM is warned, and, depending on the setting, they become hostile. */
async function caught(victim, thief, total, dc) {
  await victim.actor.setFlag(MODULE_ID, "alert", true);
  // 0.17.2 (DAS rules of 2026-10-27): the failed theft is seen and heard by everyone.
  await feedbackCard(thief, loc("Steal.CaughtCard", { thief: thief.name, victim: victim.name }), { kind: "refused", icon: "fa-solid fa-hand",
    sound: SOUNDS.failure, float: loc("Steal.FloatCaught") });
  if ( setting("theftHostile") ) await victim.update({ disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE });
  ChatMessage.implementation.create({
    content: `<p>${loc("Chat.Caught", { thief: thief.name, victim: victim.name, total, dc })}</p>`,
    whisper: gmIds(),
    speaker: ChatMessage.implementation.getSpeaker({ token: victim }),
    flags: { [MODULE_ID]: { caught: true } }
  });
}

/* ---- GM consent (« Accord du MJ » setting) ---- */

/** On the GM side: an Accept / Refuse window, refused by itself after one minute. Returns true if the GM accepts. */
function askApproval(text) {
  return new Promise(resolve => {
    let done = false;
    let timer = null;
    const finish = v => { if ( done ) return; done = true; clearTimeout(timer); resolve(v); };
    const dialog = new foundry.applications.api.DialogV2({
      classes: ["dlo-loot", "das-themed"],
      window: { title: loc("Steal.ApprovalTitle"), icon: "fa-solid fa-hand" },
      content: `<p>${escape(text)}</p>`,
      buttons: [
        { action: "yes", label: loc("Steal.ApprovalYes"), icon: "fa-solid fa-check", callback: () => true },
        { action: "no", label: loc("Steal.ApprovalNo"), icon: "fa-solid fa-xmark", default: true, callback: () => false }
      ],
      submit: result => finish(result === true)
    });
    dialog.addEventListener?.("close", () => finish(false));
    timer = setTimeout(() => { finish(false); dialog.close().catch(() => {}); }, APPROVAL_MS);
    foundry.audio.AudioHelper.play({ src: SOUNDS.discover, volume: 0.8, loop: false }, false)?.catch?.(() => {});
    dialog.render({ force: true });
  });
}

async function handleApproval(payload, { user }) {
  const source = checkSourceForApproval(payload, user);
  const thief = fromUuidSync(payload.looter, { strict: false });
  if ( user.isGM || (pickpocketMode(setting("pickpocket")) !== "approval") ) return { ok: true };
  // Still agreed (asked again before each roll, see `requestSteal`): no second window for the GM.
  if ( approved(thief.actor.id, source.doc.uuid) ) return { ok: true };
  const ok = await askApproval(loc("Steal.ApprovalAsk", { user: user.name, thief: thief.name, victim: source.doc.name }));
  if ( ok ) approvals.set(approvalKey(thief.actor.id, source.doc.uuid), Date.now() + APPROVAL_VALID_MS);
  return { ok };
}

/** The checks of a consent request: a living NPC, a character of the player, the setting not disabled (distance comes later). */
function checkSourceForApproval({ source: ref, looter: looterUuid }, user) {
  const thief = fromUuidSync(looterUuid, { strict: false });
  const victim = fromUuidSync(ref?.uuid, { strict: false });
  if ( !thief?.actor || (ref?.kind !== "pocket") || (victim?.documentName !== "Token") || !livingNPC(victim) ) {
    throw new Error(loc("Refus.Introuvable"));
  }
  if ( !thief.actor.testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
  if ( !user.isGM && (pickpocketMode(setting("pickpocket")) === "off") ) throw new Error(loc("Steal.Disabled"));
  return pocketSource(victim);
}

/** The player chooses « Voler »: the GM's consent if needed, then go there and open the pockets. */
async function startPickpocket(target, token, visit) {
  const source = pocketSource(target);
  if ( !game.user.isGM && (pickpocketMode(setting("pickpocket")) === "approval") ) {
    ui.notifications.info(loc("Steal.ApprovalWait"));
    const answer = await askGM(APPROVAL_QUERY, handleApproval, { source: sourceRef(source), looter: token.uuid }, { timeout: APPROVAL_MS + 15000 });
    if ( !answer ) return null;
    if ( !answer.ok ) return refuse(token, loc("Steal.ApprovalRefused"));
  }
  return visit(source, token);
}

/** Before opening the pockets window: the victim's treasure (coins, pockets) is rolled, as on their death. */
export function preparePocket(source) {
  return ensureRolled(source.doc);
}

/* ---- 0.21.0 (issue #5): an NPC steals from a character ---- */

/** A refusal of `npcSteal`: warning (never an error: scenarios count console errors). */
function npcRefusal(reason) {
  log.warn("npcSteal refused:", reason);
  ui.notifications.warn(reason);
  return { ok: null, reason };
}

/**
 * GM: an NPC tries to steal from a character. NPC Sleight of Hand as a secret roll (no roll message; the 3D dice on the GM side only), against the character's
 * passive Perception raised by the value and weight of the object (core/theft.mjs). Success: the object goes to the NPC marked stolen (the purse: a
 * handful, 1d4 × 10% of each coin), only the GM is told (the player too with the `npcTheftNotice` setting). Failure: card, floating
 * text above both tokens, ping and sound, for everyone. A single try per object and per thief; one line's weapon at a time.
 * Meant to be called also by a neighbouring module (an NPC AI): `allowCombat` for a theft in combat, `total` for a roll already made.
 * @param {{ thief: TokenDocument, victim: TokenDocument, itemId?: string, allowCombat?: boolean, total?: number, silent?: boolean }} options
 *   itemId: id of an object of the character, "coins" for the purse, "random" (default) for a random possible object.
 * @returns {Promise<{ ok: boolean|null, itemId?: string, dc?: number, total?: number, what?: string[], reason?: string }>}
 */
export async function npcSteal({ thief, victim, itemId="random", allowCombat=false, total=null }={}) {
  if ( !game.user.isGM ) return npcRefusal(loc("Refus.MJSeul"));
  if ( !thief?.actor || !victim?.actor || !livingNPC(thief) || !livingPC(victim) ) return npcRefusal(loc("Refus.Introuvable"));
  if ( !allowCombat && game.combat?.started ) return npcRefusal(loc("Steal.InCombat"));
  const source = victimSource(victim);
  if ( source.distance(thief) > sceneSetting("reach", thief.parent) ) return npcRefusal(loc("Refus.Loin"));
  const actor = victim.actor;
  const view = victimView(actor, thief.actor.id);
  const all = [...(view.purse ? [view.purse] : []), ...view.entries];
  if ( itemId === "random" ) itemId = pickRandom(all);
  if ( !itemId ) return npcRefusal(loc("Steal.NothingLeft"));
  const entry = all.find(e => e.id === itemId);
  if ( !entry ) return npcRefusal(loc("Refus.Introuvable"));
  if ( !entry.possible ) return npcRefusal(loc("Steal.Impossible"));
  if ( entry.tried ) return npcRefusal(loc("Steal.AlreadyTriedNpc"));

  let handful = null;
  if ( itemId === "coins" ) {
    const percent = 10 * (await new Roll("1d4").evaluate({ allowInteractive: false })).total;
    handful = purseHandful(actor.system.currency, percent);
    // Only a few coins: the handful takes one of the first kind present.
    if ( !Object.keys(handful).length ) {
      const first = coinsOf(actor.system.currency)[0];
      if ( first ) handful = { [first.key]: 1 };
    }
  }
  const dc = victimDC(actor, itemId, handful);
  if ( dc === null ) return npcRefusal(loc("Steal.Impossible"));

  if ( total === null ) {
    // Secret roll without a message (a « MJ seul » roll still shows to players, masked): the total goes into the GM's report.
    const rolls = await thief.actor.rollSkill({ skill: "slt" }, { configure: false }, { create: false });
    total = rolls?.[0]?.total;
    if ( total === undefined ) return { ok: null, reason: "no roll" };
    // DAS rule: the verdict waits for the 3D dice to end, which roll on the GM side only.
    await showDiceLocally(rolls[0]);
  }
  total = Number(total);
  const thiefId = thief.actor.id;
  await actor.setFlag(MODULE_ID, `tried.${thiefId}`, [...triedBy(actor, thiefId), itemId]);
  const ok = total >= dc;
  const speaker = ChatMessage.implementation.getSpeaker({ token: thief });
  if ( !ok ) {
    await feedbackCard(thief, loc("Steal.NpcCaughtCard", { thief: thief.name, victim: victim.name }), { kind: "refused", icon: "fa-solid fa-hand",
      sound: SOUNDS.failure, float: loc("Steal.FloatCaught"), ping: true,
      also: [{ token: victim, text: loc("Steal.FloatNoticed"), kind: "prompt" }] });
    ChatMessage.implementation.create({ whisper: gmIds(), speaker, flags: { [MODULE_ID]: { caught: true } },
      content: `<p>${escape(loc("Chat.NpcCaught", { thief: thief.name, victim: victim.name, what: entry.id === "coins" ? loc("Steal.Purse") : entry.name, total, dc }))}</p>` });
    return { ok, itemId, dc, total, what: [] };
  }

  let what;
  if ( itemId === "coins" ) {
    const moved = await moveCoins(actor, thief.actor, handful);
    what = moved.map(c => `${c.value} ${CONFIG.DND5E.currencies[c.key]?.abbreviation ?? c.key}`);
  } else {
    const stolen = stolenFlag({ from: victim.name, fromUuid: actor.uuid, place: victim.parent?.name, time: game.time.worldTime });
    const target = actor.items.get(itemId);
    what = (await transfer(actor, thief.actor, { itemIds: [itemId], stolen, ...stolenShare(target) })).names;
    await reopenLine(actor, thiefId, target);
  }
  // Success: discreet. Only the GM hears the coins and reads the report; the player only learns of it with the setting.
  landingSound("coins");
  ChatMessage.implementation.create({ whisper: gmIds(), speaker, flags: { [MODULE_ID]: { npcStole: true } },
    content: `<p>${escape(loc("Chat.NpcStole", { thief: thief.name, victim: victim.name, what: what.join(", "), total, dc }))}</p>` });
  if ( setting("npcTheftNotice") ) {
    const owners = game.users.filter(u => !u.isGM && actor.testUserPermission(u, "OWNER")).map(u => u.id);
    if ( owners.length ) ChatMessage.implementation.create({ whisper: [...owners, ...gmIds()],
      speaker: ChatMessage.implementation.getSpeaker({ token: victim }),
      content: `<p><i class="fa-solid fa-hand"></i> ${escape(loc("Steal.NoticeVictim", { what: what.join(", ") }))}</p>` });
  }
  return { ok, itemId, dc, total, what };
}

/** GM: go there with the NPC if it is too far, then open the character's pockets (GM's window, exact DCs). */
export async function visitVictim(victim, thief) {
  const source = victimSource(victim);
  if ( canApproach() && (source.distance(thief) > sceneSetting("reach", thief.parent)) ) await approachSource(source, thief);
  return NpcStealWindow.show(source, thief, (src, npc, itemId) => npcSteal({ thief: npc, victim: src.doc, itemId }));
}

export function registerTheft() {
  CONFIG.queries[STEAL_QUERY] = handleSteal;
  CONFIG.queries[APPROVAL_QUERY] = handleApproval;
}

/**
 * The context menu (the engine's menu, `tokenMenu` hook):
 *  - player: « Voler » on a living NPC one does not own, for the character in hand — user decision of 2026-10-06: the
 *    theft leaves Alt + click, Alt being the highlight key (§3.12) and the engine's click-attack advantage key. `visit`: go
 *    there first if too far, then open the pockets (runtime/open.mjs);
 *  - GM (0.21.0): « Voler à … » on a character, when the token in hand is a living NPC.
 * In combat, the entry stays visible with its reason (issue #5: a player did not find it); setting disabled: no player entry.
 */
export function registerTheftMenu(visit) {
  route(TOKEN_MENU_HOOK, "menu: Pickpocket", (entries, { token, target }) => {
    if ( !token?.actor || !target || (target === token) ) return;
    const inCombat = !!game.combat?.started;
    // GM: their NPC steals from a character.
    if ( game.user.isGM && (token.actor.type === "npc") && livingNPC(token) && livingPC(target) ) {
      const label = loc("Steal.MenuNpc", { name: target.name });
      if ( inCombat ) entries.push({ icon: "fa-solid fa-hand", label: loc("Steal.MenuCombat", { label }), run: () => refuse(token, loc("Steal.InCombat")) });
      else entries.push({ icon: "fa-solid fa-hand", label, run: () => visitVictim(target, token) });
      return;
    }
    if ( !livingNPC(target) || target.isOwner ) return;
    // Never a summoned creature (familiar, summon): dnd5e marks it with the item that called it (`flags.dnd5e.summon.origin`,
    // documents/activity/summon.mjs:145) — 0.14.1, session feedback: « Voler » was offered on a player's familiar.
    if ( target.actor?.getFlag("dnd5e", "summon.origin") ) return;
    const state = stealMenuState({ mode: setting("pickpocket"), inCombat });
    if ( state === "hidden" ) return;
    if ( state === "combat" ) {
      entries.push({ icon: "fa-solid fa-hand", label: loc("Steal.MenuCombat", { label: loc("Steal.Menu") }), run: () => refuse(token, loc("Steal.InCombat")) });
      return;
    }
    entries.push({ icon: "fa-solid fa-hand", label: loc("Steal.Menu"), run: () => startPickpocket(target, token, visit) });
  });
}
