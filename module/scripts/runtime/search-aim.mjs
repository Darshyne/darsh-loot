/**
 * What « Search for traps » (TRP-114) is aimed at: one container or one door. A leaf: runtime/hidden.mjs reads it, runtime/aimed-search.mjs
 * (the menu) and runtime/search-merged.mjs use it.
 */
import { loc } from "../shared.mjs";
import { concealed, DOOR } from "../core/hidden.mjs";
import { CONTAINER_TYPE } from "../adapter/container-behavior.mjs";
import { behaviorConcealed, wallHidden } from "../adapter/hidden.mjs";
import { isPileRegion } from "../adapter/drop.mjs";
import { isDoorWall, handleDistance } from "../adapter/trapped.mjs";
import { regionDistance } from "../adapter/dnd5e.mjs";

/**
 * May this be searched for traps by a character? A container or a door everyone may know of, trapped or not: not a ground pile (it takes
 * no trap), nor what is still to be found or masked by the GM.
 */
export function aimable(doc) {
  if ( doc?.type === CONTAINER_TYPE ) {
    const region = doc.parent;
    return !doc.disabled && !!region && !region.hidden && !behaviorConcealed(doc) && !isPileRegion(region);
  }
  return isDoorWall(doc) && (doc.door !== DOOR.SECRET) && !concealed(wallHidden(doc));
}

/** The scene of a container's behavior or of a door. */
export const aimScene = doc => (doc.documentName === "Wall") ? doc.parent : doc.parent?.parent;

export const aimDistance = (doc, token) => (doc.documentName === "Wall") ? handleDistance(token, { wall: doc }) : regionDistance(token, doc.parent);

/** Its name in a sentence. */
export const aimName = doc => (doc.documentName === "Wall") ? loc("TrappedTrap.ThisDoor") : (doc.system.displayName || loc("TrappedTrap.ThisContainer"));

/**
 * « One Search »: the Core's Search item cannot say what it is aimed at. Kept on this client from the click to the `searched` hook of the
 * same token, once, a minute at most.
 */
const aims = new Map();
const KEEP_MS = 60000;

export function keepAim(token, doc) {
  if ( doc ) aims.set(token.uuid, { uuid: doc.uuid, until: Date.now() + KEEP_MS });
  else aims.delete(token.uuid);
}

/** The document this token's Search was aimed at, forgotten once read, or null. */
export function takeAim(token) {
  const aim = aims.get(token.uuid);
  aims.delete(token.uuid);
  return (aim && (aim.until > Date.now())) ? fromUuidSync(aim.uuid, { strict: false }) : null;
}
