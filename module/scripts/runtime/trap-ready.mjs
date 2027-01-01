/**
 * What a trap plays when it goes off, and what the GM is told when there is nothing to play (TRP-111, TRP-112):
 * - the activity: the one named, else, among those of the actor's first item that has any, the band of the targets' level;
 * - an actor of a compendium is played by its one world copy (adapter/trap-actor.mjs), made by the active GM's client only;
 * - no trap chosen, actor gone, no activity: the trap goes off all the same (stopped, found, spent), nothing is rolled, and the
 *   GMs are told why in a notification (never a message, even whispered: every client receives it, and it names the trap).
 */
import { MODULE_ID, loc, log, sentence } from "../shared.mjs";
import { askGM } from "./take.mjs";
import { tellGMs } from "./feedback.mjs";
import { worldCopyOf, makeWorldCopy, canPlay, playedActor } from "../adapter/trap-actor.mjs";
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
async function handleCopy({ uuid, toPlace=false }, { user }) {
  if ( !user.isGM ) throw new Error(loc("TrapCreate.GmOnly"));
  const actor = await actorOf(uuid);
  if ( !actor?.pack || (!toPlace && !canPlay(actor)) ) throw new Error(loc("TrapReady.gone"));
  return { uuid: (await makeWorldCopy(actor)).uuid };
}

/** The actor that plays: a world actor as it is, a compendium one through its copy (dnd5e uses nothing from a compendium). */
async function playable(uuid) {
  const actor = await playedActor(uuid);   // the trap window shows this one's values (TRP-180)
  if ( !actor?.pack || !canPlay(actor) ) return actor;   // nothing to play: said so (« empty »), not copied
  const made = await askGM(COPY_QUERY, handleCopy, { uuid });
  return made ? actorOf(made.uuid) : null;
}

/**
 * TRP-142: the world actor whose token is placed for this trap — itself, or its one world copy, even with nothing to play (the GM may
 * place a trap they narrate).
 */
export async function placeableActor(uuid) {
  if ( !uuid?.startsWith("Compendium.") ) return actorOf(uuid);
  const copy = await worldCopyOf(uuid);
  if ( copy ) return copy;
  const made = await askGM(COPY_QUERY, handleCopy, { uuid, toPlace: true });
  return made ? actorOf(made.uuid) : null;
}

/** TRP-204: the actor a drop would place, as it is now: nothing is made, a compendium trap not copied yet is its compendium's. */
export const actorToPlace = async uuid => ((uuid?.startsWith("Compendium.") ? await worldCopyOf(uuid) : null) ?? actorOf(uuid));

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

/** Tell the GMs, and them alone, that this trap went off with nothing to launch, and why (TRP-111). */
export function tellNothingToPlay(h, reason) {
  log.info(`trap ${h.name || h.uuid}: nothing to play (${reason})`);
  if ( (Date.now() - (told.get(h.uuid) ?? 0)) < TOLD_DELAY_MS ) return;
  told.set(h.uuid, Date.now());
  const name = h.name || loc(h.wall ? "TrappedTrap.ThisDoor" : (h.kind === "container") ? "TrappedTrap.ThisContainer" : "TrapZone.ThisTrap");
  tellGMs(`${sentence(loc("TrapReady.Title", { name }))} ${loc(REASONS[reason])}`, { permanent: true, group: "trapReady", key: h.uuid });
}

export function registerTrapReady() {
  CONFIG.queries[COPY_QUERY] = handleCopy;
}
