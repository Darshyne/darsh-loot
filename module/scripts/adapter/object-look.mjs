/**
 * Lot 1b (OBJ-19 to OBJ-23): what a tile on the scene is (pile, container, trap image, zone image) and what this client knows of
 * its traps, then the texture that shows its look — the rounded card (2026-11-27, adapter/pile-frame.mjs before lot 1b), or a copy
 * of the image with a line along its outline, plus a pictogram badge. Display only: built on each client from the tile's own
 * texture, never written anywhere, so the tile document keeps its image.
 *
 * The outline is baked in the tile's texture rather than drawn in `canvas.interface` (which is above the fog): it then follows the
 * fog, roofs, levels and a hidden tile exactly as the image itself does (lot 1 study, part B).
 */
import { MODULE_ID } from "../shared.mjs";
import { frameSpec } from "../core/loot-visuals.mjs";
import { alphaMask, outlinePolygon } from "../core/outline.mjs";
import { PICTOS, SHAPES, baseKind } from "../core/object-look.mjs";
import { isHazard } from "../core/hazards.mjs";
import { CONTAINER_TYPE } from "./container-behavior.mjs";
import { TRAP_ZONE, TRAP_RELAY } from "./trap-behavior.mjs";
import { concealed } from "../core/hidden.mjs";
import { allTraps, trapMasked } from "./trapped.mjs";
import { linkedTileId } from "./trap-group.mjs";
import { sourceTile } from "./trap-origin.mjs";

const BACKING = "#1c1813";
const FOLLOW_MAX = 1024;     // longest side of a map image's copy (lot 1 study, decision 6)
const MASK_MAX = 256;
const FA_FONT = "\"Font Awesome 7 Pro\"";
const cache = new Map();     // key (image, shape, stroke, picto) → PIXI.Texture, least recently used first
const CACHE_MAX = 64;        // textures kept beyond those on screen (review of 5c37c41, point 5)

/* ---- what the tile is ---- */

/**
 * The scene's objects, built once per refresh pass (review of 5c37c41, point 5): for each tile id, the regions linked to it and the
 * traps that touch it. Kept until `clearObjectIndex` — runtime/object-look.mjs calls it whenever a region, a behavior, a wall, a
 * token or a tile that may change a look changes, and when the canvas is torn down.
 */
const indexes = new Map();   // scene id → Map(tile id → { regions, traps })

/** Forget the index of one scene, or of every scene. */
export function clearObjectIndex(scene=null) {
  if ( scene ) indexes.delete(scene.id);
  else indexes.clear();
}

/** A trap as it touches a tile, before any viewer is applied (core/object-look.mjs `viewTraps`). */
function rawTrap(h, asSource) {
  // Spotted whatever its disarmed state: found by the table, never hidden, or gone off (TRP-27 marks it found).
  const spotted = asSource && h.source?.doc ? !concealed(h.source.hidden) : !concealed(h.hidden);
  return { spotted, disarmed: h.trap.disarmed === true, hazard: isHazard(h.trap), masked: trapMasked(h),
    image: asSource || (h.kind === "zone") };
}

function sceneIndex(scene) {
  let index = indexes.get(scene.id);
  if ( index ) return index;
  index = new Map();
  const entry = id => {
    if ( !index.has(id) ) index.set(id, { regions: [], traps: [] });
    return index.get(id);
  };
  const tileOfRegion = new Map();
  for ( const r of scene.regions ) {
    const id = linkedTileId(r);
    if ( !id ) continue;
    entry(id).regions.push(r);
    tileOfRegion.set(r, id);
  }
  for ( const h of allTraps(scene) ) {
    const sourceId = sourceTile(h.source?.doc)?.id ?? null;
    if ( sourceId ) entry(sourceId).traps.push(rawTrap(h, true));
    const placeIds = new Set([tileOfRegion.get(h.region), tileOfRegion.get(h.triggerRegion)].filter(Boolean));
    for ( const id of placeIds ) if ( id !== sourceId ) entry(id).traps.push(rawTrap(h, false));
  }
  indexes.set(scene.id, index);
  return index;
}

