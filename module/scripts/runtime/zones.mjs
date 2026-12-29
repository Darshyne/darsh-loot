/**
 * What clicking a "DAS · …" interactive area does (SPEC §3.12), on the clicker's side: run a macro,
 * go to a scene, open a document. Taken from `coc7-dialogues` (scripts/macro-behavior.js, scene-behavior.js,
 * document-behavior.js); the read permission of a document goes here through a query to the active GM (`User#query`, like
 * our other writes) instead of the `coc7-dialogues` socket.
 */
import { MODULE_ID, loc, log, sceneSetting } from "../shared.mjs";
import { askGM } from "./take.mjs";
import { MACRO_ZONE, SCENE_ZONE, DOCUMENT_ZONE, MECHANISM_ZONE, registerZoneBehaviors } from "../adapter/zone-behaviors.mjs";
import { playForAll, SOUNDS } from "./feedback.mjs";
import { actuate } from "./mechanisms.mjs";
import { regionDistance } from "../adapter/dnd5e.mjs";
import { behaviorConcealed } from "../adapter/hidden.mjs";

const GRANT_QUERY = `${MODULE_ID}.grantDocument`;

/**
 * The click on an area, for the acting token (null: no character, an area with no reach required).
 * @param {RegionBehavior} behavior
 * @param {TokenDocument|null} looter
 */
