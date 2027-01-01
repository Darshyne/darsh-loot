/**
 * Lot 3a (TRP-09, TRP-10, TRP-83, TRP-84): deleting any element of a trap deletes the whole trap, after the GM's confirmation.
 *
 * On the client that deletes (only a GM deletes regions, tiles, walls; a trap token is the GM's), `preDelete…` of an element is refused
 * and the confirmation opens (apps/trap-delete-dialog.mjs); on yes, the plan (core/trap-group.mjs `deletionPlan`) is written with the
 * option `dloTrapDelete`, which this file lets through and the « zone and its tile » cascade (runtime/tile-zone.mjs) and the trap
 * token's own region (runtime/trap-tokens.mjs) leave alone: the plan already holds what goes with what. A trapped container or door
 * is never deleted this way: only its trap is turned off.
 *
 * Before writing, each deleted document is copied (`toObject()`); the GM gets a private message with a « Restore the trap » button,
 * valid 10 minutes, that recreates everything with the same ids (so every link between the elements still holds). The copies live in
 * this client's memory only: after a reload the message still names what was deleted, and says it can no longer be restored. Foundry's Ctrl+Z is left as it is.
 *
 * Only explicit deletions ask (the core calls `preDelete…` for the ids named, not for the children of a deleted scene). Code that
 * deletes an element on purpose and must not wait for a window passes `dloTrapAsk: false` (adapter/drop.mjs, an emptied pile).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route, routeClaim } from "./router.mjs";
import { deletionPlan, RESTORE_ORDER, RESTORE_MS } from "../core/trap-group.mjs";
import { carriesTrap } from "../core/trap-carrier.mjs";
import { trapsOfElement, sceneTrapGroups, outsideUsers, sceneOf } from "../adapter/trap-group.mjs";
import { convertedTrap } from "../adapter/trap-backup.mjs";
import { rivalCopy } from "./trap-convert-writes.mjs";
import { operation } from "../adapter/ledger.mjs";
import { confirmTrapDelete } from "../apps/trap-delete-dialog.mjs";
import { TrapEditor } from "../apps/trap-editor.mjs";
import { copiesOf, tellCopies } from "./trap-copies.mjs";
import { sendBare, fillMessage, noButton, messageInfo, DELETED, KEPT } from "./gm-message.mjs";

/** What our own writes carry: a fresh object per write, since the core writes into the options it is given. */
const options = () => ({ dloTrapDelete: true, dloNoFollow: true });
const DOCS = ["Region", "RegionBehavior", "Tile", "Token", "Wall"];

/** Copies kept for « Restore the trap »: id → { until, scene, docs: [{ documentName, parent, data }], disabled: [{ uuid, kind, data }] }. */
const snapshots = new Map();
let lastSnapshot = 0;

/* -------------------------------------------- */
/*  Refuse, ask, then delete the whole trap     */
/* -------------------------------------------- */

/** Elements refused in the same moment (a selection deleted with the Delete key): one window for all of them. */
let pending = null;

function onPreDelete(doc, options, userId) {
  if ( options?.dloTrapDelete || (options?.dloTrapAsk === false) || options?.isUndo || !game.user.isGM || (userId !== game.user.id) ) return undefined;
  if ( !trapsOfElement(doc).length ) return undefined;
  const scene = sceneOf(doc);
  if ( !pending || (pending.scene !== scene) ) {
    pending = { scene, starts: new Set() };
    const batch = pending;
    setTimeout(() => { if ( pending === batch ) pending = null; askAndDelete(batch.scene, { starts: [...batch.starts] }).catch(err => log.warn("trap deletion:", err.message)); }, 0);
  }
  pending.starts.add(doc.uuid);
  return false;
}

/** The plan for these documents (`starts`) or these traps (`whole`, their carriers' uuids) of a scene, read as the scene is now. */
export function planTrapDeletion(scene, { starts=[], whole=[] }={}) {
  return deletionPlan({ starts, whole, traps: sceneTrapGroups(scene).traps, others: outsideUsers(scene) });
}

/**
 * Ask the GM, then delete the whole trap. Returns whether it was deleted: false when there was nothing to delete or the GM said no
 * (the trap window then stays open — lot 4c, TRP-68). The windows open on the deleted traps close, and take back what they draw on
 * the scene; `own`: the carrier's uuid of the window whose trash asked, which closes by itself.
 */
