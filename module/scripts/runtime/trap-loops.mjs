/**
 * TRP-212: the effects of a trap that go on for as long as it has gone off (turning blades, jets of flame), on each client. Nothing is told
 * nor written: each client reads the trap's settings and its state, so one that reloads, or that joins, finds them again.
 *
 * The visuals: on the trap, and in its zone when it has one that does not depend on who set it off (a drawn one, or its attack's own with a
 * direction of its own), there beneath the tokens, or it would hide them for as long as it lasts; else the zone's is played once at each
 * strike (runtime/trap-effects.mjs). A player sees them where they see the scene.
 * The sounds come from the trap, as an ambient sound of Foundry's: fading with the distance, muffled behind a wall, at the volume the user
 * gives to ambient sounds. As for those: a GM with no token in hand hears none, nor does a player none of whose tokens sees on a scene with
 * token vision; nor a client whose canvas is switched off. Between two plays, a fade and a silence (runtime/trap-breath.mjs).
 */
import { MODULE_ID, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { effectFiles, loopsAny } from "../core/trap-effects.mjs";
import { normalizeFx, volumeOf } from "../core/trap-fx.mjs";
import { feetToSceneUnits } from "../core/units.mjs";
import { loopArea, wallsChanged } from "../adapter/trap-loop-area.mjs";
import { tokenBox } from "../adapter/trap-attack-area.mjs";
import { drawn, inRegion, levelsOf, onLevel, onToken, seen } from "./trap-places.mjs";
import { dropMedia, trapMedia } from "./trap-media.mjs";
import { breathe, isResting } from "./trap-breath.mjs";
import { isSoundCut, onOwnCut } from "./trap-sound-cut.mjs";
import { isGoneOff, onStrikeChange } from "./trap-images.mjs";
import { tokenState, tokenTrap } from "./trap-token-state.mjs";

/** How far a sound is heard, in feet; how it is muffled behind a wall. */
const REACH = 60, MUFFLED = Object.freeze({ type: "lowpass", intensity: 5 });
/** Milliseconds between two looks at what the players see: their sight is drawn again at each step of a token. */
const LOOK = 100;

/** Apart, so that a wall moved, which changes the zone a visual covers, does not start the sound over. */
const KINDS = ["visuals", "sounds"];
const running = new Map();   // « token id.kind » → { trap: token id, key, parts: [{ src, end, look?, state }] }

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

function startSound({ src, volume, pause }, token, slot) {
  const box = tokenBox(token), source = new CONFIG.Canvas.soundSourceClass({ sourceId: `${MODULE_ID}.trap.${token.id}.${slot}`, object: null });
  source.initialize({ x: box.x + (box.width / 2), y: box.y + (box.height / 2), elevation: token.elevation ?? 0, ...(token.level ? { level: token.level } : {}),
    radius: feetToSceneUnits(REACH, token.parent.grid.units) * canvas.dimensions.distancePixels, walls: false, path: src, volume, easing: true,
    effects: { base: {}, muffled: { ...MUFFLED } } });
  const end = breathe(source, pause);
  source.add();
  canvas.perception.update({ refreshSounds: true });
  return { src, end: () => { end(); canvas.perception.update({ refreshSounds: true }); }, state: () => ({ src, visual: false, playing: source.sound?.playing === true, resting: isResting(source), volume: source.sound?.volume ?? 0, muffled: !!source.sound?.effects?.length }) };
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

/** Its sounds, one for each file: how loud, and the silence between two plays. */
function soundsOf(trap, files) {
  const all = [[files.trap.sound, trap.onTrap?.sound], [files.zone.sound, trap.sound]].filter(([src]) => src);
  return all.filter(([src], i) => all.findIndex(a => a[0] === src) === i).map(([src, raw]) => ({ src, volume: volumeOf(raw), pause: normalizeFx(raw).pause ?? 0 }));
}

/** What this trap plays now on this client, visuals or sounds: `{ key, start }`, or null. `start` adds each part to the list it is given, as it starts. */
function wanted(token, kind) {
  const h = tokenTrap(token), player = !game.user.isGM;
  if ( !h || !loopsAny(h.trap) || (player && token.hidden) || !isGoneOff(h, tokenState(h)) ) return null;
  const files = effectFiles(h.trap, { loop: true }), { trap, zone } = files, near = onLevel(levelsOf(token)), s = token._source;
  const at = [s.x, s.y, s.width, s.height, s.elevation, s.level];
  if ( kind === "sounds" ) {
    const sounds = (near && !isSoundCut(h)) ? soundsOf(h.trap, files) : [];
    return sounds.length ? { key: JSON.stringify([sounds, at]), start: parts => sounds.forEach((sound, i) => parts.push(startSound(sound, token, i))) } : null;
  }
  const laid = zone.visual ? loopArea(h) : null, area = (laid && onLevel(levelsOf(laid))) ? laid : null, hide = player && h.trap.noImage;
  if ( !near && !area ) return null;
  const key = JSON.stringify([near, trap.visual, zone.visual, hide, at, area?.polygons.map(p => p.points), area?._source.levels, area?._source.elevation]);
  const start = parts => {
    if ( near && trap.visual && !hide ) parts.push(startVisual(trap.visual, onToken(token)));
    if ( area ) parts.push(startVisual(zone.visual, { ...inRegion(area, tokenBox(token), []), under: true }));
  };
  return { key, start };
}

/** The visuals, or the sounds, of one trap brought up to date. Those that fail leave nothing behind them, is said once, and the others go on. */
function syncOne(token, kind) {
  const id = `${token.id}.${kind}`, now = running.get(id), parts = [];
  let want = null;
  try {
    want = wanted(token, kind);
    if ( now?.key === want?.key ) return;
    stop(id);
    want?.start(parts);
  } catch(err) {
    stop(id);
    for ( const part of parts.splice(0) ) part.end();
    want ??= { key: "failed" };
    if ( now?.key !== want.key ) log.warn(`trap ${token.name}: its effects that go on:`, err.message);
  }
  if ( want ) running.set(id, { trap: token.id, key: want.key, parts });
}

function sync() {
  if ( !canvas.ready ) return;
  const here = new Set();
  for ( const token of canvas.scene.tokens ) {
    here.add(token.id);
    for ( const kind of KINDS ) syncOne(token, kind);
  }
  for ( const [id, { trap }] of [...running] ) if ( !here.has(trap) ) stop(id);
}

let asked = null, looking = null;
const syncSoon = () => { asked ??= setTimeout(() => { asked = null; sync(); }, 20); };
const lookSoon = () => {
  if ( game.user.isGM || !running.size ) return;
  looking ??= setTimeout(() => { looking = null; if ( canvas.ready ) for ( const { parts } of running.values() ) for ( const part of parts ) part.look?.(); }, LOOK);
};

/** What goes on around the traps of this client's scene (scenarios). */
export const trapLoopsRunning = () => [...running.values()].flatMap(({ trap, parts }) => parts.map(part => part.state()).filter(Boolean).map(state => ({ trap, ...state })));

export function registerTrapLoops() {
  for ( const hook of ["canvasReady", "createToken", "updateToken", "deleteToken", "createRegion", "updateRegion", "deleteRegion", "updateWorldTime", "deleteCombatant", "deleteCombat"] )
    route(hook, "trap: its effects that go on", syncSoon);
  for ( const hook of ["createWall", "updateWall", "deleteWall"] ) route(hook, "trap: its effects that go on, in an attack's area the walls stop", () => { wallsChanged(); syncSoon(); });
  route("sightRefresh", "trap: its effects that go on, where the player sees", lookSoon);
  route("canvasTearDown", "trap: its effects that go on end with the scene shown", () => { for ( const id of [...running.keys()] ) stop(id); });
  onStrikeChange(syncSoon);
  onOwnCut(syncSoon);
  syncSoon();   // registered at « ready »: the first scene of a client that (re)loads is drawn already
}
