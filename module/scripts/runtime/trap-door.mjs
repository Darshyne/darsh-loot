/**
 * Trapped doors (TRP-22): the opening that sets the trap off is cancelled, and the door stays closed until the trap has been played, as a
 * chest does (TRP-113). Whoever opens it — a click, the engine's menu, a lever, another module — writes the wall's `ds`: that write is
 * held back on the client that makes it (`preUpdateWall`), the active GM is asked, then it is made again or not. A write that went past
 * (hooks turned off) is judged by the active GM once made: the trap goes off, the door closes again.
 * How far a player may use a door is not decided here (owner, 2026-12-22): the Core refuses from afar, for any door (its setting « Doors: only
 * from close by »), before this file hears of the opening. What the Core lets through is an opening like any other, from wherever it is made.
 */
import { MODULE_ID, loc, log, sceneSetting } from "../shared.mjs";
import { route, routeClaim } from "./router.mjs";
import { askGM } from "./take.mjs";
import { armedNow, trapGate, springNow, springTrap } from "./traps.mjs";
import { trapPlaying, givePass, usePass, onTrapEnds } from "./trap-playing.mjs";
import { freeTrapGate } from "./free-trap.mjs";
import { gmOpensAnyway } from "./trap-release.mjs";
import { tellDoorStaysClosed, tellGMs } from "./feedback.mjs";
import { trapHandle, isDoorWall, handleDistance } from "../adapter/trapped.mjs";
import { triggersOn } from "../core/traps.mjs";
import { LOCK_ATTEMPT_HOOK, NOISE_HOOK } from "../adapter/engine.mjs";

const OPEN_QUERY = `${MODULE_ID}.trapDoor`, TELL_QUERY = `${MODULE_ID}.trapDoorClosed`, OVER_QUERY = `${MODULE_ID}.trapDoorOver`;
/** On the update that opens the door once the GM said yes: not held back again. */
const OPEN_OK = `${MODULE_ID}TrapOk`;
/** On an update made by the GM's client for someone else (a lever): that token's UUID. */
export const DOOR_FOR = `${MODULE_ID}DoorFor`;
const GRANT_MS = 15000;

const states = () => CONST.WALL_DOOR_STATES;
const isActiveGM = () => game.users.activeGM?.isSelf === true;
const goesOff = h => armedNow(h) && triggersOn(h.trap, "open");

/** At the active GM: doors it let open, whose update is on its way (wall UUID → until when). */
const granted = new Map();
const grant = wall => { granted.set(wall.uuid, Date.now() + GRANT_MS); return { open: true }; };
function takeGrant(wall) {
  const until = granted.get(wall.uuid);
  granted.delete(wall.uuid);
  return until >= Date.now();
}

/**
 * On this client: the doors whose opening is being asked, or was refused a moment ago (wall UUID → the answer to come). The engine's walk
 * clicks a door again as soon as it finds it still closed, three times in a row: one gesture, so one question and one reason.
 */
const asking = new Map();
const SAME_GESTURE_MS = 1000;

function askOnce(wall, h, options) {
  const uuid = wall.uuid;
  const answer = tryOpening(wall, h, options).catch(err => { log.warn("trapped door:", err.message); return null; });
  asking.set(uuid, answer);
  answer.then(a => { if ( a?.open ) asking.delete(uuid); else setTimeout(() => asking.delete(uuid), SAME_GESTURE_MS); });
  return answer;
}

/** On this client: the doors whose opening is written once more only to hear whether the Core still lets it through. */
const probing = new Set();

/**
 * The player walked away while the question about a spotted trap was on screen: would the door still be opened from there? The opening is
 * written again and stops here if it comes this far. The Core's own rule is heard before (it says why it refuses): no copy of it here.
 */
async function stillAllowed(wall) {
  probing.add(wall.uuid);
  try {
    await wall.update({ ds: states().OPEN });
    return !probing.has(wall.uuid);
  } finally { probing.delete(wall.uuid); }
}

/** At the active GM: the last held opening of each door, for the forced lock or the lever that made it. */
const held = new Map();

/** At the active GM, right after its own update of this door: the answer if its trap keeps it closed, null if it opens. */
export async function heldClosed(wall) {
  if ( !held.has(wall.uuid) ) return null;
  const answer = await held.get(wall.uuid);
  held.delete(wall.uuid);
  return answer?.open ? null : (answer ?? {});
}

