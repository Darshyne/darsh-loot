/**
 * Lot 1b (OBJ-47): when something to discover is found (passive Perception or a search), a pulse ping on the scene shows where it
 * is; the world setting `discoveryVisibility` says who sees it — the finder's players or the whole table, the GM always. Taken from
 * darsh-loot#23 (JRII972): `spot`, `handleSpot`, the query and the setting are theirs; its « tile shown when found » is not taken
 * (owner, 2026-12-20).
 *
 * Sent by the active GM, who finds the thing (runtime/hidden.mjs `reveal` calls the hook `darsh-loot.found`), to each user who
 * should see it: a local ping, never broadcast, so a player outside the mark learns nothing.
 */
import { MODULE_ID, log, setting } from "../shared.mjs";
import { spottedMark, spottedFor } from "../core/discovery-ping.mjs";
import { route } from "./router.mjs";

const SPOT_QUERY = `${MODULE_ID}.spot`;

/** The centre, in scene pixels, of what was just found (region, wall, tile, token), or null. */
function spotCenter(place) {
  if ( !place ) return null;
  if ( place.documentName === "Wall" ) {
    const [ax, ay, bx, by] = place.c;
    return { x: (ax + bx) / 2, y: (ay + by) / 2 };
  }
  if ( place.documentName === "Token" ) return place.object?.center ?? null;
  if ( place.documentName === "Tile" ) return { x: place.x + (place.width / 2), y: place.y + (place.height / 2) };
  const b = place.bounds;
  return b ? { x: b.x + (b.width / 2), y: b.y + (b.height / 2) } : null;
}

/**
 * V14 levels (review of 5c37c41, point 6): is what was found on the level this client shows? CanvasDocument#includedInLevel
 * reads only the document's own `levels`: none means every level. Something found on a lower level that the shown level only
 * sees through (its `visibility.levels`) gets no ping.
 */
function onShownLevel(uuid) {
  if ( !canvas.level || !uuid ) return true;
  const doc = fromUuidSync(uuid, { strict: false });
  if ( typeof doc?.includedInLevel !== "function" ) return true;
  return doc.includedInLevel(canvas.level.id);
}

/** On each client: a local pulse ping on what was just found, if this scene and its level are the ones shown. */
function handleSpot({ scene, x, y, uuid=null }) {
  if ( !canvas.ready || (canvas.scene?.id !== scene) || !Number.isFinite(x) || !Number.isFinite(y) ) return false;
  if ( !onShownLevel(uuid) ) return false;
  const shown = canvas.controls.drawPing({ x, y }, { style: CONFIG.Canvas.pings.types.PULSE, user: game.user,
    size: 2 * canvas.grid.size, duration: 2000, rings: 3 });
  if ( shown instanceof Promise ) shown.catch(err => log.warn("spot ping:", err.message));
  return true;
}

/**
 * At the active GM: show where `thing` was found to those who should see it.
 * @param {{ level?: object, doc?: object }} thing  what was found (adapter/hidden.mjs, adapter/trapped.mjs)
 * @param {TokenDocument} finder
 */
export async function pingDiscovery(thing, finder) {
  const place = thing?.level ?? thing?.doc;
  const point = spotCenter(place);
  const scene = finder?.parent;
  if ( !point || !scene ) return;
  const owners = game.users.filter(u => !u.isGM && finder.actor?.testUserPermission(u, "OWNER")).map(u => u.id);
  const mark = spottedMark(setting("discoveryVisibility"), owners);
  const payload = { scene: scene.id, ...point, uuid: place.uuid ?? null };
  for ( const user of game.users.filter(u => u.active && spottedFor(mark, u.id, u.isGM)) ) {
    if ( user.isSelf ) handleSpot(payload);
    else user.query(SPOT_QUERY, payload, { timeout: 5000 }).catch(err => log.warn("spot ping:", err.message));
  }
}

export function registerDiscoveryPing() {
  // Only the GM sends it (the query handler receives `{ user }`, documents/collections/users.mjs).
  CONFIG.queries[SPOT_QUERY] = (data, { user=null }={}) => {
    if ( user && !user.isSelf && !user.isGM ) return false;
    return handleSpot(data);
  };
  route(`${MODULE_ID}.found`, "discovery ping", (thing, finder) => pingDiscovery(thing, finder));
}
