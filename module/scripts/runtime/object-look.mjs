/**
 * Lot 1b (OBJ-19 to OBJ-25): every object on the ground drawn with its look — the rounded card or the image's own outline, a
 * coloured line by kind and trap state, a pictogram. Replaces the pile card of 2026-11-27 (runtime/pile-frame.mjs before lot 1b).
 * On each client, display only: the tile document keeps its image.
 *
 * Secrecy (OBJ-21): the look is computed here, on each client, from what the table has spotted (adapter/trapped.mjs
 * `handleKnown`, `sourceKnown`) — the same data every client already receives. A player's client never computes the GM's
 * « to discover » pictogram, and builds for an unspotted trapped chest the very texture of a chest without a trap.
 *
 * The core loads the tile's texture in `_draw` and resizes the mesh from the texture's aspect ratio (canvas/placeables/tile.mjs
 * `_draw`, `_refreshSize`): the new texture keeps that ratio, so `objectSize` (runtime/object-size.mjs) still applies.
 */
import { MODULE_ID, log, setting } from "../shared.mjs";
import { route } from "./router.mjs";
import { tileObject, tileSwitches, lookTexture, clearLookTextures, pictoFontReady } from "../adapter/object-look.mjs";
import { objectLook, mergeTraps, outlinesFromStored } from "../core/object-look.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/** A world setting's value as stored, or undefined when the world never stored it. */
function storedValue(key) {
  const doc = game.settings.storage.get("world")?.getSetting?.(`${MODULE_ID}.${key}`);
  if ( !doc ) return undefined;
  const v = doc.value;
  if ( typeof v !== "string" ) return v ?? undefined;
  try { return JSON.parse(v); }
  catch { return v; }   // stored as plain text
}

/** The world's outlines, and whether it had the plain icons (OBJ-25). */
export function worldOutlines() {
  return outlinesFromStored({ outlines: storedValue("outlines"), pileFrame: storedValue("pileFrame") });
}

/** The look of one tile for this client, or null when it is not one of our objects. */
export function lookOf(tile) {
  const object = tileObject(tile);
  if ( !object ) return null;
  const { outlines, legacyPlain } = worldOutlines();
  const isGM = game.user.isGM;
  return objectLook({ kind: object.kind, placed: object.placed, trap: mergeTraps(object.traps, isGM), isGM, outlines, legacyPlain,
    ...tileSwitches(tile), colors: setting("objectColors") });
}

const drawn = new Map();   // tile id → key of the look it was drawn with
const lookKey = look => (look ? `${look.shape}|${look.stroke}|${look.picto}` : "");
let fontLoaded = false;

/** A tile was drawn: give its mesh the texture of its look. */
async function onDrawTile(tile) {
  if ( !tile.mesh || tile.mesh.destroyed || !tile.texture ) return;
  const look = lookOf(tile.document);
  drawn.set(tile.document.id, lookKey(look));
  if ( !look ) return;
  if ( look.picto && !fontLoaded ) {
    fontLoaded = await pictoFontReady();
    if ( !fontLoaded ) log.warn("object look: Font Awesome is not loaded, the pictogram is left out");
    if ( !tile.mesh || tile.mesh.destroyed || !tile.texture ) return;
  }
  const made = lookTexture(tile.texture, look, tile.document.texture.src);
  if ( !made ) return;
  tile.mesh.texture = made;
  tile.renderFlags.set({ refreshSize: true, refreshMesh: true });
}

/** Draw again every tile whose look changed (a setting changed, a trap was spotted…); `all`: every one of our objects. */
export function redrawObjects({ all=false }={}) {
  if ( !canvas.ready ) return;
  for ( const t of canvas.tiles?.placeables ?? [] ) {
    const key = lookKey(lookOf(t.document));
    const before = drawn.get(t.document.id);
    if ( (before === undefined) || (all ? !(key || before) : (key === before)) ) continue;
    t.renderFlags.set({ redraw: true });
  }
}

/** For the in-game self-test: is this tile showing a texture of its own look? */
export function tileLooked(tile) {
  const mesh = tile?.object?.mesh;
  return !!mesh && !!tile.object.texture && (mesh.texture !== tile.object.texture);
}

/** Chez le MJ actif, au chargement : the old pile card setting sets `outlines` once (OBJ-25); `pileFrame` is never rewritten. */
export async function carryOverOutlines() {
  if ( !isActiveGM() ) return;
  const { write } = worldOutlines();
  if ( write === null ) return;
  await game.settings.set(MODULE_ID, "outlines", write);
  log.info(`outlines set to ${write} from the pile card setting`);
}

/** A trap, a zone or a tile changed: what it shows may have changed with it. Coalesced to one redraw per frame. */
let pending = false;
function soon() {
  if ( pending ) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    redrawObjects();
  });
}

/** Only a change of what the look reads: the GM's switches, the image, a trap's state, a link. */
function tileChanged(tile, changes) {
  const f = changes?.flags?.[MODULE_ID] ?? {};
  if ( ("outline" in f) || ("outlineShape" in f) || ("-=outline" in f) || ("-=outlineShape" in f) ) tile.object?.renderFlags.set({ redraw: true });
}

export function registerObjectLook() {
  route("drawTile", "object look", tile => onDrawTile(tile).catch(err => log.warn("object look:", err.message)));
  route("canvasTearDown", "object look", () => {
    clearLookTextures();
    drawn.clear();
  });
  route(`${MODULE_ID}.objectLook`, "object look", () => redrawObjects({ all: true }));
  route("updateTile", "object look", tileChanged);
  route("updateRegionBehavior", "object look", soon);
  route("createRegionBehavior", "object look", soon);
  route("deleteRegionBehavior", "object look", soon);
  route("updateRegion", "object look", soon);
  route("updateWall", "object look", soon);
  route("ready", "object look", () => carryOverOutlines().catch(err => log.warn("outlines carry-over:", err.message)));
}
