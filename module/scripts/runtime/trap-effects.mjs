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
import { effectFiles } from "../core/trap-effects.mjs";
import { volumeOf } from "../core/trap-fx.mjs";
import { loopArea } from "../adapter/trap-loop-area.mjs";
import { tokenBox } from "../adapter/trap-attack-area.mjs";
import { drawn, inRegion, levelsOf, onLevel, onToken, seen } from "./trap-places.mjs";
import { dropMedia, trapMedia } from "./trap-media.mjs";
import { tokenTrap } from "./trap-token-state.mjs";

const QUERY = `${MODULE_ID}.trapEffects`;
/** A picture stays this long, then fades; a video plays to its end, and this much more if its end is never told. Milliseconds. */
const PICTURE = 1500, FADE = 400, LATE = 1500;

/** What is being shown on this client: `{ src, box }`, box a PIXI container (read by the scenarios). */
const shown = new Set();
/** The sounds played on this client, the last ones, each with its number (scenarios). */
const heard = [];
let count = 0;
export const trapEffectsShown = () => [...shown].map(({ src, box, place }) => ({ src, cut: !!place.clip, x: box.x, y: box.y, ...box.look }));
/** How many so far: given back to `trapSoundsHeard`, those played since. */
export const trapSoundsCount = () => count;
export const trapSoundsHeard = (since=0) => heard.filter(({ n }) => n > since).map(({ src }) => src);

/* -------------------------------------------- */
/*  At the GM who resolves it: what, and where  */
/* -------------------------------------------- */

/** What is played once. What goes on is each client's business (runtime/trap-loops.mjs): a trap token's alone, and not in a zone nobody can tell in advance. */
function filesOnce(choices, token) {
  const all = effectFiles(choices), h = token ? tokenTrap(token) : null;
  if ( !h ) return all;   // a chest, a door, a zone, a trap token of 0.17
  const { trap, zone } = effectFiles(choices, { loop: false });
  return { trap, zone: { ...zone, visual: zone.visual ?? ((all.zone.visual && !loopArea(h)) ? all.zone.visual : null) } };
}

/** What each client is told; null: no file chosen. */
function toPlay({ token, region, wall, source, effectRegion, attackRegion, targets, ...choices }) {
  const files = filesOnce(choices, token), trap = token ?? region ?? wall ?? source ?? null, visuals = [];
  const sounds = [{ src: token && files.trap.sound, volume: volumeOf(choices.onTrap?.sound) }, { src: files.zone.sound, volume: volumeOf(choices.sound) }]
    .filter(({ src }, i, all) => src && (all.findIndex(s => s.src === src) === i));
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
  log.info(`trap effects: ${[...what.visuals.map(v => v.src), ...what.sounds.map(s => s.src)].join(", ")}`);
  for ( const user of game.users.filter(u => u.active) ) {
    if ( user.isSelf ) play(what, { mine: true });
    else user.query(QUERY, what, { timeout: 5000 }).catch(err => log.warn(`trap effects, ${user.name}:`, err.message));
  }
}

/* -------------------------------------------- */
/*  On each client                              */
/* -------------------------------------------- */

/** `mine`: this GM resolves the trap. */
function play({ scene, levels, sounds=[], visuals=[] }={}, { mine=false }={}) {
  const there = !!canvas?.ready && (!scene || (canvas.scene?.id === scene));
  if ( mine || game.settings.get("core", "noCanvas") || (there && onLevel(levels)) ) for ( const { src, volume } of sounds ) {
    heard.splice(0, heard.length - 9);
    heard.push({ n: ++count, src });
    Promise.resolve(foundry.audio.AudioHelper.play({ src, volume, loop: false }, false)).catch(err => log.warn(`trap sound ${src}:`, err?.message ?? err));
  }
  if ( there ) for ( const { src, gmOnly, ...place } of visuals ) {
    if ( (gmOnly && !game.user.isGM) || !onLevel(place.levels) || !seen(place) ) continue;
    show(src, place).catch(err => log.warn(`trap effect ${src}:`, err?.message ?? err));
  }
  return there;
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
