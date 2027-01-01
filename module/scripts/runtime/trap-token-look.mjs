/**
 * What a trap token looks like, on each client (TRP-147, TRP-148, TRP-161, TRP-170, TRP-181): greyed once disarmed or gone off, broken once
 * destroyed, hatched out of play, an icon for its state; damaged, a first crack for everyone, and what it has left written for the GM alone. The GM's client adds up to two marks: « hidden » beside « disarmed » when the
 * players have not seen it, and « no image for the players ». Display only, nothing is written. The core hides the status icons, the name and the bars of a token of secret
 * disposition from the players; the icon here is therefore the module's own, and for a state only the GM may know a player's client
 * makes none. « No image for the players »: neither token nor icon on their side, the squares to avoid remain (runtime/highlight.mjs).
 *
 * TRP-210: a state with an image of its own shows it as it is, neither greyed nor cracked (runtime/trap-images.mjs); its icon stays.
 *
 * The core sets the mesh's tint and opacity again at each refresh (client/canvas/placeables/token.mjs `_refreshMesh`, `_refreshState`,
 * `_refreshVisibility`); its `refreshToken` hook comes right after.
 */
import { STACK_BADGE_HOOK } from "../adapter/engine.mjs";
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { tokenTrap, tokenState, stateIcon, stateLabel } from "./trap-token-state.mjs";
import { drawTrapImage, dropTrapImage, stateImage, trapImageShown, registerTrapImages } from "./trap-images.mjs";
import { gmMarks } from "../core/trap-token-state.mjs";
import { damageOf } from "../core/trap-body.mjs";

const LOOKS = Object.freeze({
  sprung: { tint: 0xb0b0b0, alpha: 0.85 },
  disarmed: { tint: 0x8c8c8c, alpha: 0.7 },
  destroyed: { tint: 0x5e5e5e, alpha: 0.75, cracks: true },
  out: { tint: 0x7f8794, alpha: 0.8, hatch: true }
});
/** On a GM's client a token hidden from the players is already faded by the core: the two together left almost nothing of it. */
const GM_ALPHA = 0.5;
const MARKS = Object.freeze({ hidden: stateIcon({ icon: "trap-hidden" }), noImage: `modules/${MODULE_ID}/assets/icons/traps/trap-no-image.svg` });
/** The cracks, in fractions of the token's size: broken lines from the middle to its edges. */
const CRACKS = [[0.5, 0.48, 0.4, 0.34, 0.45, 0.2, 0.34, 0.06], [0.5, 0.48, 0.66, 0.42, 0.74, 0.28, 0.94, 0.24],
  [0.5, 0.48, 0.58, 0.64, 0.52, 0.78, 0.62, 0.95], [0.5, 0.48, 0.34, 0.56, 0.24, 0.7, 0.06, 0.72]];
/** A damaged trap has the first ones only: the image stays bright, nothing else changes. */
const DAMAGED_CRACKS = 2;
const HP = "system.attributes.hp";
const badges = new WeakMap();   // Token → { key, box, state, marks, cracks, hp }

function dropBadge(token) {
  const badge = badges.get(token);
  if ( !badge ) return;
  badges.delete(token);
  if ( badge.box && !badge.box.destroyed ) badge.box.destroy({ children: true });
}

/** Out of play: slanted stripes over the whole token, dark under light so that they read on any image. */
function drawHatch(g, width, height) {
  const step = Math.min(width, height) / 3, reach = width + height;
  for ( const [w, color, alpha] of [[step * 0.2, 0x000000, 0.55], [step * 0.08, 0xe8e8e8, 0.8]] ) {
    g.lineStyle({ width: w, color, alpha });
    for ( let c = step; c < reach; c += step ) {
      const x0 = Math.max(0, c - height), x1 = Math.min(width, c);
      g.moveTo(x0, c - x0).lineTo(x1, c - x1);
    }
  }
}

