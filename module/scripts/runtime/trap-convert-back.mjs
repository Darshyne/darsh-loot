/**
 * Lot 5d (TRP-52, TRP-103, TRP-107, TRP-108): the one way back from a converted zone trap to its trap token. It serves the GM's « Back
 * to the trap token », the copy of a converted trap deleted since, a conversion that failed, and one cut short by a reload.
 *
 * Two parts. While the token is not there: the zone trap is switched off, the named elements and the token's own region are put back,
 * then the token; if one of these fails, the zone trap works again. Once the token is there, it is the trap: what the conversion made
 * is removed, and what cannot be is left for the next load (the copy stays marked « under way »).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { operation } from "../adapter/ledger.mjs";
import { readTrapBackup, convertedTrap, trapBackups, trapCopy, givenSince } from "../adapter/trap-backup.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { leftConcealed } from "../adapter/trap-origin.mjs";
import { describeTrap } from "../adapter/trap-group.mjs";
import { notAlone, otherUser } from "../adapter/trap-alone.mjs";
import { confirmBack, confirmForget } from "../apps/trap-convert-dialog.mjs";
import { openWindowOf } from "./trap-editor.mjs";
import { syncTrapParts } from "./concealed-regions.mjs";
import { confirmForce, tellForced } from "./force.mjs";
import { tellGMs } from "./feedback.mjs";
import { WRITE, sure, make, remove, mark, dropCopy, finishZone, running, underWay, retargetLevers, levelsLeft, rivalCopy } from "./trap-convert-writes.mjs";

const TRAP_TOKEN = `flags.${MODULE_ID}.trapToken`;

/**
 * During a combat on this scene: refused, « do it anyway » offered (TRP-108). `reason`: the one set aside, told to the GMs too.
 * `loses(combat)`: what the gesture loses in it, said with the reason (""  for nothing).
 */
export async function combatGate(scene, loses=() => "") {
  const combat = game.combats?.find(c => c.started && (!c.scene || (c.scene.id === scene.id)));
  if ( !combat ) return { go: true, reason: null };
  const reason = [loc("TrapConvert.InCombat"), loses(combat)].filter(Boolean).join(" ");
  return { go: await confirmForce(reason), reason };
}

/**
 * The settings window open on this trap here, or null: the gesture closes it once the GM has said yes. One of a trap just created is
 * brought forward instead, and the gesture refused: closing it would remove that trap (TRP-42).
 */
export function settingsWindow(doc) {
  const app = openWindowOf(doc);
  if ( !app?.created ) return app;
  app.bringToFront();
  throw new Error(loc("TrapConvert.WindowOpen"));
}

/**
 * The regions and images the GM gave the zone trap since the replacement (another trigger, another origin). They are the scene's own: a
 * way back leaves them there, with nothing of the trap on them — its behavior is deleted, and the active GM removes the relay a trigger
 * carried (runtime/traps.mjs `syncRelays`), which names a trap that is gone and sets nothing off meanwhile. What the trap concealed on
 * them stays concealed (`keepConcealed`).
 */
const addedDocs = (scene, backup, trap) => [...new Set(givenSince(backup, trap))].map(id => scene.regions.get(id) ?? scene.tiles.get(id)).filter(Boolean);

/** The same, by name: said by the confirmation. */
export function addedElements(scene, trapId) {
  const trap = convertedTrap(scene, trapId);
  const backup = trap ? readTrapBackup(scene, trapId) : null;
  if ( !backup ) return [];
  const h = trapHandle(trap);   // null for one switched off in Foundry's own window
  const names = new Map(h ? describeTrap(h).elements.map(e => [e.uuid, e.name]) : []);
  return addedDocs(scene, backup, trap).map(d => names.get(d.uuid) ?? d.name ?? "");
}

/**
 * The token is back and the zone trap, off, about to go: what it concealed on the elements it was given since is not given back. Players
 * had not found this trap: a statue would appear, a teleporter would work again, because of a « Back ». The memo goes, the tiles stay
 * hidden and the core behaviors off, for the GM to show. Not before: a way back cut short may still end on the zone trap, which
 * needs its memos to show them once found.
 */
async function keepConcealed(scene, backup, trap) {
  for ( const doc of addedDocs(scene, backup, trap) ) {
    const left = leftConcealed(doc);
    if ( !left ) continue;
    await sure(() => doc.update({ [`flags.${MODULE_ID}.-=${left}`]: null }, WRITE()), () => doc.getFlag(MODULE_ID, left) === undefined);
  }
}

/** Where an element stands, and a region's look: what a way back writes on one that still exists. */
const PLACE = { Region: ["name", "color", "shapes", "elevation", "levels", "hidden"],
  Tile: ["x", "y", "width", "height", "rotation", "elevation", "levels"] };