/** At the active GM: who is forcing this door's lock, said by the engine right before it opens the door. */
const forcing = new Map();

/**
 * Who opens a door: the nearest token within twice the reach, among this user's; for the GM, a player's character first, else any creature
 * (an NPC they walk through, a table without players). Of any size: the trap's smallest size is for what one steps on (owner, 2026-12-22).
 * `by`: the token that pulls the lever or forces the lock, from wherever it is. Null: nobody.
 */
function openerOf(h, user, by=null) {
  const wall = h.doc, reach = sceneSetting("reach", wall.parent) * 2;
  const near = tokens => tokens.map(token => ({ token, d: handleDistance(token, { wall }) })).filter(n => n.d <= reach).sort((m, n) => m.d - n.d).map(n => n.token);
  const withActor = wall.parent.tokens.filter(t => t.actor);
  const mine = user.isGM ? [...near(withActor.filter(t => t.actor.hasPlayerOwner)), ...near(withActor.filter(t => !t.actor.hasPlayerOwner))]
    : near(withActor.filter(t => t.actor.testUserPermission(user, "OWNER")));
  return mine[0] ?? by ?? null;
}

/** At the active GM: would opening this door now be held back by its trap? A lever asks before it does anything (runtime/mechanisms.mjs). */
export function doorHolds(wall, by=null) {
  const h = trapHandle(wall);
  return !!h && (asking.has(wall.uuid) || trapPlaying(h) || (goesOff(h) && (!!by || !!openerOf(h, game.user))));
}

/**
 * On a player's client: the doors whose trap is over, as the GM said (wall UUID → the time it went off). They open at once: asked each time, a
 * door would open too late for the engine's walk, which had already stopped in front of it.
 */
const over = new Map();

/** At the active GM: a trap may have ended; the players' clients hear of a door's, so that their next click or walk opens it. */
function onEnds(uuid) {
  const h = isActiveGM() ? trapHandle(fromUuidSync(uuid, { strict: false })) : null;
  if ( (h?.kind !== "door") || goesOff(h) || trapPlaying(h) || !Number.isFinite(h.trap.triggeredAt) ) return;
  for ( const user of game.users.filter(u => u.active && !u.isGM) ) {
    user.query(OVER_QUERY, { wall: uuid, at: h.trap.triggeredAt }, { timeout: 5000 }).catch(err => log.warn("trapped door: not told it is over:", err.message));
  }
}

/** On the client that opens the door: is the active GM to be asked first? Only that GM knows whether the trap is still being played. */
function mustAsk(h) {
  if ( goesOff(h) ) return true;
  if ( isActiveGM() ) return trapPlaying(h);
  return Number.isFinite(h.trap.triggeredAt) && !!game.users.activeGM && (over.get(h.uuid) !== h.trap.triggeredAt);
}

/** The door is being opened: held back while the GM is asked. What else the same update writes goes through. */
function onPreUpdateWall(wall, changes, options) {
  if ( (changes.ds !== states().OPEN) || (wall.ds === states().OPEN) || options[OPEN_OK] || !isDoorWall(wall) ) return;
  if ( probing.delete(wall.uuid) ) return false;
  held.delete(wall.uuid);
  const h = trapHandle(wall);
  const same = asking.get(wall.uuid);   // the same gesture again: held back too, without a word
  if ( !same && !(h && mustAsk(h)) ) return;
  const by = options[DOOR_FOR] ?? (isActiveGM() ? forcing.get(wall.uuid) : null) ?? null;
  const answer = same ?? askOnce(wall, h, { ...options, by });
  if ( isActiveGM() ) held.set(wall.uuid, answer);
  if ( Object.keys(changes).every(key => ["ds", "_id"].includes(key)) ) return false;
  delete changes.ds;
}

/** At the GM's: tell the players who own this token why the door stays closed. False: there is none to tell. */
function tellOwners(token, answer) {
  const users = game.users.filter(u => u.active && !u.isGM && token?.actor?.testUserPermission(u, "OWNER"));
  for ( const user of users ) user.query(TELL_QUERY, answer, { timeout: 5000 }).catch(err => log.warn("trapped door: not told:", err.message));
  return users.length > 0;
}

