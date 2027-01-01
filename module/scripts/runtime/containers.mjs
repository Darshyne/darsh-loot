/**
 * Containers (SPEC §3.2): the chest (Group actor) of each « Conteneur » behaviour, its roll on first
 * opening, and unlocking (key, lockpicking with thieves' tools, or the GM). All writing is done on the GM side.
 */
import { MODULE_ID, loc, log, setting } from "../shared.mjs";
import { route } from "./router.mjs";
import { askGM, checkAccess, sourceRef } from "./take.mjs";
import { CONTAINER_TYPE, registerContainerBehavior, containerSounds } from "../adapter/container-behavior.mjs";
import { keyItem } from "../adapter/dnd5e.mjs";
import { resolveSource, containerSource } from "../adapter/sources.mjs";
import { rollContainer } from "../adapter/treasure.mjs";
import { trapGate } from "./traps.mjs";
import { trapPlaying } from "./trap-playing.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { springAfterLock, freeTrapGate } from "./free-trap.mjs";
import { looterActor, freeSource, freeConcealed } from "../adapter/free-mode.mjs";
import { feedbackCard, playForAll, SOUNDS, tellStaysClosed } from "./feedback.mjs";
import { waitForDice, newRollMessage } from "../adapter/dice.mjs";
import { createContainerFromToken, fillFromActor } from "../adapter/drop.mjs";
import { TOKEN_MENU_HOOK } from "../adapter/engine.mjs";

const ROLL_QUERY = `${MODULE_ID}.containerRoll`;
const UNLOCK_QUERY = `${MODULE_ID}.unlock`;
const FOLDER_FLAG = "containers";

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/* -------------------------------------------- */
/*  The chest: a Group actor                    */
/* -------------------------------------------- */

/**
 * The « Butin — conteneurs » actor folder, created if needed — only once even if several chests are born
 * together (three regions created at once had produced two folders).
 */
let folderPending = null;
function storeFolder() {
  const found = game.folders.find(f => (f.type === "Actor") && f.getFlag(MODULE_ID, FOLDER_FLAG));
  if ( found ) return Promise.resolve(found);
  folderPending ??= Folder.implementation.create({ name: loc("Container.Folder"), type: "Actor", color: "#6b5634",
    flags: { [MODULE_ID]: { [FOLDER_FLAG]: true } } }).finally(() => { folderPending = null; });
  return folderPending;
}

/**
 * The state of this container's store (lot 0, audit of 2026-11-26, defect 20) — readable on every client:
 *  - `none`: no store yet; `ok`: its own store;
 *  - `missing`: it names an actor that does not exist (deleted by hand, or the container came from an adventure or a compendium
 *    without its actor) — the window used to open empty and every take was refused « not found », without a word;
 *  - `shared`: the actor is the store of **another** container that still uses it (a duplicated scene: both copies emptied the
 *    same chest);
 *  - `adopt`: the actor was made for a container that no longer exists (the scene was moved or re-imported: new UUIDs).
 */
export function storeState(behavior) {
  const uuid = behavior.system.actor;
  if ( !uuid ) return "none";
  const actor = fromUuidSync(uuid, { strict: false });
  if ( !actor ) return "missing";
  const madeFor = actor.getFlag(MODULE_ID, "containerOf");
  if ( !madeFor || (madeFor === behavior.uuid) ) return "ok";
  const first = fromUuidSync(madeFor, { strict: false });
  return (first?.system?.actor === uuid) ? "shared" : "adopt";
}

/**
 * On the GM side: the actor of this behaviour's chest, created if missing — and repaired when it is missing or shared (see
 * `storeState`), with a message to the GMs.
 */
export function ensureStore(behavior) {
  const state = storeState(behavior);
  if ( state === "ok" ) return Promise.resolve(fromUuidSync(behavior.system.actor, { strict: false }));
  // A single chest per behaviour, even if the creation hook and a direct call arrive together.
  if ( !pendingStores.has(behavior.uuid) ) {
    pendingStores.set(behavior.uuid, repairStore(behavior, state).finally(() => pendingStores.delete(behavior.uuid)));
  }
  return pendingStores.get(behavior.uuid);
}

const pendingStores = new Map();

