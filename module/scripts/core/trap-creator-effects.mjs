/**
 * TRP-208, TRP-212: the screen « Its effects » of the « Create a trap » window — a visual and a sound on the trap, the same in the zone it
 * strikes, and how long they last. Pure. The state holds one choice for each (core/trap-fx.mjs) and `loop`: true, they go on for as long as the
 * trap has gone off; false, once; null, a trap whose choices differ (set by a script), left as they are until the GM answers. The same of its
 * sounds: `volume`, 0 to 1 (TRP-227), and `pause`, the seconds of silence between two plays of one that goes on (TRP-225).
 */
import { PAUSE, PAUSE_MAX } from "./trap-breath.mjs";
import { VOLUME, normalizeFx, volumeOf } from "./trap-fx.mjs";

/** The four files, in display order, and where the trap's settings keep each. */
const STORED = Object.freeze({ trapVisual: ["onTrap", "animation"], trapSound: ["onTrap", "sound"], zoneVisual: ["animation"], zoneSound: ["sound"] });
export const EFFECT_FIELDS = Object.freeze(Object.keys(STORED));

/** In the zone, where DAS · Animations plays its own: « None », instead of a file. Not a path any file may have. */
export const SILENCE = ":none";
const SILENCED = Object.freeze(["zoneVisual", "zoneSound"]);

/** The file chosen, or an empty text. */
export const effectFile = fx => ((fx.mode === "pick") ? fx.src : "");

/** The files chosen: their fields. */
export const chosenEffects = effects => EFFECT_FIELDS.filter(field => effectFile(effects[field]));

const SOUNDS = Object.freeze(["trapSound", "zoneSound"]);

/** The sounds chosen: their fields. */
export const chosenSounds = effects => SOUNDS.filter(field => effectFile(effects[field]));

/** Said to be « None »: their fields. */
export const silentEffects = effects => SILENCED.filter(field => effects[field].mode === "none");

/** What these all say, or null when they differ; `none` when there are none. */
const common = (values, none) => (!values.length ? none : values.every(v => v === values[0]) ? values[0] : null);

/**
 * The choices of a trap. With none yet: in a loop for one that acts each round (turning blades, jets of flame), once for any other. A sound
 * that goes on already, with no silence written, keeps going round without one.
 */
export function readEffects(trap={}) {
  const effects = Object.fromEntries(EFFECT_FIELDS.map(field => [field, normalizeFx(STORED[field].reduce((o, key) => o?.[key], trap))]));
  const loops = chosenEffects(effects).map(field => effects[field].loop === true);
  const sounds = chosenSounds(effects).map(field => effects[field]);
  return { ...effects, loop: common(loops, trap.eachRound === true), volume: common(sounds.map(volumeOf), VOLUME),
    pause: common(sounds.filter(s => s.loop).map(s => s.pause ?? 0), PAUSE) };
}

/** How loud, in percents, or the silence, in seconds: of sounds chosen, and that go on. */
function setLevel(effects, field, value) {
  const most = (field === "volume") ? 100 : PAUSE_MAX, n = Math.round(Number(value));
  if ( !Number.isFinite(n) || !((field === "volume") ? chosenSounds(effects) : loopingSounds(effects)).length ) return effects;
  const kept = Math.min(most, Math.max(0, n)) / ((field === "volume") ? 100 : 1);
  return (kept === effects[field]) ? effects : { ...effects, [field]: kept };
}

/** One gesture: how loud or how long a silence (`setLevel`), a file chosen or removed (empty), « None » (`SILENCE`, in the zone only), or how long they last (`loop`: nothing to say of it while no file is chosen). A file keeps what was shown when it was chosen. Null when the field is none of these; the same when nothing changes. */
export function setEffect(effects, field, value) {
  if ( field === "loop" ) return (!chosenEffects(effects).length || (String(effects.loop) === String(value))) ? effects : { ...effects, loop: String(value) === "true" };
  if ( (field === "volume") || (field === "pause") ) return setLevel(effects, field, value);
  if ( !STORED[field] ) return null;
  if ( value === SILENCE ) return (!SILENCED.includes(field) || (effects[field].mode === "none")) ? effects : { ...effects, [field]: { mode: "none", src: "" } };
  if ( !value && (effects[field].mode === "none") ) return { ...effects, [field]: { mode: "auto", src: "" } };
  const src = String(value ?? "").trim();
  return (src === effectFile(effects[field])) ? effects : { ...effects, [field]: src ? { mode: "pick", src, ...(effects.loop ? { loop: true } : {}) } : { mode: "auto", src: "" } };
}

/** Does this file go on? Each its own answer when they differ. */
export const goesOn = (effects, field) => !!effectFile(effects[field]) && (effects.loop ?? (effects[field].loop === true));

/** The sounds that go on: their fields. */
export const loopingSounds = effects => chosenSounds(effects).filter(field => goesOn(effects, field));

/** Two sounds that each have their own volume, or their own silence: both chosen, and both going on for the silence. */
export const levelsDiffer = (effects, field) => (effects[field] === null) && (((field === "volume") ? chosenSounds(effects) : loopingSounds(effects)).length > 1);

/** What a sound's own settings say, when it is not what goes without saying, or when they say something already. */
function levelsOf(effects, field, held) {
  if ( !chosenSounds(effects).includes(field) ) return {};
  const volume = effects.volume ?? volumeOf(effects[field]), pause = effects.pause ?? effects[field].pause ?? 0;
  return { ...(((volume !== VOLUME) || ("volume" in held)) ? { volume } : {}), ...((goesOn(effects, field) && (pause || ("pause" in held))) ? { pause } : {}) };
}

/** The choices in the trap's settings, over what it holds of them that this screen does not know. `loop` is always said: Foundry merges what is written, one left out would stay. */
export function trapWithEffects(trap, effects) {
  const held = field => { const raw = STORED[field].reduce((o, key) => o?.[key], trap); return (raw && (typeof raw === "object")) ? raw : {}; };
  const stored = field => ({ ...held(field), mode: effects[field].mode, src: effects[field].src, loop: goesOn(effects, field), ...levelsOf(effects, field, held(field)) });
  return { ...trap, animation: stored("zoneVisual"), sound: stored("zoneSound"), onTrap: { ...trap.onTrap, animation: stored("trapVisual"), sound: stored("trapSound") } };
}

/** Would both write the same? How long nothing lasts is no difference. */
export const sameEffects = (a, b) => JSON.stringify(trapWithEffects({}, a)) === JSON.stringify(trapWithEffects({}, b));

/** What the GM touched, on what the trap is now. No file left there: how long theirs last is what they were shown. */
export function rebasedEffects(was, mine, now) {
  const same = key => JSON.stringify(was[key]) === JSON.stringify(mine[key]);
  const out = Object.fromEntries(Object.keys(now).map(key => [key, same(key) ? now[key] : mine[key]]));
  return (chosenEffects(out).length && !chosenEffects(now).length) ? { ...out, loop: mine.loop === true } : out;
}