export async function askAndDelete(scene, what, own=null) {
  const plan = planTrapDeletion(scene, what);
  if ( !plan ) return false;
  if ( !(await confirmTrapDelete(plan, copiesOf(scene, plan.traps).map(c => c.name))) ) {
    ui.notifications.info(loc("TrapDelete.Cancelled"));
    return false;
  }
  await deleteTrapPlan(scene, plan);
  for ( const { uuid } of plan.traps ) if ( uuid !== own ) await TrapEditor.open.get(uuid)?.close();
  return true;
}

/** The GM's right-click entry on a trap (runtime/traps.mjs `gmTrapEntries`): the same confirmation, then the whole trap. */
export function deleteTrapEntry(h) {
  return { icon: "fa-solid fa-trash", label: loc("TrapDelete.Menu"),
    run: () => askAndDelete(h.scene, { whole: [h.uuid] }).catch(err => {
      log.warn("trap deletion:", err.message);
      ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    }) };
}

/**
 * Writes a deletion plan: containers and doors turned off, then the documents deleted, one write per kind (a failure puts back what
 * was done). Returns the id of the copy kept for « Restore the trap ».
 */
export async function deleteTrapPlan(scene, plan) {
  const docs = plan.remove.map(e => fromUuidSync(e.uuid, { strict: false })).filter(Boolean);
  const disabled = plan.disable.map(d => ({ ...d, doc: fromUuidSync(d.uuid, { strict: false }) })).filter(d => d.doc)
    .map(d => ({ ...d, data: trapData(d.doc) }));
  const id = `${Date.now()}-${++lastSnapshot}`;
  const snapshot = {
    until: Date.now() + RESTORE_MS, scene: scene.id, names: plan.traps.map(t => t.name).filter(Boolean),
    docs: docs.map(d => ({ documentName: d.documentName, parent: (d.documentName === "RegionBehavior") ? d.parent.id : null, data: d.toObject() })),
    disabled: disabled.map(d => ({ uuid: d.uuid, kind: d.kind, data: d.data }))
  };
  const copies = copiesOf(scene, plan.traps);   // lot 5d: traps made from a token whose copy is kept
  snapshot.converted = copies.map(c => ({ token: c.token._id, ids: [c.id, c.made.tile, c.made.area] }));
  snapshots.set(id, snapshot);
  setTimeout(() => snapshots.delete(id), RESTORE_MS);
  try {
    await operation({ label: loc("TrapDelete.Title"), journal: false, secret: true }, async op => {
      for ( const d of disabled ) {
        await d.doc.update(turnOff(d.kind), options());
        op.did(loc("TrapDelete.Op.TurnedOff", { name: d.name || d.uuid }), () => d.doc.update(restoreTrapData(d.kind, d.data), options()));
      }
      for ( const documentName of DOCS ) {
        if ( !(await deleteKind(scene, documentName, docs)) ) continue;
        op.did(loc("TrapDelete.Op.Deleted", { type: loc(`TrapDelete.Type.${documentName}`) }),
          () => recreate(scene, documentName, snapshot.docs.filter(d => d.documentName === documentName)));
      }
    });
  } catch(err) {
    snapshots.delete(id);
    throw err;
  }
  log.info(`trap deleted: ${snapshot.names.join(", ") || plan.traps.length} (${docs.length} document(s), ${disabled.length} turned off)`);
  ui.notifications.info(loc("TrapDelete.Done", { count: plan.traps.length }));
  await restoreMessage(id, snapshot);
  await tellCopies(scene, copies);
  return id;
}

/** Deletes the documents of one kind (behaviors: per region), skipping those already gone. Returns whether anything was deleted. */
async function deleteKind(scene, documentName, docs) {
  const mine = docs.filter(d => d.documentName === documentName);
  let done = false;
  if ( documentName === "RegionBehavior" ) {
    for ( const region of new Set(mine.map(b => b.parent)) ) {
      const ids = mine.filter(b => (b.parent === region) && region.behaviors.has(b.id)).map(b => b.id);
      if ( ids.length ) { await region.deleteEmbeddedDocuments("RegionBehavior", ids, options()); done = true; }
    }
    return done;
  }
  const ids = mine.map(d => d.id).filter(i => scene.getEmbeddedCollection(documentName).has(i));
  if ( ids.length ) { await scene.deleteEmbeddedDocuments(documentName, ids, options()); done = true; }
  return done;
}