/** TRP-181, the GM's client: the Hit Points left, on a dark band at the bottom of the token, in the room the « no image » mark leaves. */
function drawHitPoints(box, g, text, { height, room }) {
  const style = CONFIG.canvasTextStyle.clone();
  style.fontSize = Math.round(height * 0.2);
  const label = new foundry.canvas.containers.PreciseText(text, style);
  label.scale.set(Math.min(1, (room * 0.9) / label.width));
  label.anchor.set(0.5, 1);
  label.position.set(room / 2, height);
  g.lineStyle(0).beginFill(0x111111, 0.85).drawRoundedRect((room - label.width) / 2 - 4, height - label.height, label.width + 8, label.height, 4).endFill();
  box.addChild(label);
}

/** An icon's texture, or null: then nothing is drawn, and it is tried again at the token's next refresh. */
async function iconTexture(src) {
  try { return await foundry.canvas.loadTexture(src); }
  catch(err) { log.warn(`trap state icon ${src}:`, err.message); return null; }
}

/** The cracks or the stripes, and the icons (white on a dark disc; the state's top right: the core's own status icons start top left). */
async function drawBadge(token, state, look, marks, damage) {
  const { width, height } = token.document.getSize();
  const size = Math.min(Math.max(24 * canvas.dimensions.uiScale, Math.min(width, height) * 0.3), Math.min(width, height) * 0.4);   // on half a square, the image stays readable
  const cracks = look?.cracks ? CRACKS.length : (damage ? DAMAGED_CRACKS : 0);
  const hp = (damage && game.user.isGM) ? loc("TrapToken.HpLeft", damage) : null;
  const key = [state.id, width, height, size, cracks, hp, ...marks].join("|");
  const old = badges.get(token);
  if ( (old?.key === key) && (!old.box || !old.box.destroyed) ) return;
  dropBadge(token);
  const mine = { key, box: null, state: state.id, marks, cracks, hp };
  badges.set(token, mine);
  // The state top right, « hidden » at its left, « no image » bottom right.
  const places = { state: [width - size, 0], hidden: [width - (size * 2.05), 0], noImage: [width - size, height - size] };
  const icons = await Promise.all([["state", stateIcon(state)], ...marks.map(m => [m, MARKS[m]])]
    .map(async ([id, src]) => ({ at: places[id], texture: await iconTexture(src) })));
  if ( token.destroyed || (badges.get(token) !== mine) ) return;
  if ( !icons[0].texture ) return void badges.delete(token);
  const box = mine.box = new PIXI.Container();
  box.name = `${MODULE_ID}.trap-state`;
  box.eventMode = "none";
  const g = box.addChild(new PIXI.Graphics());
  for ( const line of CRACKS.slice(0, cracks) ) for ( const [w, color] of [[0.05, 0x000000], [0.018, 0xd8d0c0]] ) {
    g.lineStyle({ width: Math.min(width, height) * w, color, alpha: 0.85, join: PIXI.LINE_JOIN.ROUND, cap: PIXI.LINE_CAP.ROUND });
    for ( let i = 0; i < line.length; i += 2 ) g[i ? "lineTo" : "moveTo"](line[i] * width, line[i + 1] * height);
  }
  if ( look?.hatch ) drawHatch(g, width, height);
  if ( hp ) drawHitPoints(box, g, hp, { height, room: marks.includes("noImage") ? width - size : width });
  for ( const { at: [x, y], texture } of icons.filter(i => i.texture) ) {
    g.lineStyle(0).beginFill(0x111111, 0.85).drawCircle(x + (size / 2), y + (size / 2), size / 2).endFill();
    const icon = box.addChild(new PIXI.Sprite(texture));
    icon.width = icon.height = size * 0.8;
    icon.position.set(x + (size * 0.1), y + (size * 0.1));
  }
  token.addChild(box);
}

