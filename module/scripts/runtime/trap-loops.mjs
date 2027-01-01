/**
 * TRP-212: the effects of a trap that go on for as long as it has gone off (turning blades, jets of flame), on each client. Nothing is told
 * nor written: each client reads the trap's settings and its state, so one that reloads, or that joins, finds them again.
 *
 * The visuals: on the trap, and in its zone when it has one that does not depend on who set it off (a drawn one, or its attack's own with a
 * direction of its own); else the zone's is played once at each strike (runtime/trap-effects.mjs). A player sees them where they see the scene.
 * The sounds come from the trap, as an ambient sound of Foundry's: fading with the distance, muffled behind a wall, at the volume the user
 * gives to ambient sounds. As for those, a GM with no token in hand hears none.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { effectFiles, loopsAny } from "../core/trap-effects.mjs";
import { feetToSceneUnits } from "../core/units.mjs";
import { loopArea } from "../adapter/trap-loop-area.mjs";
import { tokenBox } from "../adapter/trap-attack-area.mjs";
import { drawn, inRegion, onLevel, onToken, seen } from "./trap-places.mjs";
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
  source.add();
  canvas.perception.update({ refreshSounds: true });
  return { src, end: () => source.destroy(), state: () => ({ src, visual: false, playing: source.sound?.playing === true, volume: source.sound?.volume ?? 0, muffled: !!source.sound?.effects?.length }) };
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

/** What this trap plays now on this client: `{ key, start }`, or null. */
function wanted(token) {
  const h = tokenTrap(token), player = !game.user.isGM;
  if ( !h || !loopsAny(h.trap) || (player && token.hidden) || !onLevel(token.level ? [token.level] : null) || !isGoneOff(h, tokenState(h)) ) return null;
  const { trap, zone } = effectFiles(h.trap, { loop: true }), area = zone.visual ? loopArea(h) : null, hide = player && h.trap.noImage;
  const s = token._source, key = JSON.stringify([trap, zone, hide, s.x, s.y, s.width, s.height, s.elevation, s.level, area?.polygons.map(p => p.points), area?._source.levels, area?._source.elevation]);
  const start = () => [
    ...((trap.visual && !hide) ? [startVisual(trap.visual, onToken(token))] : []),
    ...(area ? [startVisual(zone.visual, inRegion(area, tokenBox(token), [token]))] : []),
    ...[...new Set([trap.sound, zone.sound].filter(Boolean))].map((src, i) => startSound(src, token, i))
  ];
  return { key, start };
}

function sync() {
  if ( !canvas.ready ) return;
  const here = new Set();
  for ( const token of canvas.scene.tokens ) {
    here.add(token.id);
    const want = wanted(token), now = running.get(token.id);
    if ( now?.key === want?.key ) continue;
    stop(token.id);
    if ( want ) running.set(token.id, { key: want.key, parts: want.start() });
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
  route("sightRefresh", "trap: its effects that go on, where the player sees", lookSoon);
  route("canvasTearDown", "trap: its effects that go on end with the scene shown", () => { for ( const id of [...running.keys()] ) stop(id); });
  onStrikeChange(syncSoon);
  syncSoon();   // registered at « ready »: the first scene of a client that (re)loads is drawn already
}