async function repairStore(behavior, state) {
  if ( state === "none" ) return createStore(behavior);
  const shared = (state === "missing") ? null : fromUuidSync(behavior.system.actor, { strict: false });
  if ( state === "adopt" ) {
    await shared.setFlag(MODULE_ID, "containerOf", behavior.uuid);
    return shared;
  }
  const actor = await createStore(behavior);
  // The copy of a duplicated scene starts with what the chest held when it is first opened.
  if ( shared ) await fillFromActor(actor, shared);
  const names = { name: behavior.system.displayName || behavior.region?.name || "?", scene: behavior.parent?.parent?.name ?? "?" };
  log.warn(`container store ${state}: a new one was created for`, names.name, "on", names.scene);
  await ChatMessage.implementation.create({
    whisper: game.users.filter(u => u.isGM).map(u => u.id), flags: { [MODULE_ID]: { storeRepair: state } },
    content: `<p><i class="fa-solid fa-box-open"></i> ${foundry.utils.escapeHTML(loc(shared ? "Container.StoreShared" : "Container.StoreMissing", names))}</p>`
  });
  return actor;
}

async function createStore(behavior) {
  const folder = await storeFolder();
  const actor = await Actor.implementation.create({
    name: loc("Container.ActorName", { name: behavior.system.displayName || behavior.region?.name || "?" }),
    type: "group",
    img: "icons/containers/chest/chest-reinforced-steel-oak-tan.webp",
    folder: folder.id,
    // No ownership: the chest does not show in the players' actor bar. The loot window reads its
    // contents (actors are all sent to the clients) and every taking goes through the GM.
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    flags: { [MODULE_ID]: { containerOf: behavior.uuid } }
  });
  await behavior.update({ "system.actor": actor.uuid });
  return actor;
}

/** On the GM side: chest created and contents rolled (once), if the container is open. */
async function prepare(behavior) {
  const actor = await ensureStore(behavior);
  if ( !behavior.system.rolled && !behavior.system.locked ) {
    const result = await rollContainer(behavior, actor);
    log.info(`contents of ${behavior.system.displayName}:`, result);
  }
  return actor;
}

const pending = new Map();

async function handleRoll({ behavior: uuid }, { user=null }={}) {
  const behavior = fromUuidSync(uuid, { strict: false });
  if ( behavior?.type !== CONTAINER_TYPE ) return null;
  // From a player: like ensureContainer — not a locked chest already there, and a creature of theirs on the scene.
  const scene = behavior.parent?.parent ?? null;
  // A locked chest that is already there has nothing to prepare — unless its store needs a repair (`storeState`).
  const sound = ["ok"].includes(storeState(behavior));
  // Lot 6 (review 2): in free mode the player has no token there; the same check as the other free queries, nothing hidden.
  const mine = () => !!scene?.tokens.some(t => t.actor?.testUserPermission(user, "OWNER"))
    || (freeSource(containerSource(behavior), user) && !freeConcealed(containerSource(behavior)));
  if ( user && !user.isSelf && !user.isGM && ((sound && behavior.system.locked) || !mine()) ) {
    log.warn(`container roll query from ${user.name} refused`);
    return null;
  }
  if ( !pending.has(uuid) ) pending.set(uuid, prepare(behavior).finally(() => pending.delete(uuid)));
  await pending.get(uuid);
  return true;
}

/** Before opening the window: the chest exists and, if not locked, its contents are rolled. Never throws. */
export async function ensureContainer(behavior) {
  // Lot 0 (defect 20): a store that is missing or shared is repaired by the GM client before the window opens.
  if ( (storeState(behavior) === "ok") && (behavior.system.rolled || behavior.system.locked) ) return;
  const gm = game.users.activeGM;
  if ( !gm ) return;
  try {
    if ( gm.isSelf ) await handleRoll({ behavior: behavior.uuid });
    else await gm.query(ROLL_QUERY, { behavior: behavior.uuid }, { timeout: 15000 });
  } catch(err) {
    log.warn("could not prepare the container:", err.message);
  }
}

/* -------------------------------------------- */
/*  Lock                                        */
/* -------------------------------------------- */