/**
 * Recreates copied documents of one kind with their ids, skipping those that exist. A behavior goes back under its region only: returns
 * whether every document has its place again, false when such a region is gone.
 */
async function recreate(scene, documentName, entries) {
  if ( documentName !== "RegionBehavior" ) {
    const missing = entries.filter(d => !scene.getEmbeddedCollection(documentName).has(d.data._id));
    if ( missing.length ) await scene.createEmbeddedDocuments(documentName, missing.map(d => foundry.utils.deepClone(d.data)), { keepId: true, ...options() });
    return true;
  }
  let all = true;
  for ( const regionId of new Set(entries.map(d => d.parent)) ) {
    const region = scene.regions.get(regionId);
    if ( !region ) { log.warn(`trap restore: region ${regionId} is gone, its behaviors were not restored`); all = false; continue; }
    const missing = entries.filter(d => (d.parent === regionId) && !region.behaviors.has(d.data._id));
    if ( missing.length ) await region.createEmbeddedDocuments("RegionBehavior", missing.map(d => foundry.utils.deepClone(d.data)), { keepId: true, ...options() });
  }
  return all;
}

/** The settings of a container's, a door's or a kept trap token's trap, as stored. */
function trapData(doc) {
  const inFlags = ["Wall", "Token"].includes(doc.documentName);
  return foundry.utils.deepClone(inFlags ? (doc._source.flags?.[MODULE_ID]?.trap ?? {}) : (doc._source.system?.trap ?? {}));
}

const prefixOf = kind => (["door", "token"].includes(kind) ? `flags.${MODULE_ID}.trap` : "system.trap");

/**
 * Turn a container's or a door's trap off and drop its links (TRP-10): the container or door itself stays. A kept trap token only stops
 * being a trap; it stays an object on the map (its own region goes with the plan, runtime/trap-tokens.mjs leaves it to the plan).
 */
const turnOff = kind => ((kind === "token") ? { [`${prefixOf(kind)}.enabled`]: false }
  : { [`${prefixOf(kind)}.enabled`]: false, [`${prefixOf(kind)}.effectRegion`]: null, [`${prefixOf(kind)}.source.uuid`]: null });
const restoreTrapData = (kind, data) => ({ [prefixOf(kind)]: data });

/* -------------------------------------------- */
/*  Restore the trap (TRP-84)                   */
/* -------------------------------------------- */

/** The names of a deletion, kept by this browser tab only: they outlive a reload, unlike the copies, and no other client gets them. */
const namesKey = id => `${MODULE_ID}.deleted.${id}`;
function storedNames(id) {
  try { return JSON.parse(sessionStorage.getItem(namesKey(id))); }
  catch(err) { log.info("names of a deleted trap:", err.message); return null; }
}

/** The message with « Restore the trap » (runtime/gm-message.mjs: no name in it). */
async function restoreMessage(id, snapshot) {
  try { sessionStorage.setItem(namesKey(id), JSON.stringify(snapshot.names)); }
  catch(err) { log.info("names of a deleted trap not kept:", err.message); }   // refused by the browser: the bare sentence after a reload
  return sendBare({ [DELETED]: { id, until: snapshot.until } });
}

/** Lot 5d: a deleted zone trap whose trap token was put back meanwhile, or replaced again since, is not restored beside it. */
export function dropPutBack(scene, snapshot) {
  const ids = new Set((snapshot.converted ?? []).filter(c => scene.tokens.has(c.token) || rivalCopy(scene, c.ids[0], c.token)).flatMap(c => c.ids).filter(Boolean));
  if ( !ids.size ) return;
  snapshot.docs = snapshot.docs.filter(d => !ids.has(d.data._id));
  for ( const { data } of snapshot.docs ) if ( data.behaviors ) data.behaviors = data.behaviors.filter(b => !ids.has(b._id));
}

