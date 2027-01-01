/**
 * TRP-212, TRP-213: the effects of a trap that strikes, played by this module with Foundry alone — a picture or a video, and a sound, on the
 * trap and in the zone it strikes, once. The active GM, who resolves the trap (`darsh-loot.trapFired`, runtime/traps.mjs), tells each client
 * what to play and where; whoever views that scene, on that level, plays it. Nothing is written.
 *
 * In a zone the visual covers it and is cut to its shape; without one, it is played on each creature struck. A player sees it only where
 * they see the scene, and never on a creature they do not see: it would tell where it is. Two clients hear the sound whatever they view: the
 * GM's who resolves the trap, and one whose canvas is switched off. Only a file the GM chose is played: « Default » stays DAS · Animations' business, which listens to the same hook.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { around, effectFiles, layOn } from "../core/trap-effects.mjs";
import { tokenBox } from "../adapter/trap-attack-area.mjs";
import { dropMedia, trapMedia } from "./trap-media.mjs";

const QUERY = `${MODULE_ID}.trapEffects`;
const VOLUME = 0.8;
/** A picture stays this long, then fades; a video plays to its end, and this much more if its end is never told. Milliseconds. */
const PICTURE = 1500, FADE = 400, LATE = 1500;

/** What is being shown on this client: `{ src, box }`, box a PIXI container (read by the scenarios). */
const shown = new Set();
/** The sounds played on this client, the last ones (scenarios). */
const heard = [];
export const trapEffectsShown = () => [...shown].map(({ src, box, place }) => ({ src, cut: !!place.clip, x: box.x, y: box.y, ...box.look }));
export const trapSoundsHeard = () => [...heard];

/* -------------------------------------------- */
/*  At the GM who resolves it: what, and where  */
/* -------------------------------------------- */

/** The levels a token, a region or a wall is on; null: all of them. */
const levelsOf = doc => { const levels = doc?.level ? [doc.level] : [...(doc?._source?.levels ?? [])]; return levels.length ? levels : null; };

const onToken = token => ({ box: around(tokenBox(token)), levels: levelsOf(token), elevation: token.elevation ?? 0 });

/** A region as its shape: its outlines, holes included. Shown over its floor, and over whoever stands on it. */
function inRegion(region, from, standing) {
  const clip = [], add = node => clip.push({ points: [...node.polygon.points], hole: node.isHole });
  // An outline, its holes at once (a hole is cut in what was drawn just before it), then what lies inside those.
  const read = node => { for ( const outline of node.children ) { add(outline); outline.children.forEach(add); outline.children.forEach(read); } };
  read(region.polygonTree);
  const { x, y, width, height } = region.bounds, heights = [region.elevation?.bottom, ...standing.map(t => t.elevation)].filter(Number.isFinite);
  return { box: { x, y, width, height }, clip, from, levels: levelsOf(region), elevation: heights.length ? Math.max(...heights) : 0 };
}

/** What each client is told; null: no file chosen. */
function toPlay({ token, region, wall, source, effectRegion, attackRegion, targets, ...choices }) {
  const files = effectFiles(choices), trap = token ?? region ?? wall ?? source ?? null, visuals = [];
  const sounds = [...new Set([token && files.trap.sound, files.zone.sound].filter(Boolean))];
  if ( token && files.trap.visual ) visuals.push({ src: files.trap.visual, ...onToken(token), gmOnly: choices.noImage });
  if ( files.zone.visual ) {
    const zone = effectRegion ?? attackRegion, from = token ? tokenBox(token) : null;
    for ( const place of (zone ? [inRegion(zone, from, [token, ...targets].filter(Boolean))] : targets.map(t => ({ ...onToken(t), creature: t.id }))) ) visuals.push({ src: files.zone.visual, ...place });
  }
  return (sounds.length || visuals.length) ? { scene: (trap ?? targets[0])?.parent?.id ?? null, levels: levelsOf(trap), sounds, visuals } : null;
}

function onTrapFired(payload) {
  const what = toPlay(payload);
  if ( !what ) return;
  log.info(`trap effects: ${[...what.visuals.map(v => v.src), ...what.sounds].join(", ")}`);
  for ( const user of game.users.filter(u => u.active) ) {
    if ( user.isSelf ) play(what, { mine: true });
    else user.query(QUERY, what, { timeout: 5000 }).catch(err => log.warn(`trap effects, ${user.name}:`, err.message));
  }
}

/* -------------------------------------------- */
/*  On each client                              */
/* -------------------------------------------- */

const onLevel = levels => !levels || !canvas.level || levels.includes(canvas.level.id);

