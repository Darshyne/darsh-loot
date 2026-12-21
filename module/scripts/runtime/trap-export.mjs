/**
 * Lot 4d (TRP-42, TRP-43, TRP-94): the trap window's « Export » and « Import » as Foundry gestures — the file downloaded through Foundry's
 * own helper, the actor of a file looked up in this world, a hand-made actor created at « Save ». The format is core/trap-export.mjs,
 * the actor's allow-list core/trap-export-actor.mjs. Nothing is written by an import: it fills the window's draft; « Save » writes.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { exportTrap, exportFileName, keepChecks } from "../core/trap-export.mjs";
import { draftChanges, setDraftValue } from "../core/trap-draft.mjs";
import { trapActorData } from "../core/trap-export-actor.mjs";
import { leftOutText } from "../apps/trap-import-dialog.mjs";

/** A premium package: its manifest says `protected` (checked in the V14 core, `BasePackage` schema; true for the DMG, PHB, MM). */
export const isPremium = id => !!(game.modules.get(id)?.protected || ((game.system.id === id) && game.system.protected));

/**
 * What the file needs to know of the trap actor: its UUID, name, compendium source, and its data.
 * A placed token's actor is read through its world actor (the delta is the token's state, not the trap).
 */
async function actorInfo(carrier, draft) {
  let actor = carrier.actor ?? null;
  if ( !actor && draft.actor ) {
    try { actor = await fromUuid(draft.actor); }
    catch(err) { log.warn("trap export: actor not read", draft.actor, err.message); }
  }
  if ( !actor ) return null;
  const base = (actor.isToken && actor.baseActor) ? actor.baseActor : actor;
  const source = base._stats?.compendiumSource ?? actor._stats?.compendiumSource ?? null;
  return { uuid: base.uuid, name: base.name, source, data: base.toObject() };
}

/**
 * « Export »: downloads the trap's file (TRP-43).
 * @param {object} carrier  adapter/trap-carrier.mjs `carrierOf`
 * @param {object} draft    the window's draft as it is now (unsaved changes included)
 * @param {string} name     the trap's name as the window shows it
 */
export async function exportTrapFile(carrier, draft, name) {
  const actor = await actorInfo(carrier, draft);
  const version = game.modules.get(MODULE_ID)?.version ?? "";
  const file = exportTrap(draft, { name, actor, isPremium, version });
  foundry.utils.saveDataToFile(JSON.stringify(file, null, 2), "application/json", exportFileName(name));
  const how = file.actor?.link ? "link" : file.actor?.data ? "data" : "none";
  log.info(`trap export: ${carrier.kind} ${carrier.doc.uuid} → ${exportFileName(name)} (actor: ${how}; left out: ${file.left.join(", ") || "nothing"})`);
  const key = file.actor?.link ? "TrapExport.DoneLink" : file.actor?.data ? "TrapExport.DoneData" : "TrapExport.Done";
  const left = leftOutText(file.left);
  ui.notifications.info(`${loc(key, { name: name || "—" })}${left ? ` ${left}` : ""}`, { permanent: !!file.actor?.data || !!left });
  return file;
}

/**
 * Looks up a file's linked actor in this world: it must be an Actor of a compendium that is here.
 * @returns {Promise<{ actor: string|null }>}  the UUID to put in « Which trap », or null
 */
export async function resolveImport(file) {
  const uuid = file.actor?.link?.uuid;
  if ( (typeof uuid !== "string") || !uuid.startsWith("Compendium.") ) return { actor: null };
  let doc = null;
  try { doc = await fromUuid(uuid); }
  catch(err) { log.warn("trap import: link not read", uuid, err.message); }
  return { actor: ((doc?.documentName === "Actor") && doc.pack) ? uuid : null };
}

/** The world folder of imported trap actors, made once. */
async function importFolder() {
  const name = loc("TrapExport.Folder");
  const found = game.folders.find(f => (f.type === "Actor") && (f.name === name) && !f.folder);
  return found ?? Folder.implementation.create({ name, type: "Actor" });
}

/**
 * At « Save »: creates the hand-made actor a file carried (TRP-94) — always a new actor, built again from the allow-list, in the
 * « DAS · Pièges » folder. A GM only.
 * @returns {Promise<string|null>} its UUID
 */
export async function createImportedActor(data) {
  if ( !game.user.isGM ) return null;
  const clean = trapActorData(data);
  if ( !clean ) { log.warn("trap import: the file's actor is not a trap NPC"); return null; }
  const folder = await importFolder();
  const created = await Actor.implementation.create({ ...clean, folder: folder?.id ?? null });
  log.info(`trap import: actor ${created?.name} created (${created?.uuid})`);
  return created?.uuid ?? null;
}

/** A « Save » that failed after creating the imported actor: the actor goes, no orphan is left. */
export async function discardImportedActor(uuid) {
  const actor = uuid ? fromUuidSync(uuid) : null;
  if ( actor?.documentName !== "Actor" || actor.pack ) return;
  await actor.delete();
  log.info(`trap import: actor ${uuid} removed after a failed save`);
}

/**
 * « Save » of the trap window: what changed since it opened, written by `save` (runtime/trap-editor.mjs `saveTrap`). After an import,
 * the hand-made actor the file carried is created first (removed again if the save fails: no orphan), and the imported DCs are kept
 * against the actor's text (core/trap-export.mjs `keepChecks`, lot 4d review §3).
 * @param {object} carrier
 * @param {object} initial   the draft read when the window opened
 * @param {object} draft     the draft to save
 * @param {{ area?: object|null, pending?: object|null, imported?: boolean }} options  `area`: lot 4b's area, when it changed
 * @param {(changes: object, extra: { draft: object, area: object|null }) => Promise<boolean>} save
 * @returns {Promise<boolean>} saved (true also when nothing changed)
 */
export async function saveDraft(carrier, initial, draft, { area=null, pending=null, imported=false }={}, save) {
  let next = draft, created = null;
  if ( pending ) {
    created = await createImportedActor(pending);
    if ( !created ) return false;
    next = setDraftValue(draft, "actor", created);
  }
  const changes = keepChecks(carrier.kind, draftChanges(carrier.kind, initial, next), next, { imported });
  if ( !Object.keys(changes).length && !area ) return true;
  let saved = false;
  try { saved = await save(changes, { draft: next, area }); }
  finally {
    if ( !saved && created ) await discardImportedActor(created).catch(err => log.warn("trap import: actor not removed:", err.message));
  }
  return saved;
}
