/**
 * TRP-208, TRP-212: the screen « Its effects » of the « Create a trap » window — a visual and a sound on the trap, the same in the zone it
 * strikes, and how long they last. Pure. The state holds one choice for each (core/trap-fx.mjs) and `loop`: true, they go on for as long as the
 * trap has gone off; false, once; null, a trap whose choices differ (set by a script), left as they are until the GM answers.
 */
import { normalizeFx } from "./trap-fx.mjs";

/** The four files, in display order, and where the trap's settings keep each. */
const STORED = Object.freeze({ trapVisual: ["onTrap", "animation"], trapSound: ["onTrap", "sound"], zoneVisual: ["animation"], zoneSound: ["sound"] });
export const EFFECT_FIELDS = Object.freeze(Object.keys(STORED));

/** The file chosen, or an empty text. */
export const effectFile = fx => ((fx.mode === "pick") ? fx.src : "");

/** The files chosen: their fields. */
export const chosenEffects = effects => EFFECT_FIELDS.filter(field => effectFile(effects[field]));

/** The choices of a trap. With none yet: in a loop for one that acts each round (turning blades, jets of flame), once for any other. */
export function readEffects(trap={}) {
  const effects = Object.fromEntries(EFFECT_FIELDS.map(field => [field, normalizeFx(STORED[field].reduce((o, key) => o?.[key], trap))]));
  const loops = chosenEffects(effects).map(field => effects[field].loop === true);
  return { ...effects, loop: !loops.length ? (trap.eachRound === true) : loops.every(l => l === loops[0]) ? loops[0] : null };
}

/** One gesture: a file chosen or removed (empty), or how long they last (`loop`). Null when the field is none of these; the same when nothing changes. */
export function setEffect(effects, field, value) {
  if ( field === "loop" ) return (String(effects.loop) === String(value)) ? effects : { ...effects, loop: String(value) === "true" };
  if ( !STORED[field] ) return null;
  const src = String(value ?? "").trim();
  return (src === effectFile(effects[field])) ? effects : { ...effects, [field]: src ? { mode: "pick", src } : { mode: "auto", src: "" } };
}

/** The choices in the trap's settings. `loop` is always said: Foundry merges what is written, one left out would stay. */
export function trapWithEffects(trap, effects) {
  const stored = field => { const { loop, ...fx } = effects[field]; return { ...fx, loop: !!effectFile(fx) && (effects.loop ?? (loop === true)) }; };
  return { ...trap, animation: stored("zoneVisual"), sound: stored("zoneSound"), onTrap: { animation: stored("trapVisual"), sound: stored("trapSound") } };
}
