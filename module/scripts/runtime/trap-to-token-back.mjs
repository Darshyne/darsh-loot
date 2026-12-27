/**
 * TRP-154: from a trap token back to the zone trap it was converted from — the GM's « Back to the zone trap », a conversion that failed,
 * one cut short by a reload — and « Forget the old zone trap ». The zone trap comes back as the copy has it, with its regions and its
 * origin where they were; what was changed on the token since is lost, and the question says so.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { operation } from "../adapter/ledger.mjs";
import { zoneCopy, zoneCopies, readZoneBackup, markZoneBackup, removeZoneBackup } from "../adapter/zone-backup.mjs";
import { confirmToZone, confirmForgetZone } from "../apps/trap-convert-dialog.mjs";
import { settingsWindow, putElementBack } from "./trap-convert-back.mjs";
import { WRITE, sure, remove, retargetLevers, levelsLeft } from "./trap-convert-writes.mjs";
import { tellGMs } from "./feedback.mjs";

const drop = (scene, id) => sure(() => removeZoneBackup(scene, id), () => !zoneCopy(scene, id));

/**
 * The token is there, out of play: the zone trap goes and the token takes its place. Every step looks at the scene first, so a change cut
 * short ends here as well.
 */
export async function finishToken(scene, backup) {
  const token = scene.tokens.get(backup.id), region = scene.regions.get(backup.region);
  const uuid = `${scene.uuid}.Region.${backup.region}.RegionBehavior.${backup.trap._id}`;
  await retargetLevers(uuid, token.uuid);
  const behavior = region?.behaviors.get(backup.trap._id);
  if ( behavior ) await sure(() => behavior.delete(WRITE()), () => !region.behaviors.has(backup.trap._id));
  if ( backup.source ) await remove(scene, "Region", backup.source._id);
  if ( backup.tile ) await remove(scene, "Tile", backup.tile._id);
  const known = token.getFlag(MODULE_ID, "trapShown") === true;
  // Not `dloTrapDelete`: the active GM then lays its relay, avoids it once spotted…, as for any trap token changed.
  await sure(() => token.update({ [`flags.${MODULE_ID}.trap.masked`]: backup.masked, hidden: backup.masked || !known,
    ...(backup.masked ? {} : { [`flags.${MODULE_ID}.trapMaskWas`]: new foundry.data.operators.ForcedDeletion() }) }, { dloTrapMask: true, dloNoFollow: true, isUndo: true }),
  () => (token.getFlag(MODULE_ID, "trap").masked === backup.masked) && (token.hidden === (backup.masked || !known)));
  await sure(() => markZoneBackup(scene, backup.id, null), () => !zoneCopy(scene, backup.id)?.pending);
}

/** Why the zone trap cannot come back, or null: the levels it or a piece of it was on are all gone. */
function lost(scene, backup) {
  const nowhere = data => !!data?.levels?.length && !levelsLeft(scene, data).length;
  return [...backup.regions, backup.source, backup.tile].some(nowhere) ? loc("TrapToToken.BackNoLevel", { name: backup.name }) : null;
}

/**
 * The zone trap back in the token's place, whatever is on the scene now; the copy goes last. The zone is out of play until the token is
 * gone: one trap at a time, and nothing concealed shows in between.
 */
export async function restoreZone(scene, id) {
  const backup = readZoneBackup(scene, id);
  if ( !backup ) {
    if ( zoneCopy(scene, id) ) throw new Error(loc("TrapToToken.Unreadable"));
    return;   // the copy was never written: nothing was touched
  }
  const reason = lost(scene, backup);
  if ( reason ) throw new Error(reason);
  await operation({ label: loc("TrapToToken.BackLabel", { name: backup.name }), journal: false, secret: true }, async steps => {
    let undone = true;
    const op = { did: (text, undo) => steps.did(text, async () => {
      try { await undo(); }
      catch(err) { undone = false; throw err; }
    }) };
    // Undone last. The mark stays when anything could not be put back: the next load then finishes the way back.
    const prior = backup.pending?.to ?? null, marked = to => (zoneCopy(scene, id)?.pending?.to ?? null) === to;
    op.did(loc("TrapConvert.DidMark"), () => (undone ? sure(() => markZoneBackup(scene, id, prior), () => marked(prior)) : null));
    await sure(() => markZoneBackup(scene, id, "zone"), () => marked("zone"));
    for ( const data of backup.regions ) await putElementBack(scene, op, "Region", data);
    if ( backup.tile ) await putElementBack(scene, op, "Tile", backup.tile);
    if ( backup.source ) await putElementBack(scene, op, "Region", backup.source);
    const region = scene.regions.get(backup.region), trapId = backup.trap._id;
    if ( !region.behaviors.has(trapId) ) {
      const data = foundry.utils.deepClone(backup.trap);
      data.system.masked = true;
      op.did(loc("TrapToToken.DidZone"), () => sure(() => region.behaviors.get(trapId).delete(WRITE()), () => !region.behaviors.has(trapId)));
      await sure(() => region.createEmbeddedDocuments("RegionBehavior", [data], WRITE({ keepId: true })), () => region.behaviors.has(trapId));
    }
    const from = `${scene.uuid}.Token.${id}`, to = region.behaviors.get(trapId).uuid;
    op.did(loc("TrapToToken.DidLevers"), () => (scene.tokens.has(id) ? retargetLevers(to, from) : null));
    await retargetLevers(from, to);
    if ( scene.tokens.has(id) ) await remove(scene, "Token", id);
  });
  const trap = scene.regions.get(backup.region).behaviors.get(backup.trap._id);
  const masked = backup.trap.system.masked === true;
  await sure(() => trap.update({ "system.masked": masked }, WRITE()), () => trap.system.masked === masked);
  // The region under the token: with `dloTrapDelete` the active GM leaves it to the gesture.
  for ( const auto of scene.regions.filter(r => r.getFlag(MODULE_ID, "trapToken") === id) ) await remove(scene, "Region", auto.id);
  await drop(scene, id);
}