function onRefreshToken(token, flags) {
  if ( !(flags.refreshMesh || flags.refreshState || flags.refreshVisibility || flags.refreshSize) || !token.mesh || token.mesh.destroyed ) return;
  const h = tokenTrap(token.document);
  if ( !h ) { dropTrapImage(token); return dropBadge(token); }
  const player = !game.user.isGM;
  if ( player && h.trap.noImage ) {
    token.mesh.visible = false;
    dropTrapImage(token);
    return dropBadge(token);
  }
  const state = tokenState(h);
  const look = drawTrapImage(token, stateImage(h, state)) ? null : LOOKS[state.id];
  if ( look ) {
    token.mesh.tint = look.tint;
    token.mesh.alpha = Math.max(token.alpha * token.document.alpha * look.alpha, player ? 0 : Math.min(GM_ALPHA, token.document.alpha));
  }
  if ( player && (state.gm || token.document.hidden) ) return dropBadge(token);   // disarmed before being seen: nothing of it either
  drawBadge(token, state, look, player ? [] : gmMarks(state.id, h), damageOf(h.trap, token.actor?.system.attributes?.hp)).catch(err => log.warn("trap state icon:", err.message));
}

const refresh = token => { if ( tokenTrap(token.document) || badges.has(token) ) token.renderFlags.set({ refreshMesh: true, refreshState: true, refreshVisibility: true }); };
const refreshAll = () => { if ( canvas.ready ) canvas.tokens.placeables.forEach(refresh); };

/** TokenDocument → its state, or null for any other token. The Core asks several times a second, and the state takes a look at every region of the scene. */
let known = new WeakMap();
const forget = () => { known = new WeakMap(); };
function stateNow(token) {
  if ( !known.has(token) ) {
    const h = tokenTrap(token);
    known.set(token, h ? tokenState(h) : null);
  }
  return known.get(token);
}

/** TRP-170: the same state on the token's chip in the Core's unfolded stack; a player is told no state the GM alone knows. */
export function onStackBadge(badges, { token }={}) {
  const state = token ? stateNow(token) : null;
  if ( !state ) return;
  if ( !game.user.isGM && (state.gm || token.hidden) ) return;
  badges.push({ img: stateIcon(state), label: stateLabel(state) });
}

export function registerTrapTokenLook() {
  for ( const hook of ["updateToken", "createRegion", "updateRegion", "deleteRegion", "updateWorldTime", "canvasTearDown"] ) route(hook, "trap token: its state, to read again", forget);
  route(STACK_BADGE_HOOK, "trap token: its state on its chip", onStackBadge);
  route("refreshToken", "trap token: its look", onRefreshToken);
  route("updateToken", "trap token: its look", (token, changes) => {
    if ( token.object && (("hidden" in changes) || foundry.utils.hasProperty(changes, `delta.${HP}`) || foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.trap`)) ) refresh(token.object);
  });
  route("updateActor", "trap token: its look", (actor, changes) => {
    if ( actor.isToken && actor.token.object && foundry.utils.hasProperty(changes, HP) ) refresh(actor.token.object);
  });
  route("updateRegion", "trap token: its look", (region, changes) => { if ( "hidden" in changes ) refreshAll(); });   // out of play by a region
  route("updateWorldTime", "trap token: its look", refreshAll);   // rearmed by its delay
  // TRP-211: a trap that acts each round has its line no more.
  for ( const hook of ["deleteCombatant", "deleteCombat"] ) route(hook, "trap token: its look", refreshAll);
  route("destroyToken", "trap token: its image", dropTrapImage);
  registerTrapImages();
}

/** What this client shows of the state of a trap token, for the scenarios: the icon drawn (null: none), its cracks, the Hit Points written, the image, its tint. */
export function trapLookState(token) {
  const badge = badges.get(token);
  const drawn = (badge?.box && !badge.box.destroyed && token.visible) ? badge : null;
  return { icon: drawn?.state ?? null, marks: drawn?.marks ?? [], cracks: drawn?.cracks ?? 0, hp: drawn?.hp ?? null,
    children: token.children.filter(c => c.name === `${MODULE_ID}.trap-state`).length,
    image: !!token.mesh?.visible, own: trapImageShown(token), tint: Number(token.mesh?.tint ?? 0xffffff), alpha: token.mesh?.alpha ?? null };
}
