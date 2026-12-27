/**
 * Lot 4d (TRP-42, TRP-43, TRP-94): the trap window's « Export » and « Import » as Foundry gestures — the file downloaded through Foundry's
 * own helper, a file's actor link looked up in this world. The format is core/trap-export.mjs; what a file says of the actor (a link
 * or a name, never its data), core/trap-export-link.mjs. Nothing is written by an import: it fills the window's draft; « Save » writes.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { exportTrap, exportFileName, keepChecks } from "../core/trap-export.mjs";
import { draftChanges } from "../core/trap-draft.mjs";
import { sourcesOf } from "../core/trap-export-link.mjs";
import { leftOutText } from "../apps/trap-import-dialog.mjs";
import { sourceToConvert } from "./trap-source-region.mjs";

/**
 * What the file needs to know of the trap actor: its UUID, name and recorded sources.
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
  return { uuid: base.uuid, name: base.name, sources: [...sourcesOf(base), ...sourcesOf(actor)] };
}

/** Does the file hold text the GM typed (hidden texts, the handout's caption)? Premium text there cannot be detected. */
const typedText = file => [file.settings?.hidden?.text, file.settings?.source?.hidden?.text, file.handout?.caption]
  .some(v => (typeof v === "string") && v.trim());

/**
 * « Export »: downloads the trap's file (TRP-43).
 * @param {object} carrier  adapter/trap-carrier.mjs `carrierOf`
 * @param {object} draft    the window's draft as it is now (unsaved changes included)
 * @param {string} name     the trap's name as the window shows it
 * @param {object|string|null} [area]  the window's layout, « custom », or null (apps/trap-editor-area.mjs `exportedArea`)
 */
export async function exportTrapFile(carrier, draft, name, area=null) {
  const actor = await actorInfo(carrier, draft);
  const version = game.modules.get(MODULE_ID)?.version ?? "";
  const file = exportTrap(draft, { name, actor, area, version });
  foundry.utils.saveDataToFile(JSON.stringify(file, null, 2), "application/json", exportFileName(name));
  const how = file.actor?.link ? "link" : file.actor ? "name" : "none";
  log.info(`trap export: ${carrier.kind} ${carrier.doc.uuid} → ${exportFileName(name)} (actor: ${how}; left out: ${file.left.join(", ") || "nothing"})`);
  const key = file.actor?.link ? "TrapExport.DoneLink" : file.actor ? "TrapExport.DoneName" : "TrapExport.Done";
  // Names are text (a label may come from an imported file): escaped, since Foundry's notification keeps a built message's HTML.
  const esc = s => foundry.utils.escapeHTML(String(s));
  const parts = [loc(key, { name: esc(name || "—"), actor: esc(file.actor?.name || "—") }), leftOutText(file.left)];
  const warn = (file.actor && !file.actor.link) || typedText(file);
  if ( warn ) parts.push(loc("TrapExport.Warn"));
  ui.notifications.info(parts.filter(Boolean).join(" "), { permanent: warn });
  return file;
}

/**
 * Looks up a file's actor link in this world: it must be an Actor of a compendium that is here.
 * @returns {Promise<{ actor: string|null, activities: Set<string>|null }>}  the UUID to put in « Which trap » and its activity ids,
 *   or nulls
 */
export async function resolveImport(file) {
  const uuid = file.actor?.link?.uuid;
  if ( (typeof uuid !== "string") || !uuid.startsWith("Compendium.") ) return { actor: null, activities: null };
  let doc = null;
  try { doc = await fromUuid(uuid); }
  catch(err) { log.warn("trap import: link not read", uuid, err.message); }
  if ( (doc?.documentName !== "Actor") || !doc.pack ) return { actor: null, activities: null };
  const activities = new Set(doc.items.contents.flatMap(item => [...(item.system.activities?.keys?.() ?? [])]));
  return { actor: uuid, activities };
}

/**
 * « Save » of the trap window: what changed since it opened, written by `save` (runtime/trap-editor.mjs `saveTrap`). After an import,
 * the DCs the file brought are kept against the actor's text (core/trap-export.mjs `keepChecks`, lot 4d review §3).
 * @param {object} carrier
 * @param {object} initial   the draft read when the window opened
 * @param {object} draft     the draft to save
 * @param {{ area?: object|null, imported?: string[] }} options  `area`: lot 4b's area, when it changed; `trigger`: a trap token's trigger layout, likewise (TRP-156); `imported`: the DC fields an
 *   import set
 * @param {(changes: object, extra: { draft: object, area: object|null }) => Promise<boolean>} save
 * @returns {Promise<boolean>} saved (true also when nothing changed). A trap whose origin is still a tile the module made is written even
 *   unchanged: « Save » gives it its source region (TRP-130)
 */
export async function saveDraft(carrier, initial, draft, { area=null, trigger=null, imported=[] }={}, save) {
  const changes = keepChecks(carrier.kind, draftChanges(carrier.kind, initial, draft), draft, { imported });
  if ( !Object.keys(changes).length && !area && !trigger && !sourceToConvert(carrier, draft) ) return true;
  return save(changes, { draft, area, trigger });
}
