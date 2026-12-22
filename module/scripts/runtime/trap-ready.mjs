/**
 * What a trap plays when it goes off, and what the GM is told when there is nothing to play (TRP-111, TRP-112):
 * - the activity: the one named, else, among those of the actor's first item that has any, the band of the targets' level;
 * - an actor of a compendium is played by its one world copy (adapter/trap-actor.mjs), made by the active GM's client only;
 * - no trap chosen, actor gone, no activity: a private message to the GMs with the reason and a button to the trap's settings.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { askGM } from "./take.mjs";
import { openTrapEditor } from "./trap-editor.mjs";
import { worldCopyOf, makeWorldCopy, canPlay } from "../adapter/trap-actor.mjs";
import { trapLevelOf } from "../adapter/dnd5e.mjs";
import { pickTier, targetsLevel } from "../core/traps.mjs";

const COPY_QUERY = `${MODULE_ID}.trapActorCopy`;

/** The same trap is not reported again before this delay (ms): a whole party may walk over it. */
const TOLD_DELAY_MS = 30000;
const told = new Map();

const REASONS = { none: "TrapReady.none", gone: "TrapReady.gone", empty: "TrapReady.empty" };

async function actorOf(uuid) {
  try { return await fromUuid(uuid); }
  catch(err) { log.info(`trap actor ${uuid}: not found (${err.message})`); return null; }
}

/** At the active GM: the world copy of this compendium trap actor. */
async function handleCopy({ uuid }, { user }) {
  if ( !user.isGM ) throw new Error(loc("TrapCreate.GmOnly"));
  const actor = await actorOf(uuid);
  if ( !actor?.pack || !canPlay(actor) ) throw new Error(loc("TrapReady.gone"));
  return { uuid: (await makeWorldCopy(actor)).uuid };
}

/** The actor that plays: a world actor as it is, a compendium one through its copy (dnd5e uses nothing from a compendium). */
async function playable(uuid) {
  if ( !uuid.startsWith("Compendium.") ) return actorOf(uuid);
  const copy = worldCopyOf(uuid);   // first: its compendium may be gone since (module turned off)
  if ( copy ) return copy;
  const actor = await actorOf(uuid);
  if ( !canPlay(actor) ) return actor;   // nothing to play: said so (« empty »), not copied
  const made = await askGM(COPY_QUERY, handleCopy, { uuid });
  return made ? actorOf(made.uuid) : null;
}

/**
 * The activity this trap plays on these targets, or why there is none.
 * @returns {Promise<{ activity: Activity|null, reason: "none"|"gone"|"empty"|null }>}
 */
export async function trapActivity(h, targets=[]) {
  if ( !h.trap.actor ) return { activity: null, reason: "none" };
  const actor = await playable(h.trap.actor);
  if ( !actor ) return { activity: null, reason: "gone" };
  const id = h.trap.activity;
  for ( const item of actor.items ) {
    const activities = item.system.activities;
    if ( !activities?.size ) continue;
    if ( id ) { const found = activities.get(id); if ( found ) return { activity: found, reason: null }; continue; }
    const level = targetsLevel(targets.filter(t => t.actor).map(t => trapLevelOf(t.actor)));
    const tier = pickTier(activities.contents.map(a => ({ id: a.id, name: a.name })), level);
    return { activity: activities.get(tier) ?? activities.contents[0], reason: null };
  }
  return { activity: null, reason: "empty" };
}

/** Has this trap something to play? If not, the GMs are told why (TRP-111) and nothing must go off. */
export async function readyToPlay(h, targets=[]) {
  const { activity, reason } = await trapActivity(h, targets);
  if ( !activity ) await tellNothingToPlay(h, reason);
  return !!activity;
}

/** Tell the GMs, privately, that this trap had nothing to play and why (TRP-111). */
export async function tellNothingToPlay(h, reason) {
  log.info(`trap ${h.name || h.uuid}: nothing to play (${reason})`);
  if ( (Date.now() - (told.get(h.uuid) ?? 0)) < TOLD_DELAY_MS ) return;
  told.set(h.uuid, Date.now());
  const escape = foundry.utils.escapeHTML;
  const name = h.name || loc(h.wall ? "TrappedTrap.ThisDoor" : (h.kind === "container") ? "TrappedTrap.ThisContainer" : "TrapZone.ThisTrap");
  await ChatMessage.implementation.create({
    whisper: game.users.filter(u => u.isGM).map(u => u.id),
    content: `<div class="dlo-loot"><p><strong>${escape(loc("TrapReady.Title", { name }))}</strong></p><p>${escape(loc(REASONS[reason]))}</p>
      <button type="button" class="dlo-trap-open"><i class="fa-solid fa-gear" inert></i> ${escape(loc("TrapMenu.Configure"))}</button></div>`,
    flags: { [MODULE_ID]: { trapSettings: h.uuid } }
  });
}

/** The message's button, at a GM's: the trap's window. */
function onRenderMessage(message, html) {
  const uuid = message.getFlag?.(MODULE_ID, "trapSettings");
  const button = uuid && html.querySelector?.("button.dlo-trap-open");
  if ( !button ) return;
  button.addEventListener("click", () => {
    const doc = fromUuidSync(uuid, { strict: false });
    if ( doc ) openTrapEditor(doc);
    else ui.notifications.warn(loc("Refus.Introuvable"));
  });
}

export function registerTrapReady() {
  CONFIG.queries[COPY_QUERY] = handleCopy;
  route("renderChatMessageHTML", "trap: settings button", onRenderMessage);
}
