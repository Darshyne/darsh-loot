/**
 * The writes shared by the traps that change form: a zone trap converted into a token and back (runtime/trap-to-token.mjs), and the way
 * back from a token replaced by a zone trap in 0.28.0 (runtime/trap-convert-back.mjs, lot 5d).
 *
 * Another module may veto a write (a `pre…` hook answering false): Foundry then does nothing and says nothing. The server may also
 * apply one and answer with an error. Two traps, or none, would follow: so every write here goes through `sure`, which looks at the
 * scene rather than at the answer.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { markTrapBackup, readTrapBackup, removeTrapBackup, trapCopy, convertedTrap } from "../adapter/trap-backup.mjs";
import { otherUser } from "../adapter/trap-alone.mjs";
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

/** The replacements and ways back this client is writing now, by copy id. */
export const running = new Set();

/** Is this copy's replacement, or way back, being written: here, or by another connected user? If not, a mark on it is a leftover. */
export const underWay = copy => !!copy && (running.has(copy.id)
  || (!!copy.pending && (copy.pending !== game.user.id) && !!game.users.get(copy.pending)?.active));

/**
 * The token is gone and its zone trap is there: the end of a replacement. The zone trap on, the region under the token kept as one of
 * its own or removed, then the mark. Also how one cut short ends when its token cannot come back, or is to be forgotten.
 */
export async function finishZone(scene, backup) {
  const trap = convertedTrap(scene, backup.id);
  await sure(() => trap.update({ disabled: false }, WRITE()), () => !trap.disabled);
  const auto = scene.regions.get(backup.region?._id);
  // Kept too when something else came to use it since: a repair at world load can end here long after.
  if ( auto && ((trap.parent === auto) || (trap.system.triggerRegion === auto.uuid) || otherUser(auto, trap.uuid)) ) {
    await sure(() => auto.update({ [`flags.${MODULE_ID}.-=trapToken`]: null }, WRITE()), () => auto.getFlag(MODULE_ID, "trapToken") === undefined);
  } else if ( auto ) await remove(scene, "Region", auto.id);
  await mark(scene, backup.id, null);
}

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

/** The levels of an element that still exist on the scene. */
export const levelsLeft = (scene, data) => (data.levels ?? []).filter(id => scene.levels.has(id));

/** The copy of another replacement of the same token, or null: two GMs asked for it at the same time. */
export function rivalCopy(scene, id, tokenId, which=() => true) {
  for ( const other of Object.keys(scene.getFlag(MODULE_ID, "trapBackups") ?? {}) ) {
    const copy = (other === id) ? null : readTrapBackup(scene, other);
    if ( (copy?.token._id === tokenId) && which(copy) ) return copy;
  }
  return null;
}