/** For the whole table: the engine has just announced a door bursting open, and this one stays closed. */
function sayDoorHolds(token) {
  const ChatMessage = foundry.documents.ChatMessage.implementation;
  ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token }), content: `<p>${foundry.utils.escapeHTML(loc("TrappedTrap.Door.Holds", { name: token?.name ?? "" }))}</p>` })
    .catch(err => log.warn("trapped door: not said:", err.message));
}

/**
 * Ask (a spotted trap: the player first), then open or say why not. Resolves to the GM's answer, null when given up. A player's armed door
 * never opens before its trap has gone off (owner, 2026-12-22): no GM to play the trap, it stays closed, and the reason given would suit any
 * door. Opened with none of their tokens near it, a spotted trap is not offered to be disarmed.
 */
async function tryOpening(wall, h, { sound, by=null, [DOOR_FOR]: other=null }={}) {
  if ( !game.user.isGM && goesOff(h) ) {
    const token = openerOf(h, game.user);
    if ( !game.users.activeGM ) { tellDoorStaysClosed({ noGM: true }); return { noGM: true }; }
    if ( !(await (token ? trapGate(h, token, ["open"]) : freeTrapGate(h, ["open"]))) ) return null;
    if ( token && !openerOf(h, game.user) && !(await stillAllowed(wall)) ) return null;
  }
  let answer = game.users.activeGM ? await askGM(OPEN_QUERY, handleOpen, { wall: wall.uuid, by }) : { open: true };
  if ( answer?.playing && game.user.isGM && !other && (await gmOpensAnyway({ doc: wall })) ) {
    answer = await askGM(OPEN_QUERY, handleOpen, { wall: wall.uuid, force: true });
  }
  if ( answer && !answer.open && !(other && tellOwners(fromUuidSync(other, { strict: false }), answer)) ) tellDoorStaysClosed(answer);
  if ( answer?.open && !goesOff(h) && Number.isFinite(h.trap.triggeredAt) ) over.set(wall.uuid, h.trap.triggeredAt);
  if ( answer?.open && (wall.ds !== states().OPEN) ) {
    await wall.update({ ds: states().OPEN }, { [OPEN_OK]: true, ...((sound === undefined) ? {} : { sound }) });
  }
  return answer;
}

/**
 * At the active GM: may this user open this door now? `{ open }`, or why it stays closed: its trap goes off (`fired`), or is still being
 * played (`playing`).
 */
async function handleOpen({ wall: uuid, by=null, force=false }, { user }) {
  const wall = fromUuidSync(uuid, { strict: false });
  if ( !isDoorWall(wall) ) throw new Error(loc("Refus.Introuvable"));
  if ( !user.isGM && (force || !user.can("WALL_DOORS")) ) throw new Error(loc("Refus.PasAToi"));
  return force ? grant(wall) : judge(wall, user, (user.isGM && by) ? fromUuidSync(by, { strict: false }) : null);
}

/**
 * A GM opens a trapped door with nobody near to set the trap off: the GMs know why nothing happened. Not in the chat: every client
 * receives a whisper, and this one says that the door is trapped.
 */
function tellNotSetOff(wall) {
  log.info(`trapped door ${wall.id}: opened by a GM with nobody near, the trap stays armed`);
  const distance = `${sceneSetting("reach", wall.parent) * 2} ${wall.parent.grid.units ?? ""}`.trim();
  tellGMs(loc("TrappedTrap.Door.NotSetOff", { distance }));
}

/** A player tried to open it with none of their tokens near: the trap went off with nobody as its opener, the GMs know why it may have hit no one. */
function tellSetOffFromAfar(wall, user) {
  log.info(`trapped door ${wall.id}: opened from afar by ${user.name}, its trap goes off without an opener`);
  tellGMs(loc("TrappedTrap.Door.SetOffFromAfar", { user: user.name ?? "" }));
}

