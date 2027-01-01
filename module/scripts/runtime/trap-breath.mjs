/**
 * TRP-225: plays a trap's sound that goes on with a fade and a silence between two plays of its file (core/trap-breath.mjs), on this client,
 * at its own pace. It lives between Foundry's layer of ambient sounds, which says at each refresh whether the sound is heard here and how
 * loud, and the source's own playback, which keeps the distance, the walls and the user's volume.
 *
 * Foundry has one sound for one file: two traps that play the same one are heard as the nearer, and share one breath.
 */
import { log } from "../shared.mjs";
import { breathOf } from "../core/trap-breath.mjs";

/** Milliseconds a sound takes to go when its trap stops it. */
const LEAVE = 500;

/** The file → its breath: `{ source, core, pause, phase, timer, audible, volume, options }`, phase « start », « play », « out », « rest » or « loop ». */
const going = new Map();

/** Is this sound in its silence? (scenarios) */
export const isResting = source => going.get(source.data.path)?.phase === "rest";

function drop(src) {
  clearTimeout(going.get(src)?.timer);
  going.delete(src);
}

const later = (b, seconds, next) => {
  b.timer = setTimeout(() => next(b).catch(err => { drop(b.src); log.warn(`trap sound ${b.src}:`, err?.message ?? err); }), seconds * 1000);
};

async function begin(b) {
  const live = () => going.get(b.src) === b;
  if ( !b.audible ) return void drop(b.src);   // the next refresh that hears it begins again
  b.phase = "start";
  const sound = b.source.sound ??= game.audio.create({ src: b.src, context: game.audio.environment, singleton: true });
  if ( !sound.loaded ) await sound.load();
  if ( !live() ) return;
  const times = breathOf(sound.duration, b.pause);
  if ( !times ) {
    b.phase = "loop";
    return b.core(b.audible, b.volume, b.options);
  }
  await sound.play({ volume: 0, offset: 0, loop: false });
  // Stopped while it was starting: by its trap (nobody has it now), or out of earshot.
  if ( !live() ) return void (going.has(b.src) || await sound.stop());
  if ( !b.audible ) { drop(b.src); return void await sound.stop(); }
  b.phase = "play";
  later(b, times.out, () => out(b, times));
  await b.core(true, b.volume, { ...b.options, fade: times.fade * 1000 });
}

async function out(b, { fade, rest }) {
  b.phase = "out";
  await b.source.sound?.fade(0, { duration: fade * 1000 });
  if ( going.get(b.src) !== b ) return;
  await b.core(false, 0, { fade: 0 });
  if ( going.get(b.src) !== b ) return;
  b.phase = "rest";
  later(b, rest, begin);
}

/** What the layer asks of this source, at each refresh. */
async function sync({ source, core, pause }, audible, volume, options={}) {
  const src = source.data.path;
  let b = going.get(src);
  if ( b && (b.source !== source) ) {   // another trap with the same file is the nearer now
    if ( pause > 0 ) Object.assign(b, { source, core, pause });
    else { const { sound } = b.source; drop(src); b = null; await sound?.stop(); }
  }
  if ( !(pause > 0) ) return core(audible, volume, options);
  if ( !b ) {
    if ( !audible ) return core(false, volume, options);
    going.set(src, b = { src, source, core, pause, phase: "start", timer: null, audible, volume, options });
    return begin(b);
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
    const held = going.get(src);
    if ( held?.source === source ) drop(src);
    // Let go of before the source is destroyed, which would cut it short.
    mine.core(false, 0, { fade: LEAVE }).catch(err => log.warn(`trap sound ${src}:`, err?.message ?? err));
    source.destroy();
  };
}
