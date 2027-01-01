/**
 * TRP-212: the effects of a trap that go on for as long as it has gone off (turning blades, jets of flame), on each client. Nothing is told
 * nor written: each client reads the trap's settings and its state, so one that reloads, or that joins, finds them again.
 *
 * The visuals: on the trap, and in its zone when it has one that does not depend on who set it off (a drawn one, or its attack's own with a
 * direction of its own), there beneath the tokens, or it would hide them for as long as it lasts; else the zone's is played once at each
 * strike (runtime/trap-effects.mjs). A player sees them where they see the scene.
 * The sounds come from the trap, as an ambient sound of Foundry's: fading with the distance, muffled behind a wall, at the volume the user
 * gives to ambient sounds. As for those: a GM with no token in hand hears none, nor does a player none of whose tokens sees on a scene with
 * token vision; nor a client whose canvas is switched off.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { effectFiles, loopsAny } from "../core/trap-effects.mjs";
import { feetToSceneUnits } from "../core/units.mjs";
import { loopArea, wallsChanged } from "../adapter/trap-loop-area.mjs";
import { tokenBox } from "../adapter/trap-attack-area.mjs";
import { drawn, inRegion, levelsOf, onLevel, onToken, seen } from "./trap-places.mjs";
import { dropMedia, trapMedia } from "./trap-media.mjs";
import { isGoneOff, onStrikeChange } from "./trap-images.mjs";
import { tokenState, tokenTrap } from "./trap-token-state.mjs";

/** How far a sound is heard, in feet; its volume beside the trap; how it is muffled behind a wall. */
const REACH = 60, VOLUME = 0.8, MUFFLED = Object.freeze({ type: "lowpass", intensity: 5 });
/** Milliseconds between two looks at what the players see: their sight is drawn again at each step of a token. */
const LOOK = 100;

const running = new Map();   // token id → { key, parts: [{ src, end, look?, state }] }

/* -------------------------------------------- */
/*  One visual, one sound                       */
/* -------------------------------------------- */

function startVisual(src, place) {
  const part = { src, media: null, box: null, over: false };
  part.look = () => { if ( part.box && !part.box.destroyed ) part.box.visible = seen(place); };
  part.end = () => {
    part.over = true;
    if ( part.box && !part.box.destroyed ) part.box.destroy({ children: true });
    if ( part.media ) dropMedia(part.media);
  };
  part.state = () => (part.box && !part.box.destroyed) ? { src, visual: true, shown: part.box.visible, cut: !!place.clip, x: part.box.x, y: part.box.y, ...part.box.look } : null;
  trapMedia(src).then(media => {
    if ( part.over ) return dropMedia(media);
    part.media = media;
    part.box = drawn(media.texture, place);
    part.look();
  }).catch(err => log.warn(`trap effect ${src}:`, err.message));
  return part;
}

function startSound(src, token, slot) {
  const box = tokenBox(token), source = new CONFIG.Canvas.soundSourceClass({ sourceId: `${MODULE_ID}.trap.${token.id}.${slot}`, object: null });
  source.initialize({ x: box.x + (box.width / 2), y: box.y + (box.height / 2), elevation: token.elevation ?? 0, ...(token.level ? { level: token.level } : {}),
    radius: feetToSceneUnits(REACH, token.parent.grid.units) * canvas.dimensions.distancePixels, walls: false, path: src, volume: VOLUME, easing: true,
    effects: { base: {}, muffled: { ...MUFFLED } } });
  // The core does not wait for its playback: a missing file would be an error in the console at each refresh. Said once, then silence.
  const play = source.sync.bind(source);
  let missing = false;
  source.sync = async (...args) => { if ( !missing ) await play(...args).catch(err => { missing = true; log.warn(`trap sound ${src}:`, err?.message ?? err); }); };
  source.add();
  canvas.perception.update({ refreshSounds: true });
  return { src, end: () => { source.destroy(); canvas.perception.update({ refreshSounds: true }); }, state: () => ({ src, visual: false, playing: source.sound?.playing === true, volume: source.sound?.volume ?? 0, muffled: !!source.sound?.effects?.length }) };
}

