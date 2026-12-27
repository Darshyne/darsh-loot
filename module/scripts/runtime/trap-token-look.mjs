/**
 * What a trap token looks like, on each client (TRP-147, TRP-148, TRP-161): greyed once disarmed or gone off, broken once destroyed, an
 * icon for its state. Display only, nothing is written. The core hides the status icons, the name and the bars of a token of secret
 * disposition from the players; the icon here is therefore the module's own, and for a state only the GM may know a player's client
 * makes none. « No image for the players »: neither token nor icon on their side, the squares to avoid remain (runtime/highlight.mjs).
 *
 * The core sets the mesh's tint and opacity again at each refresh (client/canvas/placeables/token.mjs `_refreshMesh`, `_refreshState`,
 * `_refreshVisibility`); its `refreshToken` hook comes right after.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { tokenTrap, tokenState, stateIcon } from "./trap-token-state.mjs";

const LOOKS = Object.freeze({
  sprung: { tint: 0xb0b0b0, alpha: 0.85 },
  disarmed: { tint: 0x8c8c8c, alpha: 0.7 },
  destroyed: { tint: 0x5e5e5e, alpha: 0.75, cracks: true }
});
/** The cracks, in fractions of the token's size: broken lines from the middle to its edges. */
const CRACKS = [[0.5, 0.48, 0.4, 0.34, 0.45, 0.2, 0.34, 0.06], [0.5, 0.48, 0.66, 0.42, 0.74, 0.28, 0.94, 0.24],
  [0.5, 0.48, 0.58, 0.64, 0.52, 0.78, 0.62, 0.95], [0.5, 0.48, 0.34, 0.56, 0.24, 0.7, 0.06, 0.72]];
const badges = new WeakMap();   // Token → { key, box }

function dropBadge(token) {
  const badge = badges.get(token);
  if ( !badge ) return;
  badges.delete(token);
  if ( badge.box && !badge.box.destroyed ) badge.box.destroy({ children: true });
}

/** The cracks and the icon (white on a dark disc, top right: the core's own status icons start top left). */
async function drawBadge(token, state, look) {
  const { width, height } = token.document.getSize();
  const size = Math.min(Math.max(24 * canvas.dimensions.uiScale, Math.min(width, height) * 0.3), Math.min(width, height));
  const key = [state.id, width, height, size].join("|");
  const old = badges.get(token);
  if ( (old?.key === key) && (!old.box || !old.box.destroyed) ) return;
  dropBadge(token);
  const mine = { key, box: null };
  badges.set(token, mine);
  const texture = await foundry.canvas.loadTexture(stateIcon(state));
  if ( token.destroyed || (badges.get(token) !== mine) || !texture ) return;
  const box = mine.box = new PIXI.Container();
  box.name = `${MODULE_ID}.trap-state`;
  box.eventMode = "none";
  const g = box.addChild(new PIXI.Graphics());
  if ( look?.cracks ) for ( const line of CRACKS ) for ( const [w, color] of [[0.05, 0x000000], [0.018, 0xd8d0c0]] ) {
    g.lineStyle({ width: Math.min(width, height) * w, color, alpha: 0.85, join: PIXI.LINE_JOIN.ROUND, cap: PIXI.LINE_CAP.ROUND });
    for ( let i = 0; i < line.length; i += 2 ) g[i ? "lineTo" : "moveTo"](line[i] * width, line[i + 1] * height);
  }
  g.lineStyle(0).beginFill(0x111111, 0.85).drawCircle(width - (size / 2), size / 2, size / 2).endFill();
  const icon = box.addChild(new PIXI.Sprite(texture));
  icon.width = icon.height = size * 0.8;
  icon.position.set(width - (size * 0.9), size * 0.1);
  token.addChild(box);
}

function onRefreshToken(token, flags) {
  if ( !(flags.refreshMesh || flags.refreshState || flags.refreshVisibility || flags.refreshSize) || !token.mesh || token.mesh.destroyed ) return;
  const h = tokenTrap(token.document);
  if ( !h ) return dropBadge(token);
  const player = !game.user.isGM;
  if ( player && h.trap.noImage ) {
    token.mesh.visible = false;
    return dropBadge(token);
  }
  const state = tokenState(h);
  const look = LOOKS[state.id];
  if ( look ) {
    token.mesh.tint = look.tint;
    token.mesh.alpha = token.alpha * token.document.alpha * look.alpha;
  }
  if ( player && state.gm ) return dropBadge(token);
  drawBadge(token, state, look).catch(err => log.warn("trap state icon:", err.message));
}

const refresh = token => { if ( tokenTrap(token.document) || badges.has(token) ) token.renderFlags.set({ refreshMesh: true, refreshState: true, refreshVisibility: true }); };
const refreshAll = () => { if ( canvas.ready ) canvas.tokens.placeables.forEach(refresh); };

export function registerTrapTokenLook() {
  route("refreshToken", "trap token: its look", onRefreshToken);
  route("updateToken", "trap token: its look", (token, changes) => {
    if ( token.object && (("hidden" in changes) || foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.trap`)) ) refresh(token.object);
  });
  route("updateRegion", "trap token: its look", (region, changes) => { if ( "hidden" in changes ) refreshAll(); });   // out of play by a region
  route("updateWorldTime", "trap token: its look", refreshAll);   // rearmed by its delay
}

/** What this client shows of the state of a trap token, for the scenarios: the icon drawn (null: none), the image, its tint. */
export function trapLookState(token) {
  const badge = badges.get(token);
  return { icon: (badge?.box && !badge.box.destroyed && token.visible) ? badge.key.split("|")[0] : null,
    children: token.children.filter(c => c.name === `${MODULE_ID}.trap-state`).length,
    image: !!token.mesh?.visible, tint: Number(token.mesh?.tint ?? 0xffffff), alpha: token.mesh?.alpha ?? null };
}
