/**
 * Trapped doors (TRP-22): the opening that sets the trap off is cancelled, and the door stays closed until the trap has been played, as a
 * chest does (TRP-113). Whoever opens it — a click, the engine's menu, a lever, another module — writes the wall's `ds`: that write is
 * held back on the client that makes it (`preUpdateWall`), the active GM is asked, then it is made again or not. A write that went past
 * (hooks turned off) is judged by the active GM once made: the trap goes off, the door closes again.
 */
import { MODULE_ID, loc, log, sceneSetting } from "../shared.mjs";
import { route, routeClaim } from "./router.mjs";
import { askGM } from "./take.mjs";
import { armedNow, trapGate, springNow, springTrap } from "./traps.mjs";
import { trapPlaying } from "./trap-playing.mjs";
import { gmOpensAnyway } from "./trap-release.mjs";
import { tellDoorStaysClosed } from "./feedback.mjs";
import { trapHandle, isDoorWall, handleDistance } from "../adapter/trapped.mjs";
import { triggersOn } from "../core/traps.mjs";
import { LOCK_ATTEMPT_HOOK } from "../adapter/engine.mjs";

const OPEN_QUERY = `${MODULE_ID}.trapDoor`, TELL_QUERY = `${MODULE_ID}.trapDoorClosed`;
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

/** At the active GM: the last held opening of each door, for the forced lock or the lever that made it. */
const held = new Map();

/** At the active GM, right after its own update of this door: the answer if its trap keeps it closed, null if it opens. */
export async function heldClosed(wall) {
  const answer = await held.get(wall.uuid);
  held.delete(wall.uuid);
  return (answer?.fired || answer?.playing) ? answer : null;
}

/**
 * Celui qui ouvre une porte : le token le plus proche de la porte, à deux fois la portée, parmi ceux de cet utilisateur. Pour le MJ :
 * un personnage de joueur d'abord, sinon n'importe quelle créature (un PNJ qu'il fait passer, une table sans joueur). Null si
 * personne n'est près (le MJ qui ouvre une porte en préparant la carte).
 */
function openerOf(wall, user) {
  const reach = sceneSetting("reach", wall.parent) * 2;
  const nearest = tokens => {
    let best = null, bestDistance = Infinity;
    for ( const token of tokens ) {
      const d = handleDistance(token, { wall });
      if ( (d <= reach) && (d < bestDistance) ) { best = token; bestDistance = d; }
    }
    return best;
  };
  const withActor = wall.parent.tokens.filter(t => t.actor);
  if ( !user.isGM ) return nearest(withActor.filter(t => t.actor.testUserPermission(user, "OWNER")));
  return nearest(withActor.filter(t => t.actor.hasPlayerOwner)) ?? nearest(withActor);
}

/** At the active GM: would opening this door now be held back by its trap? A lever asks before it does anything (runtime/mechanisms.mjs). */
export function doorHolds(wall, user=game.user) {
  const h = trapHandle(wall);
  return !!h && (asking.has(wall.uuid) || trapPlaying(h) || (goesOff(h) && !!openerOf(wall, user)));
}

/** On the client that opens the door: is the active GM to be asked first? Only that GM knows whether the trap is still being played. */
function mustAsk(h) {
  if ( goesOff(h) ) return true;
  if ( isActiveGM() ) return trapPlaying(h);
  return Number.isFinite(h.trap.triggeredAt) && !!game.users.activeGM;
}

/** The door is being opened: held back while the GM is asked. What else the same update writes goes through. */
function onPreUpdateWall(wall, changes, options) {
  if ( (changes.ds !== states().OPEN) || (wall.ds === states().OPEN) || options[OPEN_OK] || !isDoorWall(wall) ) return;
  held.delete(wall.uuid);
  const h = trapHandle(wall);
  const same = asking.get(wall.uuid);   // the same gesture again: held back too, without a word
  if ( !same && !(h && mustAsk(h)) ) return;
  const answer = same ?? askOnce(wall, h, options);
  if ( isActiveGM() ) held.set(wall.uuid, answer);
  if ( Object.keys(changes).every(key => ["ds", "_id"].includes(key)) ) return false;
  delete changes.ds;
}

/** At the GM's: tell the players who own this token why the door stays closed. False: there is none to tell. */
function tellOwners(token, { fired=false }) {
  const users = game.users.filter(u => u.active && !u.isGM && token?.actor?.testUserPermission(u, "OWNER"));
  for ( const user of users ) user.query(TELL_QUERY, { fired }, { timeout: 5000 }).catch(err => log.warn("trapped door: not told:", err.message));
  return users.length > 0;
}

