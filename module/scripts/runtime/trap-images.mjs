/**
 * TRP-210, TRP-211: the image of a trap token's state, drawn by each client in place of the token's own. Nothing is written: the token's
 * image stays what it is, so a trap rearmed by its delay, an undo or a paste need no repair. The image is fitted to the token as its own
 * is (the token's size, fit, scale and rotation), whatever the proportions of either: the core, then whoever follows it (runtime/object-size.mjs,
 * the neighbours), size it at the refresh asked for once it is there.
 *
 * Most states are read from the trap's settings. A trap that rearms the moment it goes off has nothing to read: the active GM tells each
 * client when it starts striking and when it is over.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { trapImageOf, rearmsAtOnce } from "../core/trap-images.mjs";

const STRIKE_QUERY = `${MODULE_ID}.trapStrike`;
/** A strike resolved at once must still be seen; one whose end is never told (the GM is gone) must not stay. Milliseconds. */
const SHORTEST = 2000, LONGEST = 120000;

const REDRAW = Object.freeze({ refreshMesh: true, refreshState: true, refreshVisibility: true });

const drawn = new WeakMap();      // Token → { src, texture, before, video }
const striking = new Map();       // trap uuid → { since, timer }

/** The line of a trap that acts each round is there from its first strike until it leaves the tracker (core/traps.mjs `struck`). */
const inTracker = id => !!id && game.combats.some(c => c.combatants.has(id));

/** The image this trap shows in this state, or null: the token's own. */
export const stateImage = (h, state) => trapImageOf(state.id, h.trap, striking.has(h.uuid) || inTracker(h.trap.struck));

/** The same for a picture on the page, where a video shows nothing: then the token's own image, or null. */
export function stillImage(h, state) {
  const { hasVideoExtension } = foundry.helpers.media.VideoHelper;
  return [stateImage(h, state), h.token.texture?.src].find(src => src && !hasVideoExtension(src)) ?? null;
}

/* -------------------------------------------- */
/*  On the token                                */
/* -------------------------------------------- */

/** The texture of this file; a video gets its own copy, as the core does for a token, so that two traps do not share one playback. */
async function load(mine) {
  const texture = await foundry.canvas.loadTexture(mine.src);
  if ( !texture ) throw new Error("the file could not be loaded");
  const source = game.video.getVideoSource(texture);
  if ( !source ) return texture;
  const own = await game.video.cloneTexture(source);
  mine.video = true;
  game.video.play(game.video.getVideoSource(own), { volume: 0, loop: true });
  return own;
}

/** A copied video is ours to destroy; an image is shared with the whole canvas. */
const discard = mine => { if ( mine.video ) mine.texture?.baseTexture?.destroy(); };

/** Gives the token its own image back. */
export function dropTrapImage(token) {
  const mine = drawn.get(token);
  if ( !mine ) return;
  drawn.delete(token);
  const mesh = token.mesh;
  if ( mine.texture && mesh && !mesh.destroyed && (mesh.texture === mine.texture) ) {
    mesh.texture = mine.before;
    if ( !token.destroyed ) token.renderFlags.set(REDRAW);
  }
  discard(mine);
}

/**
 * Shows this image on the token, from its `refreshToken` hook: the core may have put its own back meanwhile.
 * @param {Token} token
 * @param {string|null} src
 * @returns {boolean}   is it shown? Not while it loads, nor when the file cannot be: the token's own image then, and a line in the log
 */
export function drawTrapImage(token, src) {
  if ( drawn.get(token)?.src !== src ) dropTrapImage(token);
  if ( !src ) return false;
  let mine = drawn.get(token);
  if ( !mine ) {
    drawn.set(token, mine = { src, texture: null, before: null, video: false });
    const wanted = mine;
    load(mine).then(texture => {
      wanted.texture = texture;
      if ( token.destroyed || (drawn.get(token) !== wanted) ) return discard(wanted);
      token.renderFlags.set(REDRAW);
    }).catch(err => log.warn(`trap image ${src}:`, err.message));
  }
  if ( !mine.texture ) return false;
  if ( token.mesh.texture !== mine.texture ) {
    mine.before = token.mesh.texture;
    token.mesh.texture = mine.texture;
    token.renderFlags.set(REDRAW);
  }
  return true;
}

/** The file shown in place of the token's own image on this client, or null (scenarios). */
export const trapImageShown = token => { const mine = drawn.get(token); return (mine?.texture && (token.mesh?.texture === mine.texture)) ? mine.src : null; };

/* -------------------------------------------- */
/*  A trap that rearms at once                  */
/* -------------------------------------------- */

function refreshTrap(uuid) {
  const token = fromUuidSync(uuid, { strict: false })?.object;
  if ( token && !token.destroyed ) token.renderFlags.set(REDRAW);
}

/** On each client. */
function handleStrike({ uuid, on }={}) {
  const now = striking.get(uuid);
  if ( !on && !now ) return false;
  clearTimeout(now?.timer);
  const since = on ? Date.now() : now.since;
  const wait = on ? LONGEST : Math.max(0, since + SHORTEST - Date.now());
  striking.set(uuid, { since, timer: setTimeout(() => { striking.delete(uuid); refreshTrap(uuid); }, wait) });
  refreshTrap(uuid);
  return true;
}

function tellStrike(uuid, on) {
  for ( const user of game.users.filter(u => u.active) ) {
    if ( user.isSelf ) handleStrike({ uuid, on });
    else user.query(STRIKE_QUERY, { uuid, on }, { timeout: 5000 }).catch(err => log.warn("trap strike:", err.message));
  }
}

/** At the active GM: the trap strikes. Returns what says that it is over; nothing at all is told for a trap whose settings say it. */
export function showStrike(h) {
  if ( (h.kind !== "token") || !rearmsAtOnce(h.trap) || !h.trap.images?.sprung ) return () => {};
  tellStrike(h.uuid, true);
  return () => tellStrike(h.uuid, false);
}

export function registerTrapImages() {
  // Only a GM sends it (the handler receives `{ user }`, documents/collections/users.mjs).
  CONFIG.queries[STRIKE_QUERY] = (data, { user=null }={}) => ((user && !user.isSelf && !user.isGM) ? false : handleStrike(data));
}