const placeOf = (type, data) => Object.fromEntries(PLACE[type].filter(k => k in data).map(k => [k, foundry.utils.deepClone(data[k])]));

/** Put one region or tile back as copied (made again when it is gone); its undo is given to `op`. */
async function putElementBack(scene, op, type, data, flags={}) {
  const doc = scene.getEmbeddedCollection(type).get(data._id);
  const text = loc("TrapConvert.DidElement");
  // A level deleted since is left out (`cannotRestore` refuses when none is left).
  const wanted = data.levels ? { ...data, levels: levelsLeft(scene, data) } : { ...data };
  if ( !doc ) {
    op.did(text, () => remove(scene, type, data._id));
    await make(scene, type, wanted);
    return;
  }
  const before = placeOf(type, doc.toObject()), place = placeOf(type, wanted);
  const canon = o => ({ ...o, levels: [...(o.levels ?? [])].sort() });   // a set: its order means nothing
  const same = target => () => foundry.utils.equals(canon(placeOf(type, doc.toObject())), canon(target));
  const options = () => WRITE({ dloTrapMask: true });
  const ours = TRAP_TOKEN in flags;
  const owner = () => doc.getFlag(MODULE_ID, "trapToken");
  op.did(text, () => sure(() => doc.update({ ...before, ...(ours ? { [`flags.${MODULE_ID}.-=trapToken`]: null } : {}) }, options()),
    () => same(before)() && (!ours || (owner() === undefined))));
  await sure(() => doc.update({ ...place, ...flags }, options()), () => same(place)() && (!ours || (owner() === flags[TRAP_TOKEN])));
}

/** Why the token of this copy can never come back, whatever the GM frees, or null: its actor, or a level it needs, was deleted. */
function lostForGood(scene, backup) {
  if ( !game.actors.get(backup.token.actorId) ) return loc("TrapConvert.BackNoActor", { name: backup.name });
  const lost = data => !!data?.levels?.length && !levelsLeft(scene, data).length;
  const elements = [backup.region, ...backup.named.map(n => n.data)];
  const gone = (backup.token.level && !scene.levels.has(backup.token.level)) || elements.some(lost);
  return gone ? loc("TrapConvert.BackNoLevel", { name: backup.name }) : null;
}

/**
 * Why the token of this copy cannot come back, or null: its actor, or the level it (or an element of its trap) was on, was deleted
 * since; or something else came to use an element that would be put back or removed. Not forceable: a token with no actor, or on no
 * level, sets nothing off, and the zone trap that works would be lost for it.
 */
export function cannotRestore(scene, backup) {
  const gone = lostForGood(scene, backup);
  if ( gone ) return gone;
  const ids = [...new Set([backup.region?._id, backup.made.tile, backup.made.area, ...backup.named.map(n => n.data._id)])];
  return notAlone(ids.map(id => scene.regions.get(id) ?? scene.tiles.get(id)).filter(Boolean), convertedTrap(scene, backup.id)?.uuid, { shared: "TrapConvert.BackShared" });
}

/** The token is not on the scene: put it back, the zone trap being switched off first. A failure leaves the zone trap working. */
async function restoreToken(scene, backup, trap) {
  const switchTo = disabled => sure(() => trap.update({ disabled }, WRITE()), () => trap.disabled === disabled);
  // Cut short before it was switched on, the zone trap is the only one left should the token not come back.
  const was = (trap && !backup.pending) ? trap.disabled : false;
  const reason = cannotRestore(scene, backup);
  if ( reason ) {
    const finish = trap && backup.pending;
    if ( finish ) await finishZone(scene, backup);   // the zone trap is the only one left: it stays the trap for good
    throw new Error(`${reason} ${loc(finish ? "TrapConvert.ZoneTookOver" : "TrapConvert.Unchanged")}`);
  }
  await operation({ label: loc("TrapConvert.BackLabel", { name: backup.name }), journal: false, secret: true }, async steps => {
    let undone = true;
    const op = { did: (text, undo) => steps.did(text, async () => {
      try { await undo(); }
      catch(err) { undone = false; throw err; }
    }) };
    if ( !backup.pending ) {
      // Undone last. The mark stays when anything could not be put back: the next load then finishes the way back.
      op.did(loc("TrapConvert.DidMark"), () => (undone ? mark(scene, backup.id, null) : null));
      await mark(scene, backup.id, game.user.id);
    }
    if ( trap ) {
      // No trap until the token is back: what this one conceals stays so meanwhile (`swapElements`).
      op.did(loc("TrapConvert.DidOff"), () => (scene.tokens.has(backup.token._id) ? null : switchTo(was)));
      await switchTo(true);
    }
    for ( const { type, data } of backup.named ) await putElementBack(scene, op, type, data);
    if ( backup.region ) await putElementBack(scene, op, "Region", backup.region, { [TRAP_TOKEN]: backup.token._id });
    await make(scene, "Token", backup.token);
  });
}