/** Recreates what a deletion removed, with the same ids, and puts the containers' and doors' traps back. */
export async function restoreTrap(id) {
  const snapshot = snapshots.get(id);
  const scene = game.scenes.get(snapshot?.scene ?? "");
  if ( !snapshot || !scene || (Date.now() > snapshot.until) ) {
    ui.notifications.warn(loc("TrapDelete.Expired"));
    return false;
  }
  dropPutBack(scene, snapshot);
  // The copy is dropped only once everything is back: a failed restore can be tried again (each step skips what exists).
  const failed = [];
  for ( const documentName of RESTORE_ORDER ) {
    try { if ( !(await recreate(scene, documentName, snapshot.docs.filter(d => d.documentName === documentName))) ) failed.push(loc("TrapDelete.RegionGone")); }
    catch(err) { log.warn(`trap restore (${documentName}):`, err.message); failed.push(loc(`TrapDelete.Type.${documentName}`)); }
  }
  for ( const d of snapshot.disabled ) {
    if ( d.restored ) continue;
    const doc = fromUuidSync(d.uuid, { strict: false });
    // TRP-110: a new trap was put on this door or container since; the old one does not overwrite it.
    if ( doc && (d.kind !== "token") && carriesTrap(trapData(doc)) ) { failed.push(loc("TrapCreate.AlreadyTrapped")); continue; }
    try { if ( doc ) await doc.update(restoreTrapData(d.kind, d.data), options()); d.restored = true; }
    catch(err) { log.warn("trap restore (turned off):", err.message); failed.push(d.name || d.uuid); }
  }
  if ( failed.length ) {
    ui.notifications.warn(loc("TrapDelete.RestoreFailed", { what: failed.join(", ") }));
    return false;
  }
  snapshots.delete(id);
  log.info(`trap restored: ${snapshot.names.join(", ")}`);
  ui.notifications.info(loc("TrapDelete.Restored"));
  await dropMessages(id, snapshot);
  return true;
}

/** The trap is back: the messages that say it was deleted go, and so do those about the kept copy of its token. */
async function dropMessages(id, snapshot) {
  const back = new Set((snapshot.converted ?? []).map(c => c.ids[0]).filter(trapId => convertedTrap(game.scenes.get(snapshot.scene), trapId)));
  const stale = game.messages.filter(m => {
    const kept = messageInfo(m, KEPT);
    return (messageInfo(m, DELETED)?.id === id) || ((kept?.scene === snapshot.scene) && back.has(kept?.id));
  });
  try { if ( stale.length ) await ChatMessage.implementation.deleteDocuments(stale.map(m => m.id)); }
  catch(err) { log.warn("messages about a restored trap not deleted:", err.message); }
  try { sessionStorage.removeItem(namesKey(id)); }
  catch(err) { log.info("names of a deleted trap:", err.message); }   // storage refused by the browser
}

/** The button of the private message: works for 10 minutes, on the client that deleted. */
function onRenderMessage(message, html) {
  const info = messageInfo(message, DELETED);
  if ( !info || !game.user.isGM ) return;
  const live = () => snapshots.has(info.id) && (Date.now() <= info.until);
  const names = snapshots.get(info.id)?.names ?? storedNames(info.id), escape = foundry.utils.escapeHTML;
  fillMessage(html, "button.dlo-trap-restore", names && `<i class="fa-solid fa-trash"></i> ${escape(loc("TrapDelete.Message", { names: names.join(", ") || loc("TrapZone.ThisTrap") }))}`,
    !live() ? noButton(loc("TrapDelete.Expired")) : `<button type="button" class="dlo-trap-restore"><i class="fa-solid fa-rotate-left"></i> ${escape(loc("TrapDelete.RestoreButton"))}</button>`);
  const button = html.querySelector?.("button.dlo-trap-restore");
  if ( !button ) return;
  if ( !live() ) { button.disabled = true; button.dataset.tooltip = loc("TrapDelete.Expired"); return; }
  button.addEventListener("click", async () => {
    button.disabled = true;
    let done = false;
    try { done = await restoreTrap(info.id); }
    catch(err) {
      log.warn("trap restore:", err.message);
      ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    }
    if ( !done && live() ) button.disabled = false;
  });
}

/** At "init": the chat is drawn before "ready". */
export function registerTrapDeleteInit() {
  route("renderChatMessageHTML", "trap: restore button", onRenderMessage);
}

export function registerTrapDelete() {
  for ( const doc of DOCS ) routeClaim(`preDelete${doc}`, "trap: delete the whole trap", onPreDelete);
}