/** Does this player see any of this place? One point in each square of it. */
function seen({ box: { x, y, width, height }, clip, creature }) {
  if ( game.user.isGM ) return true;
  if ( creature ) return canvas.tokens.get(creature)?.visible === true;   // hidden by the GM, Invisible, out of sight
  if ( !canvas.visibility?.tokenVision ) return true;
  const step = canvas.grid.size, outlines = clip?.map(({ points }) => new PIXI.Polygon(points));
  const inside = (px, py) => !outlines || !!(outlines.filter(o => o.contains(px, py)).length % 2);
  for ( let py = y + (Math.min(step, height) / 2); py < y + height; py += step ) for ( let px = x + (Math.min(step, width) / 2); px < x + width; px += step ) {
    if ( inside(px, py) && canvas.visibility.testVisibility({ x: px, y: py }, { tolerance: step / 4 }) ) return true;
  }
  return false;
}

/** `mine`: this GM resolves the trap. */
function play({ scene, levels, sounds=[], visuals=[] }={}, { mine=false }={}) {
  const there = !!canvas?.ready && (!scene || (canvas.scene?.id === scene));
  if ( mine || game.settings.get("core", "noCanvas") || (there && onLevel(levels)) ) for ( const src of sounds ) {
    heard.splice(0, heard.length - 9);
    heard.push(src);
    Promise.resolve(foundry.audio.AudioHelper.play({ src, volume: VOLUME, loop: false }, false)).catch(err => log.warn(`trap sound ${src}:`, err?.message ?? err));
  }
  if ( there ) for ( const { src, gmOnly, ...place } of visuals ) {
    if ( (gmOnly && !game.user.isGM) || !onLevel(place.levels) || !seen(place) ) continue;
    show(src, place).catch(err => log.warn(`trap effect ${src}:`, err?.message ?? err));
  }
  return there;
}

/** The visual on its place, among the tokens and above them, cut to the zone's shape. */
function drawn(texture, place) {
  const box = new PIXI.Container(), look = layOn(place.clip ? { ...place, cut: true } : place, texture);
  const sprite = box.addChild(new PIXI.Sprite(texture));
  sprite.anchor.set(0.5);
  sprite.width = look.width;
  sprite.height = look.height;
  sprite.rotation = look.rotation;
  box.position.set(look.x, look.y);
  box.look = { width: look.width, height: look.height, rotation: look.rotation };
  if ( place.clip ) {
    const mask = box.mask = box.addChild(new PIXI.Graphics());
    mask.position.set(-look.x, -look.y);
    for ( const { points, hole } of place.clip ) {
      if ( hole ) mask.beginHole();
      else mask.beginFill(0xffffff);
      mask.drawPolygon(points);
      if ( hole ) mask.endHole();
    }
    mask.endFill();
  }
  box.eventMode = "none";
  box.elevation = Math.max(place.elevation, canvas.level?.elevation?.bottom ?? -Infinity);   // never under the floor of the level shown
  box.sortLayer = canvas.primary.constructor.SORT_LAYERS.TOKENS + 1;
  return canvas.primary.addChild(box);
}

const fade = (box, to) => foundry.canvas.animation.CanvasAnimation.animate([{ parent: box, attribute: "alpha", to }], { duration: FADE });

async function show(src, place) {
  const scene = canvas.scene, media = await trapMedia(src, { loop: false });
  if ( !canvas.ready || (canvas.scene !== scene) ) return dropMedia(media);
  const mine = { src, place, media, box: null };
  try { mine.box = drawn(media.texture, place); } catch(err) { dropMedia(media); throw err; }
  shown.add(mine);
  const { video } = media;
  if ( video ) {
    const length = (Number.isFinite(video.duration) ? video.duration : 10) * 1000;
    await new Promise(resolve => { video.addEventListener("ended", resolve, { once: true }); setTimeout(resolve, length + LATE); });
  } else {
    mine.box.alpha = 0;
    await fade(mine.box, 1);
    await new Promise(resolve => { setTimeout(resolve, PICTURE); });
    if ( shown.has(mine) ) await fade(mine.box, 0);
  }
  end(mine);
}

function end(mine) {
  if ( !shown.delete(mine) ) return;
  if ( !mine.box.destroyed ) mine.box.destroy({ children: true });
  dropMedia(mine.media);
}

export function registerTrapEffects() {
  // Only a GM sends it (the handler receives `{ user }`, documents/collections/users.mjs).
  CONFIG.queries[QUERY] = (data, { user=null }={}) => ((user && !user.isSelf && !user.isGM) ? false : play(data));
  route(`${MODULE_ID}.trapFired`, "trap: the effects chosen for it", onTrapFired);
  route("canvasTearDown", "trap: its effects end with the scene shown", () => { for ( const mine of [...shown] ) end(mine); });
}