/* -------------------------------------------- */
/*  What should run, and what does              */
/* -------------------------------------------- */

function stop(id) {
  const mine = running.get(id);
  if ( !mine ) return;
  running.delete(id);
  for ( const part of mine.parts ) part.end();
}

/** What this trap plays now on this client: `{ key, start }`, or null. `start` adds each part to the list it is given, as it starts. */
function wanted(token) {
  const h = tokenTrap(token), player = !game.user.isGM;
  if ( !h || !loopsAny(h.trap) || (player && token.hidden) || !isGoneOff(h, tokenState(h)) ) return null;
  const { trap, zone } = effectFiles(h.trap, { loop: true }), near = onLevel(levelsOf(token)), laid = zone.visual ? loopArea(h) : null, area = (laid && onLevel(levelsOf(laid))) ? laid : null, hide = player && h.trap.noImage;
  if ( !near && !area ) return null;
  const s = token._source, key = JSON.stringify([near, trap, zone, hide, s.x, s.y, s.width, s.height, s.elevation, s.level, area?.polygons.map(p => p.points), area?._source.levels, area?._source.elevation]);
  const start = parts => {
    if ( near && trap.visual && !hide ) parts.push(startVisual(trap.visual, onToken(token)));
    if ( area ) parts.push(startVisual(zone.visual, { ...inRegion(area, tokenBox(token), []), under: true }));
    if ( near ) [...new Set([trap.sound, zone.sound].filter(Boolean))].forEach((src, i) => parts.push(startSound(src, token, i)));
  };
  return { key, start };
}

/** One trap brought up to date. One that fails leaves nothing behind it, is said once, and the others go on. */
function syncOne(token) {
  const now = running.get(token.id), parts = [];
  let want = null;
  try {
    want = wanted(token);
    if ( now?.key === want?.key ) return;
    stop(token.id);
    want?.start(parts);
  } catch(err) {
    stop(token.id);
    for ( const part of parts.splice(0) ) part.end();
    want ??= { key: "failed" };
    if ( now?.key !== want.key ) log.warn(`trap ${token.name}: its effects that go on:`, err.message);
  }
  if ( want ) running.set(token.id, { key: want.key, parts });
}

function sync() {
  if ( !canvas.ready ) return;
  const here = new Set();
  for ( const token of canvas.scene.tokens ) {
    here.add(token.id);
    syncOne(token);
  }
  for ( const id of [...running.keys()] ) if ( !here.has(id) ) stop(id);
}

let asked = null, looking = null;
const syncSoon = () => { asked ??= setTimeout(() => { asked = null; sync(); }, 20); };
const lookSoon = () => {
  if ( game.user.isGM || !running.size ) return;
  looking ??= setTimeout(() => { looking = null; if ( canvas.ready ) for ( const { parts } of running.values() ) for ( const part of parts ) part.look?.(); }, LOOK);
};

/** What goes on around the traps of this client's scene (scenarios). */
export const trapLoopsRunning = () => [...running].flatMap(([id, { parts }]) => parts.map(part => part.state()).filter(Boolean).map(state => ({ trap: id, ...state })));

export function registerTrapLoops() {
  for ( const hook of ["canvasReady", "createToken", "updateToken", "deleteToken", "createRegion", "updateRegion", "deleteRegion", "updateWorldTime", "deleteCombatant", "deleteCombat"] )
    route(hook, "trap: its effects that go on", syncSoon);
  for ( const hook of ["createWall", "updateWall", "deleteWall"] ) route(hook, "trap: its effects that go on, in an attack's area the walls stop", () => { wallsChanged(); syncSoon(); });
  route("sightRefresh", "trap: its effects that go on, where the player sees", lookSoon);
  route("canvasTearDown", "trap: its effects that go on end with the scene shown", () => { for ( const id of [...running.keys()] ) stop(id); });
  onStrikeChange(syncSoon);
  syncSoon();   // registered at « ready »: the first scene of a client that (re)loads is drawn already
}
