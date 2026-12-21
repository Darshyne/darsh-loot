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
import { readTrapBackup, convertedTrap, trapBackups, markTrapBackup, removeTrapBackup } from "../adapter/trap-backup.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { describeTrap, trapsOfElement } from "../adapter/trap-group.mjs";
import { MECHANISM_ZONE } from "../adapter/zone-behaviors.mjs";
import { retargetTrapActions } from "../core/trap-convert.mjs";
import { confirmBack, confirmForget } from "../apps/trap-convert-dialog.mjs";
import { openWindowOf } from "./trap-editor.mjs";
import { syncTrapParts } from "./hidden.mjs";
import { confirmForce, tellForced } from "./force.mjs";

/**
 * What every write here carries: no whole-trap deletion window, the token taken as given (runtime/trap-tokens.mjs), no follow, no
 * Ctrl+Z history. A new object each call: the core writes into it.
 */
export const WRITE = (extra={}) => ({ dloTrapDelete: true, dloNoFollow: true, isUndo: true, ...extra });

/**
 * A write another module may veto (a `pre…` hook answering false): Foundry then does nothing and says nothing. Two traps, or none, would
 * follow: the write is checked, and its absence is a failure like any other.
 */
export function check(done) {
  if ( !done ) throw new Error(loc("TrapConvert.Vetoed"));
}

const TRAP_TOKEN = `flags.${MODULE_ID}.trapToken`;