async function judge(wall, user, by=null) {
  const h = trapHandle(wall);
  if ( !h ) return grant(wall);
  if ( trapPlaying(h) ) return { playing: true };
  if ( !goesOff(h) ) return grant(wall);
  const token = openerOf(h, user, by);
  const free = user.isGM && !by;   // a GM's own gesture: never refused
  if ( !token && free ) tellNotSetOff(wall);
  else if ( usePass(h, token) || usePass(h, user) ) return grant(wall);   // a delay of 0, already set off by this opener
  else if ( await springNow(h, token, "open") ) {
    if ( !token ) { givePass(h, user); tellSetOffFromAfar(wall, user); }
    return { fired: true };
  }
  if ( trapPlaying(h) ) return { playing: true };   // two openers at once: the second one finds it being played
  return (free || !goesOff(h)) ? grant(wall) : { failed: true };   // its trap could not be set off (a write refused): still closed
}

/** The doors that are locked, as last seen: an update that went past the hooks does not say what the door was before. */
const locked = new Set();
function noteLock(wall) {
  if ( wall.ds === states().LOCKED ) locked.add(wall.uuid);
  else locked.delete(wall.uuid);
}

/** At the active GM: a door is open. Not let open by `judge`: its trap goes off now, and it is closed (or locked) again. */
async function onUpdateWall(wall, changes, options, userId) {
  const wasLocked = locked.has(wall.uuid);
  if ( "ds" in changes ) noteLock(wall);
  if ( ["armed", "triggeredAt"].some(key => foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.trap.${key}`)) ) over.delete(wall.uuid);
  if ( !isActiveGM() || (changes.ds !== states().OPEN) || !isDoorWall(wall) || takeGrant(wall) ) return;
  const h = trapHandle(wall);
  const user = game.users.get(userId) ?? game.user;
  if ( !h || !(trapPlaying(h) ? !user.isGM : goesOff(h)) ) return;
  const answer = await judge(wall, user);
  if ( answer.open ) granted.delete(wall.uuid);
  else {
    await wall.update({ ds: wasLocked ? states().LOCKED : states().CLOSED });
    if ( user.active && !user.isGM ) user.query(TELL_QUERY, answer, { timeout: 5000 }).catch(err => log.warn("trapped door: not told:", err.message));
  }
}

/** At the active GM: a failed pick sets off a trap set for it; a forced lock whose door is held closed gives way all the same. */
async function onLockAttempt({ door, token, method, outcome }={}) {
  if ( !isActiveGM() ) return;
  const wall = door?.document ?? door;
  forcing.delete(wall?.uuid);
  const h = trapHandle(wall);
  if ( !h ) return;
  if ( (method === "pick") && (outcome === "failure") ) return void springTrap(h, token?.document ?? token, "pick");
  if ( (method !== "force") || (outcome !== "success") ) return;
  const answer = await heldClosed(wall);
  if ( !answer || (wall.ds !== states().LOCKED) ) return;
  await wall.update({ ds: states().CLOSED });
  sayDoorHolds(token?.document ?? token);
  tellOwners(token?.document ?? token, answer);
}

/** At the active GM, before the engine judges a forced lock: whose door it is about to open. */
function onNoise({ token, cause, wall }={}) {
  const doc = wall?.document ?? wall;
  if ( isActiveGM() && (cause === "forceDoor") && doc ) forcing.set(doc.uuid, (token?.document ?? token)?.uuid ?? null);
}

export function registerTrapDoors() {
  CONFIG.queries[OPEN_QUERY] = handleOpen;
  CONFIG.queries[TELL_QUERY] = (answer, { user }) => { if ( user.isGM ) tellDoorStaysClosed(answer); return true; };
  CONFIG.queries[OVER_QUERY] = ({ wall, at }, { user }) => { if ( user.isGM ) over.set(wall, at); return true; };
  onTrapEnds(onEnds);
  routeClaim("preUpdateWall", "trapped door", onPreUpdateWall);
  route("updateWall", "trapped door", onUpdateWall);
  route("createWall", "trapped door", noteLock);
  const noteLocks = scene => { for ( const wall of scene.walls ) noteLock(wall); };
  route("createScene", "trapped door", noteLocks);   // imported or duplicated: no `createWall` for its walls
  // A JSON file imported over a scene is one `updateScene`, no hook for its walls.
  route("updateScene", "trapped door", (scene, changes) => { if ( "walls" in changes ) noteLocks(scene); });
  for ( const scene of game.scenes ) noteLocks(scene);   // called at "ready": the scenes are there
  route(NOISE_HOOK, "trapped door: who forces it", onNoise);
  route(LOCK_ATTEMPT_HOOK, "trapped door", onLockAttempt);
}