/**
 * The trap at `uuid` is there (the token, or another GM's zone trap): remove what the conversion made, then the copy. Returns whether
 * all of it went.
 */
async function removeZone(scene, backup, trapUuid, uuid) {
  const removeMade = async (type, id) => {
    const doc = scene.getEmbeddedCollection(type).get(id);
    if ( doc && !otherUser(doc, trapUuid) ) await remove(scene, type, id);   // something else uses it by now (a repair, long after): left there
  };
  const steps = [
    () => retargetLevers(trapUuid, uuid),
    // In one step: the area takes the zone trap with it, which must not go before what it conceals is settled.
    async () => {
      const trap = convertedTrap(scene, backup.id);
      if ( trap ) {
        await keepConcealed(scene, backup, trap);
        await sure(() => trap.delete(WRITE()), () => !convertedTrap(scene, backup.id));
      }
      await removeMade("Tile", backup.made.tile);
      await removeMade("Region", backup.made.area);
    }
  ];
  let clean = true;
  const attempt = async step => {
    try { await step(); }
    catch(err) { clean = false; log.warn(`trap token ${backup.name}: a part of its zone trap was not removed:`, err.message); }
  };
  for ( const step of steps ) await attempt(step);
  if ( clean ) await attempt(() => dropCopy(scene, backup.id));
  return clean;
}

/**
 * Put the trap token of this copy back, whatever the state of its zone trap (see the header). Resolves to true when nothing is left
 * of the zone trap; throws when the token could not be put back. `kept`: the copy in memory, should the scene's have been lost.
 */
export async function putTokenBack(scene, trapId, kept=null) {
  running.add(trapId);
  try { return await bringBack(scene, trapId, kept); }
  finally { running.delete(trapId); }
}

async function bringBack(scene, trapId, kept) {
  const backup = readTrapBackup(scene, trapId) ?? kept;
  if ( !backup ) throw new Error(loc("TrapConvert.NoCopy"));
  // Two GMs replaced this token at the same time and the other's zone trap took over: the token does not come back beside it.
  const rival = scene.tokens.has(backup.token._id) ? null : rivalCopy(scene, trapId, backup.token._id, c => !!convertedTrap(scene, c.id));
  if ( !rival && !scene.tokens.has(backup.token._id) ) await restoreToken(scene, backup, convertedTrap(scene, trapId));
  const clean = await removeZone(scene, backup, `${scene.uuid}.Region.${backup.made.region}.RegionBehavior.${trapId}`,
    rival ? convertedTrap(scene, rival.id).uuid : `${scene.uuid}.Token.${backup.token._id}`);
  if ( game.users.activeGM?.isSelf ) await syncTrapParts(scene);
  return clean;
}

/** Refused while this copy's replacement, or its way back, is being written. Asked before the question, and again after the yes. */
function notUnderWay(scene, trapId) {
  if ( underWay(trapCopy(scene, trapId)) ) throw new Error(loc("TrapConvert.UnderWay"));
}