/**
 * Try to open a lock. Key or GM: directly. Lockpicking: the player rolls their thieves' tools check
 * themselves (visible dice, without dialog), the GM compares with the DC. A failure costs nothing more than another try.
 */
export async function requestUnlock(source, looter, method) {
  const payload = { source: sourceRef(source), looter: looter?.uuid ?? null, method };
  // 0.16.0: a chest with a spotted trap, set to go off on a failed lockpick or on opening: ask first.
  // Lot 6: a character with no token (free mode) cannot disarm from here — open anyway, or give up.
  const gate = (looter instanceof Actor) ? (doc, _l, moments) => freeTrapGate(doc, moments) : trapGate;
  if ( (method !== "gm") && !game.user.isGM && !(await gate(source.doc, looter, (method === "pick") ? ["pick", "open"] : ["open"])) ) return null;
  if ( method === "pick" ) {
    // 0.17.2 (DAS rules of 2026-10-27): the verdict only arrives after the 3D dice have ended.
    const known = new Set(game.messages.keys());
    const rolls = await looterActor(looter).rollToolCheck({ tool: "thief", target: source.doc.system.dc }, { configure: false });
    const total = rolls?.[0]?.total;
    if ( total === undefined ) return null;
    await waitForDice(newRollMessage(known));
    payload.total = total;
  }
  const result = await askGM(UNLOCK_QUERY, handleUnlock, payload);
  if ( result?.ok === false ) ui.notifications.info(loc("Lock.Failed"));
  else if ( result?.fired === "pending" ) ui.notifications.info(loc("FreeMode.TrapWait"));
  else if ( result?.fired || result?.playing ) tellStaysClosed(source.name, result);
  return result;
}

async function handleUnlock(payload, { user }) {
  // The GM opens without character or reach; the other methods go through the common checks.
  const { source, looter } = ((payload.method === "gm") && user.isGM)
    ? { source: resolveSource(payload.source), looter: null }
    : checkAccess(payload, user, { free: true });
  const behavior = source?.doc;
  if ( behavior?.type !== CONTAINER_TYPE ) throw new Error(loc("Refus.Introuvable"));
  if ( !behavior.system.locked ) return { ok: true };
  let ok = false;
  if ( payload.method === "gm" ) ok = user.isGM;
  else if ( payload.method === "key" ) ok = !!keyItem(looterActor(looter), behavior.system.key);
  else if ( payload.method === "pick" ) ok = Number(payload.total) >= behavior.system.dc;
  // 0.16.0: trapped chest — the resisting lock (failed lockpick) or the opening lid set off the trap, if it is
  // set for that moment.
  if ( !ok ) {
    await unlockFeedback(looter, source, payload.method, false);
    if ( (payload.method === "pick") && looter ) await springAfterLock(behavior, looter, "pick");
    return { ok: false };
  }
  await unlockFeedback(looter, source, payload.method, true);
  // TRP-113: the trap first — if it goes off, the chest is unlocked but its lid stays closed (runtime/open.mjs closes the windows).
  // The same when it went off a moment ago (a failed pick, another character on the same lock) and is still being played.
  const fired = looter ? await springAfterLock(behavior, looter, "open") : false;
  const playing = !fired && trapPlaying(trapHandle(behavior));
  await behavior.update({ "system.locked": false }, (fired || playing) ? { dloTrapSprung: true } : {});
  await prepare(behavior);
  return { ok: true, fired, playing };
}

/**
 * 0.17.2 (DAS rules of 2026-10-27): on the active GM's side, the outcome of a lock is seen and heard by everyone — public card, floating
 * text above the token, lock sound (runtime/feedback.mjs). A GM opening it themselves: the sound only.
 */
async function unlockFeedback(looter, source, method, ok) {
  // 2026-10-28: the chest's sound set (that of the doors), otherwise the core's metal lock.
  const set = containerSounds(source.doc);
  const success = set?.unlock ?? SOUNDS.success, failure = set?.test ?? SOUNDS.failure;
  if ( !looter ) { if ( ok ) playForAll(success); return; }
  const names = { name: looter.name, source: source.name };
  if ( !ok ) {
    await feedbackCard(looter, loc("Lock.PickFailCard", names), { kind: "refused", icon: "fa-solid fa-lock", sound: failure,
      float: loc("Lock.FloatFailed") });
    return;
  }
  const text = (method === "key")
    ? loc("Lock.KeyCard", { ...names, key: keyItem(looterActor(looter), source.doc.system.key)?.name ?? "" })
    : loc("Lock.PickedCard", names);
  await feedbackCard(looter, text, { kind: "gain", icon: "fa-solid fa-lock-open", sound: success, float: loc("Lock.FloatUnlocked") });
}