const name = copy => foundry.utils.escapeHTML(copy.name);

/** Is this copy's change being written by another connected GM? */
const underWay = copy => !!copy.pending && (copy.pending.user !== game.user.id) && !!game.users.get(copy.pending.user)?.active;

async function asked(what, scene, id, ask, act) {
  try {
    const copy = zoneCopy(scene, id);
    if ( !copy ) throw new Error(loc("TrapToToken.NoCopy"));
    if ( underWay(copy) ) throw new Error(loc("TrapToToken.UnderWay"));
    if ( !(await ask(copy)) ) return false;
    await act(copy);
    log.info(`trap token ${copy.name}: ${what}`);
    return true;
  } catch(err) {
    log.warn(`trap token, ${what}:`, err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    return false;
  }
}

/** The GM's « Back to the zone trap ». */
export const askToZone = (scene, id) => asked("back to its zone trap", scene, id, confirmToZone, async copy => {
  const token = scene.tokens.get(id);
  if ( token ) await settingsWindow(token)?.cancel();
  await restoreZone(scene, id);
  ui.notifications.info(loc("TrapToToken.BackDone", { name: name(copy) }));
});

/** The GM's « Forget the old zone trap »: the copy goes, the token stays as it is. */
export const askForgetZone = (scene, id) => asked("its old zone trap forgotten", scene, id, confirmForgetZone, async copy => {
  await drop(scene, id);
  ui.notifications.info(loc("TrapToToken.ForgetDone", { name: name(copy) }));
});

/** On a trap token converted from a zone (runtime/trap-token-menu.mjs). */
export function zoneCopyEntries(h) {
  if ( (h?.kind !== "token") || !zoneCopy(h.scene, h.doc.id) ) return [];
  return [{ icon: "fa-solid fa-rotate-left", label: loc("TrapToToken.BackMenu"), run: () => askToZone(h.scene, h.doc.id) },
    { icon: "fa-solid fa-eraser", label: loc("TrapToToken.ForgetMenu"), run: () => askForgetZone(h.scene, h.doc.id) }];
}

/**
 * At world load, at a GM: a change a reload cut short is ended — towards the token when it is there, else on the zone trap — and the GMs
 * are told. The copy of a token deleted since goes too, at the active GM: kept until then, for « Restore the trap ».
 */
export async function repairZoneConversions() {
  if ( !game.user.isGM ) return 0;
  const active = game.users.activeGM?.isSelf === true, ended = [];
  for ( const scene of game.scenes ) {
    for ( const { id, name, pending } of zoneCopies(scene) ) {
      const data = { name, scene: scene.name };
      try {
        if ( !pending ) {
          if ( active && !scene.tokens.has(id) ) await drop(scene, id);
          continue;
        }
        if ( (pending.user !== game.user.id) && (!active || game.users.get(pending.user)?.active) ) continue;
        const backup = readZoneBackup(scene, id);
        if ( (pending.to === "token") && scene.tokens.has(id) && backup ) {
          await finishToken(scene, backup);
          ended.push(loc("TrapToToken.RepairedToken", data));
        } else if ( pending.to === "token" ) await drop(scene, id);   // cut before the token was made: the zone trap was not touched
        else {
          await restoreZone(scene, id);
          ended.push(loc("TrapToToken.RepairedZone", data));
        }
      } catch(err) {
        log.warn(`trap ${name}: its conversion was not ended:`, err.message);
        ended.push(loc("TrapToToken.NotRepaired", data));
      }
    }
  }
  if ( ended.length ) tellGMs(ended.join(" "), { permanent: true });
  return ended.length;
}

