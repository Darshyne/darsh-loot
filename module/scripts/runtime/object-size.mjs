/**
 * Size of placed objects (2026-10-28, user request: "let it breathe a little around"): the chests, piles and traps that
 * the module places are drawn at most at `objectSize`% of their squares (world setting, 80 by default). **Display only**, on
 * each client: no document is written, the tile or token keeps its size, so its region (search, triggering) too.
 *
 * The core resizes the image on each size or image refresh (`mesh.resize(width, height, { fit, scaleX, scaleY })`,
 * canvas/placeables/tile.mjs `_refreshSize`, token.mjs `_refreshMeshSizeAndScale`); the same call is made again right after, with the
 * reduced size — same centre (anchor in the middle), same fit, same mirror. Idempotent.
 *
 * Registered as soon as the script loads (darsh-loot.mjs), to go before the neighbours that read the token's scale in the same
 * hook (DAS · Shadows & Ambience, perspective): they then multiply our size instead of overwriting it.
 *
 * Concerned: the pile tiles (`pileTile`) and those of chests placed by the module (`objectTile` — chest dragged from the sidebar, converted Group
 * token), and trap tokens. Never a map tile turned into an area (`tileToZone`): that is the GM's scenery.
 */
import { MODULE_ID, setting } from "../shared.mjs";
import { route } from "./router.mjs";
import { objectScale } from "../core/drop.mjs";
import { isTrapToken } from "../adapter/trapped.mjs";

const isObjectTile = doc => !!(doc?.getFlag(MODULE_ID, "pileTile") || doc?.getFlag(MODULE_ID, "objectTile"));

/** The wanted fraction of a square (0.5 to 1). */
function maxFraction() {
  const v = Number(setting("objectSize"));
  return Number.isFinite(v) ? Math.min(1, Math.max(0.5, v / 100)) : 0.8;
}

function shrink(placeable, width, height) {
  const mesh = placeable.mesh;
  if ( !mesh || mesh.destroyed ) return;
  const k = objectScale(width, height, placeable.document.parent?.grid.size ?? canvas.grid.size, maxFraction());
  const { fit, scaleX, scaleY } = placeable.document.texture;
  mesh.resize(width * k, height * k, { fit, scaleX, scaleY });
}

function onRefreshTile(tile, flags) {
  if ( !(flags.refreshSize || flags.refreshMesh || flags.refreshState) || !isObjectTile(tile.document) ) return;
  const { width, height } = tile.document.shape ?? tile.document;
  shrink(tile, width, height);
}

function onRefreshToken(token, flags) {
  if ( !(flags.refreshSize || flags.refreshMesh) || !isTrapToken(token.document) ) return;
  // A trap with a dynamic ring keeps the core's computation (the ring adjusts its own subject).
  if ( token.hasDynamicRing ) return;
  const { width, height } = token.document.getSize();
  shrink(token, width, height);
}

/** The setting changed: everything concerned is redrawn. */
function redrawAll() {
  if ( !canvas.ready ) return;
  for ( const t of canvas.tiles?.placeables ?? [] ) if ( isObjectTile(t.document) ) t.renderFlags.set({ refreshSize: true });
  for ( const t of canvas.tokens?.placeables ?? [] ) if ( isTrapToken(t.document) ) t.renderFlags.set({ refreshSize: true });
}

export function registerObjectSize() {
  route("refreshTile", "object size", onRefreshTile);
  route("refreshToken", "object size", onRefreshToken);
  route(`${MODULE_ID}.objectSize`, "object size", redrawAll);
}