/** The GM's « Back to the trap token »: combat (refused, forceable), window, way back. */
export async function askBack(scene, trapId) {
  try {
    const backup = readTrapBackup(scene, trapId);
    if ( !backup ) throw new Error(loc("TrapConvert.NoCopy"));
    notUnderWay(scene, trapId);
    const reason = scene.tokens.has(backup.token._id) ? null : cannotRestore(scene, backup);
    if ( reason ) {
      if ( backup.pending ) await putTokenBack(scene, trapId);   // cut short: refused all the same, once its zone trap works, and the reason says so
      throw new Error(`${reason} ${loc("TrapConvert.Unchanged")}`);
    }
    const trap = convertedTrap(scene, trapId);
    if ( trap ) settingsWindow(trap);
    // Its turn still to come names the zone trap; the other way round, the token's finds the zone trap (runtime/traps.mjs `onEventTurn`).
    const gate = await combatGate(scene, () => (trap ? loc("TrapConvert.LosesTurn") : ""));
    if ( !gate.go || !(await confirmBack({ name: backup.name, deleted: !trap, added: addedElements(scene, trapId) })) ) return false;
    notUnderWay(scene, trapId);
    if ( trap ) await settingsWindow(trap)?.cancel();
    const clean = await putTokenBack(scene, trapId);
    tellForced(game.user, loc("TrapConvert.BackLabel", { name: backup.name }), gate.reason, { gm: true });
    log.info(`trap token ${backup.name}: put back`);
    const name = foundry.utils.escapeHTML(backup.name);
    if ( clean ) ui.notifications.info(loc("TrapConvert.BackDone", { name }));
    else ui.notifications.warn(loc("TrapConvert.BackPartly", { name }));
    return true;
  } catch(err) {
    log.warn("back to the trap token:", err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    return false;
  }
}

/**
 * A copy marked « under way » by nobody any more, before it goes: what it says is left to do is done, or no trap at all could be left.
 * The token is there: what was made of its zone trap goes. The zone trap alone: it is switched on and stays the trap. Neither: the token
 * is put back, or the reason why it cannot be is given and the copy stays (`nothingLeft`: never asked here). Anything else is refused.
 */
async function settle(scene, trapId) {
  if ( !trapCopy(scene, trapId)?.pending ) return;
  const trap = convertedTrap(scene, trapId);
  const backup = readTrapBackup(scene, trapId);
  if ( !backup ) {   // unreadable: only a zone trap that works says that nothing would be lost
    if ( trap?.disabled === false ) return;
    throw new Error(loc("TrapConvert.ForgetOff"));
  }
  if ( trap && !scene.tokens.has(backup.token._id) ) await finishZone(scene, backup);
  else if ( !(await putTokenBack(scene, trapId)) ) throw new Error(loc("TrapConvert.LeftOver"));
}

/**
 * Why a copy cut short leaves nothing to finish, or null: no zone trap, no token, and none that could be put back (its actor or level is
 * gone, or the copy cannot be read). Read from the scene at each call. Only then may « Forget » leave no trap, the GM being told first.
 */
function nothingLeft(scene, trapId) {
  if ( !trapCopy(scene, trapId)?.pending || convertedTrap(scene, trapId) ) return null;
  const backup = readTrapBackup(scene, trapId);
  if ( !backup ) return loc("TrapConvert.Unreadable");
  if ( scene.tokens.has(backup.token._id) || rivalCopy(scene, trapId, backup.token._id) ) return null;
  return lostForGood(scene, backup);
}

/** The GM's « Forget the old token »: the copy goes, the zone trap stays as it is. One cut short is finished first (`settle`). */
export async function askForget(scene, trapId) {
  try {
    const backup = trapCopy(scene, trapId);   // one that cannot be read any more can still be forgotten
    if ( !backup ) throw new Error(loc("TrapConvert.NoCopy"));
    notUnderWay(scene, trapId);
    const warned = nothingLeft(scene, trapId);
    if ( !(await confirmForget({ name: backup.name, pending: !!backup.pending, nothing: warned })) ) return false;
    notUnderWay(scene, trapId);
    const lost = warned && nothingLeft(scene, trapId);   // looked at again: what the GM said yes to must still be so
    if ( !lost ) await settle(scene, trapId);
    await dropCopy(scene, trapId);
    if ( lost ) tellGMs(loc("TrapConvert.ForgottenLost", { user: game.user.name, name: backup.name, scene: scene.name, reason: lost }), { permanent: true });
    ui.notifications.info(loc("TrapConvert.ForgetDone", { name: foundry.utils.escapeHTML(backup.name) }));
    return true;
  } catch(err) {
    log.warn("forget the trap token:", err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    return false;
  }
}

/**
 * At world load, at a GM: the conversions and ways back a reload cut short — one's own, or at the active GM those of a user no longer
 * connected — end on the trap token; the GMs are told, in one notice whatever their number: Foundry shows five at a time, and those
 * that stay until closed would hold back every later one. Resolves to how many.
 */
export async function repairConversions() {
  if ( !game.user.isGM ) return 0;
  const ended = [];
  for ( const scene of game.scenes ) {
    for ( const { id, name, pending } of trapBackups(scene) ) {
      if ( !pending ) continue;
      const mine = pending === game.user.id;
      if ( !mine && !(game.users.activeGM?.isSelf && !game.users.get(pending)?.active) ) continue;
      let end;
      try { end = (await putTokenBack(scene, id)) ? "Repaired" : "RepairedPartly"; }
      catch(err) {
        // Its token has no place to come back to: the zone trap was finished instead (`restoreToken`), and nothing is left to try.
        end = trapCopy(scene, id)?.pending ? "NotRepaired" : "RepairedZone";
        log.warn(`trap token ${name}: not put back:`, err.message);
      }
      ended.push({ end, data: { name, scene: scene.name } });
    }
  }
  if ( ended.length === 1 ) tellGMs(loc(`TrapConvert.${ended[0].end}`, ended[0].data), { permanent: true });
  else if ( ended.length ) tellGMs(`${loc("TrapConvert.RepairedMany", { count: ended.length })} ${ended.map(e => loc(`TrapConvert.Ended.${e.end}`, e.data)).join(" ")}`, { permanent: true });
  return ended.length;
}