/** For the whole table: the engine has just announced a door bursting open, and this one stays closed. */
function sayDoorHolds(token) {
  const ChatMessage = foundry.documents.ChatMessage.implementation;
  ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token }), content: `<p>${foundry.utils.escapeHTML(loc("TrappedTrap.Door.Holds", { name: token?.name ?? "" }))}</p>` })
    .catch(err => log.warn("trapped door: not said:", err.message));
}

/** Ask (a spotted trap: the player first), then open or say why not. Resolves to the GM's answer, null when given up. */
async function tryOpening(wall, h, { sound, [DOOR_FOR]: other=null }={}) {
  const opener = openerOf(wall, game.user);
  if ( !game.user.isGM && goesOff(h) && !(await trapGate(h, opener, ["open"])) ) return null;
  let answer = game.users.activeGM ? await askGM(OPEN_QUERY, handleOpen, { wall: wall.uuid }) : { open: true };
  if ( answer?.playing && game.user.isGM && !other && (await gmOpensAnyway({ doc: wall })) ) {
    answer = await askGM(OPEN_QUERY, handleOpen, { wall: wall.uuid, force: true });
  }
  if ( (answer?.fired || answer?.playing) && !(other && tellOwners(fromUuidSync(other, { strict: false }), answer)) ) tellDoorStaysClosed(answer);
  if ( answer?.open && (wall.ds !== states().OPEN) ) {
    await wall.update({ ds: states().OPEN }, { [OPEN_OK]: true, ...((sound === undefined) ? {} : { sound }) });
  }
  return answer;
}

/** At the active GM: may this user open this door now? `{ open }`, or its trap goes off (`fired`) or is still being played (`playing`). */
async function handleOpen({ wall: uuid, force=false }, { user }) {
  const wall = fromUuidSync(uuid, { strict: false });
  if ( !isDoorWall(wall) ) throw new Error(loc("Refus.Introuvable"));
  if ( !user.isGM && (force || !user.can("WALL_DOORS")) ) throw new Error(loc("Refus.PasAToi"));
  return force ? grant(wall) : judge(wall, user);
}

/** A trapped door opened with no creature near enough to set the trap off: the GMs know why nothing happened. */
function whisperNotSetOff(wall, user) {
  log.info(`trapped door ${wall.id}: opened with nobody near, the trap stays armed`);
  const grid = wall.parent.grid;
  const text = loc(user.isGM ? "TrappedTrap.Door.NotSetOffGM" : "TrappedTrap.Door.NotSetOff", { user: user.name, distance: `${sceneSetting("reach", wall.parent) * 2} ${grid.units ?? ""}`.trim() });
  foundry.documents.ChatMessage.implementation.create({ whisper: game.users.filter(u => u.isGM).map(u => u.id), content: `<p>${foundry.utils.escapeHTML(text)}</p>` })
    .catch(err => log.warn("trapped door: GMs not told:", err.message));
}

async function judge(wall, user) {
  const h = trapHandle(wall);
  if ( !h ) return grant(wall);
  if ( trapPlaying(h) ) return { playing: true };
  const opener = goesOff(h) ? openerOf(wall, user) : null;
  if ( goesOff(h) && !opener ) whisperNotSetOff(wall, user);
  if ( opener && (await springNow(h, opener, "open")) ) return { fired: true };
  return trapPlaying(h) ? { playing: true } : grant(wall);   // two openers at once: the second one finds it being played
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
  if ( !isActiveGM() || (changes.ds !== states().OPEN) || !isDoorWall(wall) || takeGrant(wall) ) return;
  const h = trapHandle(wall);
  const user = game.users.get(userId) ?? game.user;
  if ( !h || !(trapPlaying(h) ? !user.isGM : goesOff(h)) ) return;
  const answer = await judge(wall, user);
  if ( answer.open ) granted.delete(wall.uuid);
  else await wall.update({ ds: wasLocked ? states().LOCKED : states().CLOSED });
}

/** At the active GM: a failed pick sets off a trap set for it; a forced lock whose door is held closed gives way all the same. */
async function onLockAttempt({ door, token, method, outcome }={}) {
  if ( !isActiveGM() ) return;
  const wall = door?.document ?? door;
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

export function registerTrapDoors() {
  CONFIG.queries[OPEN_QUERY] = handleOpen;
  CONFIG.queries[TELL_QUERY] = (answer, { user }) => { if ( user.isGM ) tellDoorStaysClosed(answer); return true; };
  routeClaim("preUpdateWall", "trapped door", onPreUpdateWall);
  route("updateWall", "trapped door", onUpdateWall);
  route("createWall", "trapped door", noteLock);
  for ( const scene of game.scenes ) for ( const wall of scene.walls ) noteLock(wall);   // called at "ready": the scenes are there
  route(LOCK_ATTEMPT_HOOK, "trapped door", onLockAttempt);
}
