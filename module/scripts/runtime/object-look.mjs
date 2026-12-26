/**
 * Lot 1b (OBJ-19 to OBJ-25): every object on the ground drawn with its look — the rounded card or the image's own outline, a
 * coloured line by kind and trap state, a pictogram. Replaces the pile card of 2026-11-27 (runtime/pile-frame.mjs before lot 1b).
 * On each client, display only: the tile document keeps its image.
 *
 * Secrecy (OBJ-21): the look is computed here, on each client, from what the table has spotted (core/object-look.mjs
 * `viewTraps`) — the same data every client already receives. A player's client never computes the GM's « to discover »
 * pictogram, builds for an unspotted trapped chest the very texture of a chest without a trap, shows a disarmed trap only when the
 * table knew of it, and ignores a trap out of play, even on the trap's own image.
 *
 * The core loads the tile's texture in `_draw` and resizes the mesh from the texture's aspect ratio (canvas/placeables/tile.mjs
 * `_draw`, `_refreshSize`): the new texture keeps that ratio, so `objectSize` (runtime/object-size.mjs) still applies.
 */
import { MODULE_ID, log, setting } from "../shared.mjs";
import { route } from "./router.mjs";
import { tileObject, tileSwitches, lookTexture, clearLookTextures, pictoFontReady, clearObjectIndex } from "../adapter/object-look.mjs";
import { objectLook, mergeTraps, viewTraps, objectKind, outlinesFromStored, OBJECT_KINDS } from "../core/object-look.mjs";
import { linkedTileId } from "../adapter/trap-group.mjs";
import { isTrapToken } from "../adapter/trapped.mjs";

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
  const traps = viewTraps(object.traps, isGM);
  const kind = objectKind(object.kind, traps);
  if ( !kind ) return null;   // for a player, the image of a trap out of play only
  const look = objectLook({ kind, placed: object.placed, trap: mergeTraps(traps, isGM), isGM, outlines, legacyPlain,
    ...tileSwitches(tile), colors: setting("objectColors") });
  // TRP-123, then the owner on 2026-12-26 (« il reste le contour »): a trap's own image carries no line in its texture, for the GM
  // as for a player. The trap is drawn by its regions (runtime/highlight.mjs), a source without a region by its own outline there:
  // a second line around the image inside the source's square only blurred it. The pictogram stays.
  return (kind === OBJECT_KINDS.trap) ? { ...look, stroke: null } : look;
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

/** A trap, a zone or a tile changed: what it shows may have changed with it. Coalesced to one redraw per frame. */
let pending = false;
function soon() {
  clearObjectIndex();
  if ( pending ) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    redrawObjects();
  });
}

const ours = changes => !!changes?.flags?.[MODULE_ID] || !!changes?.flags?.[`-=${MODULE_ID}`];
const ourBehavior = b => !!b?.type?.startsWith(`${MODULE_ID}.`);
/** A region that shows on an object: linked to a tile, or carrying one of the module's behaviors (trap, trigger, container…). */
const lookRegion = r => !!linkedTileId(r) || (r?.behaviors?.some(ourBehavior) ?? false);

/** Only a change of what the look reads: the GM's switches redraw the tile; its flags, image or a link may change the index. */
function tileChanged(tile, changes) {
  const f = changes?.flags?.[MODULE_ID] ?? {};
  if ( ("outline" in f) || ("outlineShape" in f) || ("-=outline" in f) || ("-=outlineShape" in f) ) tile.object?.renderFlags.set({ redraw: true });
  if ( ("pileTile" in f) || ("objectTile" in f) || ("-=pileTile" in f) || ("-=objectTile" in f) ) soon();
}

/**
 * The routes stay narrow (review of 5c37c41, point 3): a door opened or closed, a token moved, a region of the map drawn do not
 * redraw anything; only the module's own data does — a trap on a wall or a token is kept in its flags, on a region in its behaviors.
 */
export function registerObjectLook() {
  route("drawTile", "object look", tile => onDrawTile(tile).catch(err => log.warn("object look:", err.message)));
  route("canvasTearDown", "object look", () => {
    clearLookTextures();
    clearObjectIndex();
    drawn.clear();
  });
  route(`${MODULE_ID}.objectLook`, "object look", () => redrawObjects({ all: true }));
  route(`${MODULE_ID}.trapPieceColors`, "object look", () => redrawObjects({ all: true }));
  route("updateTile", "object look", tileChanged);
  for ( const hook of ["updateRegionBehavior", "createRegionBehavior", "deleteRegionBehavior"] ) {
    route(hook, "object look", b => { if ( ourBehavior(b) ) soon(); });
  }
  route("updateRegion", "object look", (region, changes) => {
    // Any change of the module's flags counts, even one that removes the link (the region no longer looks linked after it).
    if ( ours(changes) || (("hidden" in (changes ?? {})) && lookRegion(region)) ) soon();
  });
  route("createRegion", "object look", region => { if ( lookRegion(region) ) soon(); });
  route("deleteRegion", "object look", region => { if ( lookRegion(region) ) soon(); });
  route("updateWall", "object look", (wall, changes) => { if ( ours(changes) ) soon(); });
  route("createWall", "object look", wall => { if ( wall.flags?.[MODULE_ID] ) soon(); });
  route("deleteWall", "object look", wall => { if ( wall.flags?.[MODULE_ID] ) soon(); });
  route("updateToken", "object look", (token, changes) => { if ( ours(changes) ) soon(); });
  route("createToken", "object look", token => { if ( isTrapToken(token) ) soon(); });
  route("deleteToken", "object look", token => { if ( isTrapToken(token) ) soon(); });
}
