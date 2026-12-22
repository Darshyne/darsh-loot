/**
 * TRP-117: « Save » of a trap window that holds a simple trap's form. The trap's actor is made here, never before: « Cancel » leaves
 * nothing. A « Save » that fails afterwards takes it away again.
 */
import { log } from "../shared.mjs";
import { setDraftValue } from "../core/trap-draft.mjs";
import { createSimpleTrap } from "../adapter/simple-trap.mjs";

/**
 * @param {object|null} simple   what the form asks (apps/trap-editor-simple.mjs `checkSimple`): `{ values, name, made }`, `made(uuid)`
 *   being told once everything is saved
 * @param {object} draft
 * @param {(draft: object) => Promise<boolean>} save   the window's usual « Save »
 * @returns {Promise<boolean>}
 */
export async function saveSimple(simple, draft, save) {
  if ( !simple ) return save(draft);
  if ( !game.user.isGM ) return false;
  const actor = await createSimpleTrap(simple.values, simple.name);
  if ( !actor ) return false;   // refused by another module's hook
  let saved = false;
  try { saved = await save(setDraftValue(setDraftValue(draft, "actor", actor.uuid), "activity", "")); }
  finally { if ( !saved ) await actor.delete().catch(err => log.warn("simple trap: its actor stays:", err.message)); }
  if ( saved ) simple.made(actor.uuid);
  return saved;
}