/**
 * The object a tile shows, and the traps that touch it, or null when it is none of ours. `kind` is what the tile is whatever the
 * viewer: pile, container, zone, or null — a trap's own image is told apart per viewer (core/object-look.mjs `objectKind`), since
 * a trap out of play does not exist for players.
 * @param {TileDocument} tile
 * @returns {{ kind: string|null, placed: boolean, traps: object[] }|null}
 */
export function tileObject(tile) {
  const scene = tile?.parent;
  if ( !scene ) return null;
  const flags = tile.flags?.[MODULE_ID] ?? {};
  const placed = !!(flags.pileTile || flags.objectTile);
  const found = sceneIndex(scene).get(tile.id);
  if ( !found && !placed ) return null;   // most tiles of a map: none of ours, nothing more to read
  const regions = found?.regions ?? [];
  const traps = found?.traps ?? [];
  const behaviors = regions.flatMap(r => r.behaviors.contents).map(behaviorKind).filter(Boolean);
  const kind = baseKind({ pile: !!flags.pileTile, behaviors });
  if ( !kind && !traps.some(t => t.image) ) return null;
  return { kind, placed, traps };
}

/** A module behavior as core/object-look.mjs `baseKind` reads it: a container, a trap's own (zone, relay), any other zone. */
function behaviorKind(b) {
  if ( b.type === CONTAINER_TYPE ) return "container";
  if ( (b.type === TRAP_ZONE) || (b.type === TRAP_RELAY) ) return "trap";
  return b.type?.startsWith(`${MODULE_ID}.`) ? "zone" : null;
}

/** The GM's switches on one tile (OBJ-20, OBJ-23): its outline off, its shape. */
export function tileSwitches(tile) {
  const flags = tile?.flags?.[MODULE_ID] ?? {};
  return { outlineOff: flags.outline === false, shape: Object.values(SHAPES).includes(flags.outlineShape) ? flags.outlineShape : null };
}

/* ---- the texture ---- */

function roundedRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** A dark line under the coloured one keeps it readable on a light map. */
function strokeTwice(ctx, width, color) {
  ctx.lineJoin = "round";
  ctx.lineWidth = width + 2;
  ctx.strokeStyle = "rgba(20, 14, 6, 0.6)";
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** The image's own outline, as a path in canvas pixels, or false when it cannot be traced. */
function outlinePath(ctx, source, w, h) {
  const scale = Math.min(1, MASK_MAX / Math.max(w, h));
  const mw = Math.max(2, Math.round(w * scale)), mh = Math.max(2, Math.round(h * scale));
  const off = document.createElement("canvas");
  off.width = mw;
  off.height = mh;
  const octx = off.getContext("2d", { willReadFrequently: true });
  octx.drawImage(source, 0, 0, mw, mh);
  const { mask, W, H, count } = alphaMask(octx.getImageData(0, 0, mw, mh).data, mw, mh);
  if ( count < 4 ) return false;
  const points = outlinePolygon(mask, W, H, count);
  if ( !points || (points.length < 3) ) return false;
  ctx.beginPath();
  points.forEach(([mx, my], i) => {
    const x = Math.min(w, Math.max(0, (mx - 1) / scale)), y = Math.min(h, Math.max(0, (my - 1) / scale));
    if ( i ) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.closePath();
  return true;
}

/** The pictogram on a small dark badge, top right. */
function drawPicto(ctx, picto, w, h, color) {
  const glyph = PICTOS[picto];
  if ( !glyph ) return;
  const r = Math.max(8, Math.round(Math.min(w, h) * 0.15));
  const cx = w - r - 2, cy = r + 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 2 * Math.PI);
  ctx.fillStyle = "rgba(20, 14, 6, 0.85)";
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.15);
  ctx.strokeStyle = color ?? "#f2e3b3";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 ${Math.round(r * 1.1)}px ${FA_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(glyph, cx, cy + 1);
}

/** Font Awesome's solid face, loaded before a pictogram is drawn (a canvas does not wait for a font). */
export async function pictoFontReady() {
  try { await document.fonts.load(`900 16px ${FA_FONT}`); }
  catch { return false; }
  return document.fonts.check(`900 16px ${FA_FONT}`);
}

/**
 * The texture showing `look`, or null when the image stays as it is, or cannot be read (video, image from another domain).
 * @param {PIXI.Texture} texture  the tile's own
 * @param {{ shape: string, stroke: string|null, picto: string|null }} look  core/object-look.mjs `objectLook`
 * @param {string} key  what identifies the image (its path)
 */
export function lookTexture(texture, look, key) {
  if ( (look.shape === SHAPES.plain) && !look.picto ) return null;
  const id = `${key}|${look.shape}|${look.stroke}|${look.picto}`;
  const known = cache.get(id);
  if ( known && !known.baseTexture?.destroyed ) {
    cache.delete(id);
    cache.set(id, known);
    return known;
  }
  const source = texture?.baseTexture?.resource?.source;
  if ( !texture?.valid || !source || (source instanceof HTMLVideoElement) ) return null;
  const width = texture.orig?.width ?? texture.width, height = texture.orig?.height ?? texture.height;
  const card = look.shape === SHAPES.card;
  const spec = card ? frameSpec(width, height) : frameSpec(width, height, { size: Math.min(FOLLOW_MAX, Math.max(width, height)) });
  const { w, h, r, rim } = spec;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const f = texture.frame;
  try {
    if ( card ) {
      const inset = look.stroke ? rim / 2 : 0;
      ctx.save();
      roundedRect(ctx, inset, inset, w - (2 * inset), h - (2 * inset), r);
      ctx.clip();
      ctx.fillStyle = BACKING;
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(source, f.x, f.y, f.width, f.height, 0, 0, w, h);
      ctx.restore();
      if ( look.stroke ) {
        roundedRect(ctx, inset, inset, w - (2 * inset), h - (2 * inset), r);
        strokeTwice(ctx, rim, look.stroke);
      }
    } else {
      ctx.drawImage(source, f.x, f.y, f.width, f.height, 0, 0, w, h);
      if ( look.stroke && (look.shape === SHAPES.follow) ) {
        const img = document.createElement("canvas");
        img.width = w;
        img.height = h;
        img.getContext("2d").drawImage(canvas, 0, 0);
        if ( outlinePath(ctx, img, w, h) ) strokeTwice(ctx, Math.max(2, Math.round(Math.min(w, h) * 0.02)), look.stroke);
      }
    }
    if ( look.picto ) drawPicto(ctx, look.picto, w, h, look.stroke);
  } catch {
    return null;   // a tainted image (another domain, no CORS): the tile keeps its own texture
  }
  const made = PIXI.Texture.from(canvas);
  remember(id, made);
  return made;
}

/** Keep a texture, and forget the oldest ones no tile shows any more once there are too many. */
function remember(id, made) {
  cache.set(id, made);
  if ( cache.size <= CACHE_MAX ) return;
  // Tiles on the scene and the clones of a drag in progress (the layer's preview), which carry the same textures.
  const layer = globalThis.canvas?.tiles;
  const shown = [...(layer?.placeables ?? []), ...(layer?.preview?.children ?? [])];
  const inUse = new Set(shown.map(t => t.mesh?.texture).filter(Boolean));
  for ( const [key, t] of cache ) {
    if ( cache.size <= CACHE_MAX ) break;
    if ( (t === made) || inUse.has(t) ) continue;
    cache.delete(key);
    t.destroy(true);
  }
}

/** Forget every texture built (scene torn down). */
export function clearLookTextures() {
  for ( const t of cache.values() ) t.destroy(true);
  cache.clear();
}