/** During a combat on this scene: refused, « do it anyway » offered (TRP-108). `reason`: the one set aside. */
export async function combatGate(scene) {
  if ( !game.combats?.some(c => c.started && (!c.scene || (c.scene.id === scene.id))) ) return { go: true, reason: null };
  const reason = loc("TrapConvert.InCombat");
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
 * The regions and images the GM gave the zone trap since the replacement (another trigger, another origin), by name. They are the
 * scene's own: a way back leaves them there, with nothing of the trap on them — its behavior is deleted, and the active GM removes the
 * relay a trigger carried (runtime/traps.mjs `syncRelays`), which names a trap that is gone and sets nothing off meanwhile.
 */
export function addedElements(scene, trapId) {
  const trap = convertedTrap(scene, trapId);
  const backup = trap ? readTrapBackup(scene, trapId) : null;
  if ( !backup ) return [];
  const known = new Set([backup.made.region, backup.made.tile, backup.made.area, backup.region?._id, trapId, ...backup.named.map(n => n.data._id)]);
  return describeTrap(trapHandle(trap)).elements.filter(e => !known.has(e.uuid.split(".").at(-1))).map(e => e.name);
}

/** The levers of every scene that set off `from` set off `to`. */
export async function retargetLevers(from, to) {
  for ( const scene of game.scenes ) {
    for ( const region of scene.regions ) {
      for ( const b of region.behaviors ) {
        const actions = (b.type === MECHANISM_ZONE) ? retargetTrapActions(b._source.system.actions, from, to) : null;
        if ( actions ) await b.update({ "system.actions": actions }, WRITE());
      }
    }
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
  if ( !doc ) {
    await scene.createEmbeddedDocuments(type, [foundry.utils.deepClone(data)], WRITE({ keepId: true }));
    op.did(text, () => scene.deleteEmbeddedDocuments(type, [data._id], WRITE()));
    return;
  }
  const before = placeOf(type, doc.toObject());
  const options = () => WRITE({ dloTrapMask: true });
  await doc.update({ ...placeOf(type, data), ...flags }, options());
  op.did(text, () => doc.update({ ...before, ...(TRAP_TOKEN in flags ? { [`flags.${MODULE_ID}.-=trapToken`]: null } : {}) }, options()));
}

/** The token is not on the scene: put it back, the zone trap being switched off first. A failure leaves the zone trap working. */
async function restoreToken(scene, backup, trap) {
  await operation({ label: loc("TrapConvert.BackLabel", { name: backup.name }), journal: false }, async op => {
    if ( !backup.pending ) {
      await markTrapBackup(scene, backup.id, game.user.id);
      op.did(loc("TrapConvert.DidMark"), () => markTrapBackup(scene, backup.id, null));
    }
    if ( trap ) {
      // Cut short before it was switched on, the zone trap is the only one left should the token not come back.
      const was = backup.pending ? false : trap.disabled;
      // No trap until the token is back: what this one conceals stays so meanwhile (`trapSwapUnderWay`, runtime/hidden.mjs).
      if ( !trap.disabled ) await trap.update({ disabled: true }, WRITE());
      check(trap.disabled);
      op.did(loc("TrapConvert.DidOff"), () => trap.update({ disabled: was }, WRITE()));
    }
    for ( const { type, data } of backup.named ) {
      const doc = scene.getEmbeddedCollection(type).get(data._id);
      // Another trap uses it too: it stays where that trap has it.
      if ( doc && trapsOfElement(doc).some(t => t.uuid !== trap?.uuid) ) continue;
      await putElementBack(scene, op, type, data);
    }
    if ( backup.region ) await putElementBack(scene, op, "Region", backup.region, { [TRAP_TOKEN]: backup.token._id });
    await scene.createEmbeddedDocuments("Token", [foundry.utils.deepClone(backup.token)], WRITE({ keepId: true }));
    check(scene.tokens.has(backup.token._id));
  });
}

/** The token is there: remove what the conversion made, then the copy. Returns whether all of it went. */
async function removeZone(scene, backup, trapUuid) {
  const { tile, area } = backup.made;
  const steps = [
    () => convertedTrap(scene, backup.id)?.delete(WRITE()),
    () => (tile && scene.tiles.has(tile)) && scene.deleteEmbeddedDocuments("Tile", [tile], WRITE()),
    () => (area && scene.regions.has(area)) && scene.deleteEmbeddedDocuments("Region", [area], WRITE()),
    () => retargetLevers(trapUuid, `${scene.uuid}.Token.${backup.token._id}`)
  ];
  let clean = true;
  for ( const step of steps ) {
    try { await step(); }
    catch(err) { clean = false; log.warn(`trap token ${backup.name}: a part of its zone trap was not removed:`, err.message); }
  }
  if ( convertedTrap(scene, backup.id) ) clean = false;
  if ( clean ) await removeTrapBackup(scene, backup.id);
  return clean;
}

/**
 * Put the trap token of this copy back, whatever the state of its zone trap (see the header). Resolves to true when nothing is left
 * of the zone trap; throws when the token could not be put back.
 */
export async function putTokenBack(scene, trapId) {
  const backup = readTrapBackup(scene, trapId);
  if ( !backup ) throw new Error(loc("TrapConvert.NoCopy"));
  if ( !scene.tokens.has(backup.token._id) ) await restoreToken(scene, backup, convertedTrap(scene, trapId));
  const clean = await removeZone(scene, backup, `${scene.uuid}.Region.${backup.made.region}.RegionBehavior.${trapId}`);
  if ( game.users.activeGM?.isSelf ) await syncTrapParts(scene);
  return clean;
}

/** The GM's « Back to the trap token »: combat (refused, forceable), window, way back. */
export async function askBack(scene, trapId) {
  try {
    const backup = readTrapBackup(scene, trapId);
    if ( !backup ) throw new Error(loc("TrapConvert.NoCopy"));
    const trap = convertedTrap(scene, trapId);
    if ( trap ) settingsWindow(trap);
    const gate = await combatGate(scene);
    if ( !gate.go || !(await confirmBack({ name: backup.name, deleted: !trap, added: addedElements(scene, trapId) })) ) return false;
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

/** The GM's « Forget the old token »: the copy goes, the zone trap stays as it is. */
export async function askForget(scene, trapId) {
  try {
    const backup = readTrapBackup(scene, trapId);
    if ( !backup ) throw new Error(loc("TrapConvert.NoCopy"));
    if ( !(await confirmForget({ name: backup.name })) ) return false;
    await removeTrapBackup(scene, trapId);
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
 * connected — end on the trap token; the GMs are told. Resolves to how many.
 */
export async function repairConversions() {
  if ( !game.user.isGM ) return 0;
  let count = 0;
  for ( const scene of game.scenes ) {
    for ( const { id, name, pending } of trapBackups(scene) ) {
      if ( !pending ) continue;
      const mine = pending === game.user.id;
      if ( !mine && !(game.users.activeGM?.isSelf && !game.users.get(pending)?.active) ) continue;
      const data = { name, scene: scene.name };
      let text;
      try { text = (await putTokenBack(scene, id)) ? loc("TrapConvert.Repaired", data) : loc("TrapConvert.RepairedPartly", data); }
      catch(err) { text = loc("TrapConvert.NotRepaired", data); log.warn(`trap token ${name}: not put back:`, err.message); }
      count++;
      await ChatMessage.implementation.create({
        whisper: game.users.filter(u => u.isGM).map(u => u.id), flags: { [MODULE_ID]: { trapRepaired: id } },
        content: `<p><i class="fa-solid fa-triangle-exclamation"></i> ${foundry.utils.escapeHTML(text)}</p>`
      });
    }
  }
  return count;
}
