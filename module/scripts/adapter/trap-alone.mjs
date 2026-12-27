/**
 * Lot 5d (third review): is a trap alone on its elements? Replacing a token by a zone trap, or going back, writes on them, removes some
 * and changes which one carries the trap. With another trap or an object on one of them, or a token it follows, that is refused, named,
 * and left to the GM: no attempt is made to sort out who hides, shows or moves what.
 *
 * Read from what is stored, not from the traps that work: one out of play, disarmed or switched off in Foundry's window counts as well.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { TRAP_ZONE, TRAP_RELAY } from "./trap-behavior.mjs";
import { CONTAINER_TYPE } from "./container-behavior.mjs";
import { MECHANISM_ZONE } from "./zone-behaviors.mjs";
import { isDoorWall, sceneTrapTokens } from "./trapped.mjs";
import { docName, linkedTileId } from "./trap-group.mjs";

const raw = doc => doc._source.flags?.[MODULE_ID] ?? {};
const names = (data, uuid) => JSON.stringify(data ?? null).includes(`"${uuid}"`);   // the whole uuid: a trap's starts with its region's
const attachedTo = doc => doc._source.attachment?.token ?? null;

/** What this behavior names as its own: a lever its image only (the targets of its actions are not part of it), a container its trap's. */
function links(b) {
  const system = b._source.system ?? {};
  if ( b.type === MECHANISM_ZONE ) return system.tile;
  if ( b.type === CONTAINER_TYPE ) return system.trap?.enabled ? system.trap : null;
  return (b.type === TRAP_ZONE) ? [system, raw(b)] : null;
}

/** The name of what uses this region or tile besides the trap `own` (its uuid) and its `elements`; null when nothing does. */
export function otherUser(doc, own, elements=[]) {
  const scene = doc.parent;
  for ( const region of scene.regions ) {
    for ( const b of region.behaviors ) {
      if ( (b.uuid === own) || (b.type === TRAP_RELAY) || !b.type?.startsWith(`${MODULE_ID}.`) ) continue;
      if ( (region === doc) || names(links(b), doc.uuid) ) return docName(b) || region.name;
    }
    if ( (linkedTileId(region) === doc.id) && (region !== doc) && !elements.includes(region) ) return region.name;
  }
  if ( raw(doc).pile ) return doc.name;
  const token = scene.tokens.get(raw(doc).trapToken);   // the region laid under another trap token
  if ( token && (token.uuid !== own) ) return token.name;
  const user = sceneTrapTokens(scene).find(t => (t.uuid !== own) && names(raw(t).trap, doc.uuid));
  if ( user ) return user.name;
  return scene.walls.some(w => isDoorWall(w) && raw(w).trap?.enabled && names(raw(w).trap, doc.uuid)) ? loc("TrappedTrap.ThisDoor") : null;
}

/**
 * Why the trap `own` is not alone on `elements`, or null. `token`: its trap token, when it is on the scene — the core deletes the regions
 * attached to a token with it, whether they are the trap's or not. `shared`: the lang key that says an element has another user.
 */
export function notAlone(elements, own, { token=null, shared="TrapConvert.BackShared" }={}) {
  const follower = (token?.parent.regions ?? []).find(r => attachedTo(r) === token.id) ?? elements.find(attachedTo);
  if ( follower ) return loc("TrapConvert.Attached", { region: docName(follower) });
  for ( const doc of elements ) {
    const user = otherUser(doc, own, elements);
    if ( user ) return loc(shared, { element: docName(doc), user });
  }
  return null;
}
