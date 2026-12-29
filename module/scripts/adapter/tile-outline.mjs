/**
 * A tile's shape on the scene (« tuile → zone » tool, SPEC §3.12): outline of its image, or its rectangle if
 * the image cannot be read. Taken from `coc7-dialogues` (scripts/tile-to-region.js); the pure computation is in core/outline.mjs.
 */
import { alphaMask, outlinePolygon, footprint } from "../core/outline.mjs";

const MASK_MAX = 256;        // longest side of the alpha mask
const ALPHA_THRESHOLD = 48;  // 0-255: above, the pixel counts
const SIMPLIFY_EPS = 1.25;   // Douglas-Peucker tolerance, in mask pixels

/** The tile's rectangle (rotation around its anchor point). */
export function tileFootprint(tile) {
  return footprint({ x: tile.x, y: tile.y, width: tile.width, height: tile.height, rotation: tile.rotation ?? 0,
    anchorX: tile.texture?.anchorX ?? 0, anchorY: tile.texture?.anchorY ?? 0 });
}

/**
 * The visible outline of the tile's image, in scene coordinates (`[x, y, …]`), or null if it cannot be read
 * (video, image from another domain without CORS: the canvas is "tainted" and `getImageData` throws).
 */
export function traceTileOutline(tile) {
  const mesh = tile.object?.mesh;
  // The mesh's position, scale and rotation are set by the render flags, flushed on the ticker: a tile just
  // created still has a mesh at the origin (seen in coc7-dialogues on 2026-08-22).
  tile.object?.applyRenderFlags?.();
  const texture = mesh?.texture;
  const source = texture?.baseTexture?.resource?.source;
  if ( !mesh || !texture?.valid || !source || (source instanceof HTMLVideoElement) ) return null;

  const texW = texture.orig?.width ?? texture.width, texH = texture.orig?.height ?? texture.height;
  const scale = Math.min(1, MASK_MAX / Math.max(texW, texH));
  const w = Math.max(2, Math.round(texW * scale)), h = Math.max(2, Math.round(texH * scale));
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const ctx = off.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  const { mask, W, H, count } = alphaMask(ctx.getImageData(0, 0, w, h).data, w, h, ALPHA_THRESHOLD);
  if ( count < 4 ) return null;
  const points = outlinePolygon(mask, W, H, count, { eps: SIMPLIFY_EPS });
  if ( !points || (points.length < 3) ) return null;

  // Mask pixel → texture pixel → sprite frame → scene, through the mesh's **local** transform: the
  // primary group is at the origin, and it is up to date even without a rendered frame (hidden tab), unlike
  // `worldTransform`.
  const ax = mesh.anchor?.x ?? (tile.texture?.anchorX ?? 0), ay = mesh.anchor?.y ?? (tile.texture?.anchorY ?? 0);
  mesh.transform.updateLocalTransform();
  const matrix = mesh.transform.localTransform;
  const out = [];
  const tmp = new PIXI.Point();
  for ( const [mx, my] of points ) {
    tmp.set(((mx - 1) / scale) - (ax * texW), ((my - 1) / scale) - (ay * texH));
    matrix.apply(tmp, tmp);
    out.push(Math.round(tmp.x), Math.round(tmp.y));
  }
  return out;
}

/** The tile's shape: its outline, otherwise its rectangle. `traced` says which. */
export function tileShape(tile) {
  let points = null;
  try { points = traceTileOutline(tile); }
  catch(err) { points = null; }
  return points ? { points, traced: true } : { points: tileFootprint(tile), traced: false };
}
