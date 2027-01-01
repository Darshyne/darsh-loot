/**
 * TRP-208, TRP-212: the screen « Its effects » of the « Create a trap » window — a visual and a sound on the trap, the same in the zone it
 * strikes, and how long they last. Pure. The state holds one choice for each (core/trap-fx.mjs) and `loop`: true, they go on for as long as the
 * trap has gone off; false, once; null, a trap whose choices differ (set by a script), left as they are until the GM answers.
 */
import { normalizeFx } from "./trap-fx.mjs";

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

/** Said to be « None »: their fields. */
export const silentEffects = effects => SILENCED.filter(field => effects[field].mode === "none");

/** The choices of a trap. With none yet: in a loop for one that acts each round (turning blades, jets of flame), once for any other. */
export function readEffects(trap={}) {
  const effects = Object.fromEntries(EFFECT_FIELDS.map(field => [field, normalizeFx(STORED[field].reduce((o, key) => o?.[key], trap))]));
  const loops = chosenEffects(effects).map(field => effects[field].loop === true);
  return { ...effects, loop: !loops.length ? (trap.eachRound === true) : loops.every(l => l === loops[0]) ? loops[0] : null };
}

/** One gesture: a file chosen or removed (empty), « None » (`SILENCE`, in the zone only), or how long they last (`loop`: nothing to say of it while no file is chosen). A file keeps what was shown when it was chosen. Null when the field is none of these; the same when nothing changes. */
export function setEffect(effects, field, value) {
  if ( field === "loop" ) return (!chosenEffects(effects).length || (String(effects.loop) === String(value))) ? effects : { ...effects, loop: String(value) === "true" };
  if ( !STORED[field] ) return null;
  if ( value === SILENCE ) return (!SILENCED.includes(field) || (effects[field].mode === "none")) ? effects : { ...effects, [field]: { mode: "none", src: "" } };
  if ( !value && (effects[field].mode === "none") ) return { ...effects, [field]: { mode: "auto", src: "" } };
  const src = String(value ?? "").trim();
  return (src === effectFile(effects[field])) ? effects : { ...effects, [field]: src ? { mode: "pick", src, ...(effects.loop ? { loop: true } : {}) } : { mode: "auto", src: "" } };
}

/** Does this file go on? Each its own answer when they differ. */
export const goesOn = (effects, field) => !!effectFile(effects[field]) && (effects.loop ?? (effects[field].loop === true));

/** The choices in the trap's settings, over what it holds of them that this screen does not know. `loop` is always said: Foundry merges what is written, one left out would stay. */
export function trapWithEffects(trap, effects) {
  const held = field => { const raw = STORED[field].reduce((o, key) => o?.[key], trap); return (raw && (typeof raw === "object")) ? raw : {}; };
  const stored = field => ({ ...held(field), mode: effects[field].mode, src: effects[field].src, loop: goesOn(effects, field) });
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