/* -------------------------------------------- */
/*  Lifecycle                                   */
/* -------------------------------------------- */

/**
 * A deleted container takes its chest with it (only the actor created for it) — 0.15.6: only if the world setting
 * `deleteStores` asks for it (disabled by default, user decision: deleting an actor in cascade is risky; the chest
 * then stays in « Butin — conteneurs », for the GM to remove).
 */
async function onDeleteBehavior(behavior, options) {
  if ( (behavior.type !== CONTAINER_TYPE) || options?.dloTrapDelete || !isActiveGM() || !behavior.system.actor || !setting("deleteStores") ) return;
  const actor = fromUuidSync(behavior.system.actor, { strict: false });
  if ( actor?.getFlag(MODULE_ID, "containerOf") === behavior.uuid ) await actor.delete();
}

/** A container created by the GM receives its chest right away (the GM can fill it before the game). */
async function onCreateBehavior(behavior) {
  if ( (behavior.type !== CONTAINER_TYPE) || !isActiveGM() || behavior.system.actor ) return;
  await ensureStore(behavior);
}

/* -------------------------------------------- */
/*  A Group token becomes a container           */
/* -------------------------------------------- */

/**
 * 2026-10-28 (user request): the GM converts a Group actor token placed on the map into a container — tile with its
 * image, « Conteneur » region, chest that receives a copy of its objects and money; the token is removed, the world
 * actor stays. Since the contents are the group's, nothing is rolled.
 * @param {TokenDocument} token
 * @returns {Promise<RegionDocument|null>}
 */
export async function convertGroupToken(token) {
  if ( !game.user.isGM || (token?.actor?.type !== "group") ) return null;
  const region = await createContainerFromToken(token);
  await fillFromActor(await ensureStore(region.behaviors.contents[0]), token.actor);
  await token.delete();
  ui.notifications.info(loc("Container.Converted", { name: region.name }));
  return region;
}

/** The GM's context menu entry on a Group token (the engine's menu, `tokenMenu` hook). */
function onTokenMenu(entries, { target }) {
  if ( !game.user.isGM || (target?.actor?.type !== "group") ) return;
  entries.push({ icon: "fa-solid fa-box-open", label: loc("Container.ConvertMenu"),
    run: () => convertGroupToken(target).catch(err => {
      log.warn("group → container:", err.message);
      ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    }) });
}

export function registerContainersInit() {
  registerContainerBehavior();
  CONFIG.queries[ROLL_QUERY] = handleRoll;
  CONFIG.queries[UNLOCK_QUERY] = handleUnlock;
}

/** On the GM side: chests created as « Limité » before 0.15.5 no longer show for players. */
async function hideOldStores() {
  const { LIMITED, NONE } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const updates = game.actors.filter(a => a.getFlag(MODULE_ID, "containerOf") && (a.ownership.default === LIMITED))
    .map(a => ({ _id: a.id, "ownership.default": NONE }));
  if ( updates.length ) await Actor.implementation.updateDocuments(updates);
}

export function registerContainers() {
  if ( isActiveGM() ) hideOldStores().catch(err => log.warn("could not hide the container actors:", err.message));
  route("createRegionBehavior", "container store", behavior => onCreateBehavior(behavior));
  route("deleteRegionBehavior", "container store", (behavior, options) => onDeleteBehavior(behavior, options));
  // Behaviours created with their region (or deleted with it) only fire the region's hooks.
  route("createRegion", "container store", region => { for ( const b of region.behaviors ) onCreateBehavior(b); });
  route("deleteRegion", "container store", (region, options) => { for ( const b of region.behaviors ) onDeleteBehavior(b, options); });
  route(TOKEN_MENU_HOOK, "menu: group → container", onTokenMenu);
}
