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
import { OBJECT_KINDS, PICTOS, SHAPES, trapState } from "../core/object-look.mjs";
import { isHazard } from "../core/hazards.mjs";
import { CONTAINER_TYPE } from "./container-behavior.mjs";
import { allTraps, handleKnown, sourceKnown, trapMasked } from "./trapped.mjs";
import { linkedTileId } from "./trap-group.mjs";

const BACKING = "#1c1813";
const FOLLOW_MAX = 1024;     // longest side of a map image's copy (lot 1 study, decision 6)
const MASK_MAX = 256;
const FA_FONT = "\"Font Awesome 7 Pro\"";
const cache = new Map();     // key (image, shape, stroke, picto) → PIXI.Texture

/* ---- what the tile is ---- */

/**
 * The object a tile shows, and the traps that touch it, or null when it is none of ours.
 * @param {TileDocument} tile
 * @returns {{ kind: string, placed: boolean, traps: { state: string, hazard: boolean, masked: boolean }[] }|null}
 */
export function tileObject(tile) {
  const scene = tile?.parent;
  if ( !scene ) return null;
  const flags = tile.flags?.[MODULE_ID] ?? {};
  const regions = scene.regions.filter(r => linkedTileId(r) === tile.id);
  const traps = [];
  let trapImage = false;
  for ( const h of allTraps(scene) ) {
    const asSource = h.source?.doc === tile;
    const asPlace = regions.some(r => (r === h.region) || (r === h.triggerRegion));
    if ( !asSource && !asPlace ) continue;
    if ( asSource || (h.kind === "zone") ) trapImage = true;
    const known = asSource ? sourceKnown(h) : handleKnown(h);
    traps.push({ state: trapState({ known, disarmed: h.trap.disarmed === true }), hazard: isHazard(h.trap), masked: trapMasked(h) });
  }
  const behaviors = regions.flatMap(r => r.behaviors.contents);
  let kind = null;
  if ( flags.pileTile ) kind = OBJECT_KINDS.pile;
  else if ( behaviors.some(b => b.type === CONTAINER_TYPE) ) kind = OBJECT_KINDS.container;
  else if ( trapImage ) kind = OBJECT_KINDS.trap;
  else if ( behaviors.some(b => b.type?.startsWith(`${MODULE_ID}.`)) ) kind = OBJECT_KINDS.zone;
  if ( !kind ) return null;
  return { kind, placed: !!(flags.pileTile || flags.objectTile), traps };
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
  if ( known && !known.baseTexture?.destroyed ) return known;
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
  cache.set(id, made);
  return made;
}

/** Forget every texture built (scene torn down). */
export function clearLookTextures() {
  for ( const t of cache.values() ) t.destroy(true);
  cache.clear();
}
