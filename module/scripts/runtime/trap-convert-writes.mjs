/**
 * Lot 5d: the writes shared by the replacement of a trap token (runtime/trap-convert.mjs) and its way back (trap-convert-back.mjs).
 *
 * Another module may veto a write (a `pre…` hook answering false): Foundry then does nothing and says nothing. The server may also
 * apply one and answer with an error. Two traps, or none, would follow: so every write here goes through `sure`, which looks at the
 * scene rather than at the answer.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { markTrapBackup, readTrapBackup, removeTrapBackup, trapCopy } from "../adapter/trap-backup.mjs";
import { MECHANISM_ZONE } from "../adapter/zone-behaviors.mjs";
import { retargetTrapActions } from "../core/trap-convert.mjs";

/**
 * What every write here carries: no whole-trap deletion window, the token taken as given (runtime/trap-tokens.mjs), no follow, no
 * Ctrl+Z history. A new object each call: the core writes into it.
 */
export const WRITE = (extra={}) => ({ dloTrapDelete: true, dloNoFollow: true, isUndo: true, ...extra });

/** Run a write unless it is already done, then check it is: `done` reads the scene. Throws the write's own error, or says it was vetoed. */
export async function sure(run, done) {
  if ( done() ) return;
  let error = null;
  try { await run(); }
  catch(err) { error = err; }
  if ( !done() ) throw error ?? new Error(loc("TrapConvert.Vetoed"));
}

/** Mark the copy as under way (`user`) or over (null). Nothing to mark once the copy is gone. */
export const mark = (scene, id, user) => sure(() => markTrapBackup(scene, id, user), () => {
  const copy = trapCopy(scene, id);
  return !copy || (copy.pending === user);
});

/** The copy, gone. */
export const dropCopy = (scene, id) => sure(() => removeTrapBackup(scene, id), () => !trapCopy(scene, id));

/** Delete a region, tile or token of the scene. */
export const remove = (scene, type, id) => sure(() => scene.deleteEmbeddedDocuments(type, [id], WRITE()), () => !scene.getEmbeddedCollection(type).has(id));

/** Create one with its id. */
export const make = (scene, type, data, extra={}) => sure(
  () => scene.createEmbeddedDocuments(type, [foundry.utils.deepClone(data)], WRITE({ keepId: true, ...extra })),
  () => scene.getEmbeddedCollection(type).has(data._id));

/** The levers of every scene that set off `from` set off `to`. */
export async function retargetLevers(from, to) {
  for ( const scene of game.scenes ) {
    for ( const region of scene.regions ) {
      for ( const b of region.behaviors ) {
        if ( b.type !== MECHANISM_ZONE ) continue;
        const actions = () => retargetTrapActions(b._source.system.actions, from, to);
        await sure(() => b.update({ "system.actions": actions() }, WRITE()), () => !actions());
      }
    }
  }
}

/* ---- The regions attached to the token ---- */

const attachedTo = region => region._source.attachment?.token ?? null;

/** The regions that follow this token: the core deletes them with it, without waiting (documents/token.mjs `_onDeleteOperation`). */
export const attachedRegions = token => token.parent.regions.filter(r => attachedTo(r) === token.id);

const attach = (region, token) => sure(() => region.update({ attachment: { token } }, WRITE({ dloTrapMask: true })), () => attachedTo(region) === token);

/** Before the token goes: its regions stay on the scene, where they are. */
export async function detachRegions(token) {
  for ( const region of attachedRegions(token) ) await attach(region, null);
}

/** The token is there: the regions that followed it do so again. Those deleted since the replacement come back first, as copied. */
export async function attachRegionsBack(scene, backup) {
  for ( const id of backup.attached ) {
    if ( !scene.regions.has(id) ) {
      const data = backup.named.find(n => n.data._id === id)?.data;
      if ( !data ) continue;
      await make(scene, "Region", { ...data, attachment: { token: null } });
    }
    await attach(scene.regions.get(id), backup.token._id);
  }
}

/** The copy of another replacement of the same token, or null: two GMs asked for it at the same time. */
export function rivalCopy(scene, id, tokenId, which=() => true) {
  for ( const other of Object.keys(scene.getFlag(MODULE_ID, "trapBackups") ?? {}) ) {
    const copy = (other === id) ? null : readTrapBackup(scene, other);
    if ( (copy?.token._id === tokenId) && which(copy) ) return copy;
  }
  return null;
}
