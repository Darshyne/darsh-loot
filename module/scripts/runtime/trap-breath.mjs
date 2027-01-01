/**
 * TRP-225: plays a trap's sound that goes on with a fade and a silence between two plays of its file (core/trap-breath.mjs), on this client,
 * at its own pace. It lives between Foundry's layer of ambient sounds, which says at each refresh whether the sound is heard here and how
 * loud, and the source's own playback, which keeps the distance, the walls and the user's volume.
 *
 * Foundry has one sound for one file, played for the source heard the loudest: its `_manager`. Two traps that play the same file are heard
 * as the nearer, and share one breath. An ambient sound of the scene may be that source too, and nobody tells this file: so each step looks
 * at who has the sound, and leaves it alone when it is no longer the trap; and after a silence the layer is asked who is heard now.
 */
import { log } from "../shared.mjs";
import { breathOf } from "../core/trap-breath.mjs";

/** Milliseconds a sound takes to go when its trap stops it; before it starts over, when it was playing for another source. */
const LEAVE = 500, TURN = 100;

/** The file → its breath: `{ src, source, core, pause, sound, phase, timer, audible, volume, options }`, phase « start », « play », « out », « rest » or « loop ». */
const going = new Map();

/** Is this sound in its silence? (scenarios) */
export const isResting = source => going.get(source.data.path)?.phase === "rest";

function drop(src) {
  clearTimeout(going.get(src)?.timer);
  going.delete(src);
}

/** Is the sound played for a source that is not this breath's? */
const taken = b => !!b.sound?._manager && (b.sound._manager !== b.source);

/** Who is heard now? The layer syncs that source, which begins again if it is a trap's. */
const ask = () => { if ( canvas.ready ) canvas.sounds.refresh(); };

/** Another source has the sound: it goes on for that one, round and round as an ambient sound does, not to the end of this play alone. */
function leave(b) {
  drop(b.src);
  if ( b.sound._manager ) b.sound.loop = true;
  ask();
}

const later = (b, seconds, next) => {
  b.timer = setTimeout(async () => {
    try { await next(b); }
    catch(err) { drop(b.src); log.warn(`trap sound ${b.src}:`, err?.message ?? err); }
  }, seconds * 1000);
};

/** One play, from its start. Called for a source the layer hears now: the sound is its own from here on. */
async function begin(b) {
  const live = () => going.get(b.src) === b;
  if ( !b.audible ) return void drop(b.src);   // the next refresh that hears it begins again
  b.phase = "start";
  const sound = b.sound = b.source.sound ??= game.audio.create({ src: b.src, context: game.audio.environment, singleton: true });
  sound._manager = null;
  if ( !sound.loaded ) await sound.load();
  if ( !live() ) return;
  if ( taken(b) ) return leave(b);
  const times = breathOf(sound.duration, b.pause);
  if ( !times ) {
    b.phase = "loop";
    return b.core(b.audible, b.volume, b.options);
  }
  if ( sound.playing ) await sound.stop({ volume: 0, fade: TURN });
  if ( live() && !taken(b) ) await sound.play({ volume: 0, offset: 0, loop: false });
  if ( !live() ) return void (going.has(b.src) || sound._manager || await sound.stop());   // its trap stopped it while it was starting
  if ( taken(b) ) return leave(b);
  if ( !b.audible ) { drop(b.src); return void await sound.stop(); }
  if ( !sound.playing ) return void later(b, LEAVE / 1000, again);   // stopped meanwhile by another source: a little later, from its start
  b.phase = "play";
  later(b, times.out, () => out(b, times.fade));
  await b.core(true, b.volume, { ...b.options, fade: times.fade * 1000 });
}

/** After a silence: the layer says who begins. */
const again = b => { drop(b.src); ask(); };

async function out(b, fade) {
  const mine = () => b.sound._manager === b.source;
  if ( !mine() ) return leave(b);
  b.phase = "out";
  await b.sound.fade(0, { duration: fade * 1000 });
  if ( going.get(b.src) !== b ) return;
  if ( !mine() ) return leave(b);
  await b.core(false, 0, { fade: 0 });
  if ( going.get(b.src) !== b ) return;
  if ( taken(b) ) return leave(b);
  b.phase = "rest";
  later(b, b.pause, again);   // of the trap that has it now
}

/** The breath of this file as this source finds it, when the layer hears that source: null when there is none to go on with. */
function held(src, { source, core, pause }) {
  const b = going.get(src);
  if ( !b ) return null;
  if ( b.source !== source ) {   // another trap with the same file is the nearer now
    // A fade under way is handed over, and goes on to its silence. Otherwise the core takes the sound back at once: it gives it this trap's
    // own muffling, behind a wall or not, only when it sees the sound change hands.
    if ( b.sound?._manager === b.source ) b.sound._manager = ((pause > 0) && (b.phase === "out")) ? source : null;
    if ( !(pause > 0) ) {
      drop(src);
      if ( b.sound?.playing ) b.sound.loop = true;
      return null;
    }
    source.sound ??= b.sound;
    Object.assign(b, { source, core, pause });
  }
  if ( !taken(b) || (b.phase === "play") || (b.phase === "loop") ) return b;
  // An ambient sound had it meanwhile, and gives it back.
  if ( b.phase === "start" ) { b.sound._manager = null; return b; }
  drop(src);
  return null;
}

/** What the layer asks of this source, at each refresh. */
async function sync(mine, audible, volume, options={}) {
  const { source, core, pause } = mine, src = source.data.path;
  let b = held(src, mine);
  // Stopped by another source, which the layer spoke to when nobody heard the file: the core would play it from anywhere, round and round.
  if ( audible && (b?.phase === "play") && !b.sound.playing ) { drop(src); b = null; }
  if ( !(pause > 0) ) return core(audible, volume, options);
  if ( !b ) {
    if ( !audible ) return core(false, volume, options);
    const fresh = { src, source, core, pause, sound: null, phase: "start", timer: null, audible, volume, options };
    going.set(src, fresh);
    return begin(fresh);
  }
  Object.assign(b, { audible, volume, options });
  if ( b.phase === "loop" ) return core(audible, volume, options);
  if ( (b.phase === "start") || (b.phase === "rest") ) return;
  if ( !audible ) { drop(src); return core(false, volume, options); }
  if ( b.phase === "play" ) return core(true, volume, options);
}

/** Gives this source its breath. Returns what ends it: the sound goes in a short fade, then the source. */
export function breathe(source, pause) {
  const src = source.data.path, mine = { source, core: source.sync.bind(source), pause };
  // The core does not wait for its playback: a missing file would be an error in the console at each refresh. Said once, then silence.
  let missing = false;
  source.sync = async (...args) => {
    if ( !missing ) await sync(mine, ...args).catch(err => { missing = true; if ( going.get(src)?.source === source ) drop(src); log.warn(`trap sound ${src}:`, err?.message ?? err); });
  };
  return () => {
    if ( going.get(src)?.source === source ) drop(src);
    // Let go of before the source is destroyed, which would cut it short; never the sound another source plays.
    if ( source.sound?._manager === source ) mine.core(false, 0, { fade: LEAVE }).catch(err => log.warn(`trap sound ${src}:`, err?.message ?? err));
    source.destroy();
  };
}