export async function runZone(behavior, looter=null) {
  try {
    if ( behavior.type === MACRO_ZONE ) return await runMacro(behavior, looter);
    if ( behavior.type === SCENE_ZONE ) return await goToScene(behavior);
    if ( behavior.type === DOCUMENT_ZONE ) return await openDocument(behavior, looter);
    if ( behavior.type === MECHANISM_ZONE ) return await actuate(behavior.region, looter);
  } catch(err) {
    log.warn(`zone ${behavior.uuid}:`, err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
  }
  return null;
}

/* -------------------------------------------- */
/*  Macro on click                              */
/* -------------------------------------------- */

/**
 * Runs the area's macro **without requiring rights on it** (`Macro#execute` refuses without Limited permission): what
 * the core does is redone (client/documents/macro.mjs, `#executeScript` / `#executeChat`). The macro is chosen by the GM in
 * the area; it writes with the player's rights, this workaround gives no extra ones.
 */
async function runMacro(behavior, looter) {
  const macro = behavior.system.macro ? await fromUuid(behavior.system.macro) : null;
  if ( macro?.documentName !== "Macro" ) return ui.notifications.warn(loc("Zone.NoMacro"));
  // DAS rule (2026-11-05): every action has sound feedback.
  playForAll(SOUNDS.use, 0.6);
  return executeMacro(macro, looter, { behavior, region: behavior.region, looter });
}

/**
 * Runs a macro on this user's side, without requiring rights on it (see above); `scope` is passed as is. Also used by the
 * mechanisms (runtime/mechanisms.mjs).
 */
export async function executeMacro(macro, looter, scope={}) {
  const ChatMessage = foundry.documents.ChatMessage.implementation;
  const speaker = looter ? ChatMessage.getSpeaker({ token: looter }) : ChatMessage.getSpeaker();
  if ( macro.type === "chat" ) return ui.chat.processMessage(macro.command, { speaker });
  const token = looter?.object ?? (canvas.ready ? canvas.tokens.get(speaker.token) : null) ?? null;
  const actor = token?.actor ?? game.actors.get(speaker.actor) ?? null;
  const fn = new foundry.utils.AsyncFunction("speaker", "actor", "token", "character", "scope", `{${macro.command}\n}`);
  return fn.call(macro, speaker, actor, token, game.user.character, scope);
}

/* -------------------------------------------- */
/*  To a scene                                  */
/* -------------------------------------------- */

async function goToScene(behavior) {
  const scene = behavior.system.targetScene ? await fromUuid(behavior.system.targetScene) : null;
  if ( scene?.documentName !== "Scene" ) return ui.notifications.warn(loc("Zone.NoScene"));
  playForAll(SOUNDS.use, 0.6);
  if ( behavior.system.activateForAll && game.user.isGM ) return scene.activate();
  if ( scene.isView ) return null;
  return scene.view();
}

/* -------------------------------------------- */
/*  Open a document                             */
/* -------------------------------------------- */

const isJournalTarget = doc => ["JournalEntry", "JournalEntryPage"].includes(doc?.documentName);

function canRead(doc) {
  if ( !doc ) return false;
  if ( doc.documentName === "JournalEntryPage" ) {
    return doc.parent.testUserPermission(game.user, "OBSERVER") && doc.testUserPermission(game.user, "OBSERVER");
  }
  return doc.testUserPermission(game.user, "OBSERVER");
}

function show(doc) {
  if ( doc.documentName === "JournalEntryPage" ) return doc.parent.sheet.render(true, { pageId: doc.id });
  return doc.sheet.render(true);
}

/** Wait until the document, just shared, arrives on this client. */
async function waitForDocument(uuid, tries=20) {
  for ( let i = 0; i < tries; i++ ) {
    const doc = await fromUuid(uuid);
    if ( doc && canRead(doc) ) return doc;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  return null;
}

async function openDocument(behavior, looter) {
  const uuid = behavior.system.document;
  if ( !uuid ) return ui.notifications.warn(loc("Zone.NoDocument"));
  let doc = await fromUuid(uuid);
  if ( doc && !isJournalTarget(doc) ) return ui.notifications.warn(loc("Zone.NoDocument"));
  if ( !canRead(doc) ) {
    // A player does not even receive a journal they have no rights to: the GM grants it, if the area allows.
    if ( !behavior.system.grant || game.user.isGM ) return ui.notifications.warn(loc("Zone.NoPermission"));
    const ok = await askGM(GRANT_QUERY, handleGrant, { behavior: behavior.uuid, looter: looter?.uuid ?? null });
    if ( !ok ) return null;
    doc = await waitForDocument(uuid);
    if ( !doc ) return ui.notifications.warn(loc("Zone.GrantFailed"));
  }
  playForAll(SOUNDS.page, 0.6);
  return show(doc);
}

/**
 * On the GM side: grant Observer on **the area's** document (never a document chosen by the player) to the player
 * clicking, after the checks (area allowed, within reach if it requires it). Never lowers a higher right.
 */
async function handleGrant({ behavior: behaviorUuid, looter: looterUuid }, { user }) {
  const behavior = fromUuidSync(behaviorUuid, { strict: false });
  if ( (behavior?.type !== DOCUMENT_ZONE) || behavior.disabled || !behavior.system.grant ) throw new Error(loc("Refus.Introuvable"));
  if ( (behavior.parent?.hidden || behaviorConcealed(behavior)) && !user.isGM ) throw new Error(loc("Refus.Introuvable"));
  if ( behavior.system.reach && !user.isGM ) {
    const looter = looterUuid ? fromUuidSync(looterUuid, { strict: false }) : null;
    if ( !looter?.actor?.testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
    if ( regionDistance(looter, behavior.region) > sceneSetting("reach", looter.parent) ) throw new Error(loc("Refus.Loin"));
  }
  const doc = await fromUuid(behavior.system.document ?? "");
  if ( !isJournalTarget(doc) ) throw new Error(loc("Zone.NoDocument"));
  const { OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const journal = (doc.documentName === "JournalEntryPage") ? doc.parent : doc;
  if ( !journal.testUserPermission(user, "OBSERVER") ) await journal.update({ [`ownership.${user.id}`]: OBSERVER });
  // A page inherits from the journal, unless it has its own, lower, rights.
  if ( (doc !== journal) && !doc.testUserPermission(user, "OBSERVER") ) await doc.update({ [`ownership.${user.id}`]: OBSERVER });
  return true;
}

export function registerZonesInit() {
  registerZoneBehaviors();
  CONFIG.queries[GRANT_QUERY] = handleGrant;
}
