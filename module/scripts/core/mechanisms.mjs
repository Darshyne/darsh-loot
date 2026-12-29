/**
 * Mechanisms (step 13, SPEC §3.13): levers, buttons, plates and their actions — pure rules, without Foundry.
 *
 * A « DAS · Mécanisme » goes off on click, on a token's entry, or both. It works **toggling** (two positions:
 * each time, the actions are reversed — the open door closes again), **once** (then nothing more), or **every time** (the
 * same actions). Its actions: door, light, tile, sound, trap, macro.
 */

/** How a mechanism (or an area trap) goes off: on click, on a token's entry, or both. */
export const ACTIVATIONS = Object.freeze(["click", "enter", "both"]);

/** Does it go off that way (`how`: "click" or "enter")? An unknown value counts as "on entry" for a trap. */
export function activatesOn(activation, how) {
  const a = ACTIVATIONS.includes(activation) ? activation : "enter";
  return (a === "both") || (a === how);
}

export const MECHANISM_MODES = Object.freeze(["toggle", "once", "always"]);

/** The action types, and for each its possible effects (the first by default). */
export const ACTION_MODES = Object.freeze({
  door: Object.freeze(["open", "close", "toggle", "lock", "unlock"]),
  light: Object.freeze(["on", "off", "toggle"]),
  tile: Object.freeze(["show", "hide", "toggle"]),
  sound: Object.freeze(["play"]),
  trap: Object.freeze(["fire"]),
  macro: Object.freeze(["gm", "user"])
});
export const ACTION_TYPES = Object.freeze(Object.keys(ACTION_MODES));

/** The documents an action targets (chosen on the map, or by UUID). Sound targets a file. */
export const ACTION_TARGETS = Object.freeze({
  door: Object.freeze(["Wall"]),
  light: Object.freeze(["AmbientLight"]),
  tile: Object.freeze(["Tile"]),
  sound: Object.freeze([]),
  trap: Object.freeze(["RegionBehavior", "Token"]),
  macro: Object.freeze(["Macro"])
});

/** The opposite effect, for a toggle coming back. "toggle", "play", "fire", macros: the same. */
const OPPOSITE = Object.freeze({ open: "close", close: "open", lock: "unlock", unlock: "lock", on: "off", off: "on", show: "hide", hide: "show" });

/** A complete action, from raw data (form, document). */
export function normalizeAction(raw={}) {
  const type = ACTION_TYPES.includes(raw.type) ? raw.type : "door";
  const modes = ACTION_MODES[type];
  const text = v => ((typeof v === "string") ? v.trim() : "");
  const volume = Number(raw.volume);
  return {
    type,
    target: text(raw.target) || null,
    mode: modes.includes(raw.mode) ? raw.mode : modes[0],
    src: text(raw.src),
    volume: (Number.isFinite(volume) && (raw.volume !== "") && (raw.volume !== null)) ? Math.min(1, Math.max(0, volume)) : 0.8
  };
}

/** An action that has something to act with: a target (a file for a sound). */
export function actionReady(action) {
  return (action.type === "sound") ? !!action.src : !!action.target;
}

/**
 * What operating a mechanism in this state does: `{ run, reverse, next }` — `run`: do its actions; `reverse`: in
 * reverse (a toggle coming back); `next`: its new state (`active`, `used`).
 */
export function actuation({ mode="toggle", active=false, used=false }={}) {
  if ( mode === "once" ) return used ? { run: false, reverse: false, next: {} } : { run: true, reverse: false, next: { used: true, active: true } };
  if ( mode === "always" ) return { run: true, reverse: false, next: {} };
  return { run: true, reverse: !!active, next: { active: !active } };
}

/** The effect of an action, on the way out or back of a toggle. */
export function actionMode(action, reverse=false) {
  return reverse ? (OPPOSITE[action.mode] ?? action.mode) : action.mode;
}

/** On a toggle's way back, a trap does not go off again (putting the lever back does not relaunch the darts); the rest is reversed. */
export function runsOnReverse(action) {
  return action.type !== "trap";
}

/**
 * The change of a door (the core's `ds`) for this effect, or null if there is nothing to change. `states`: `CONST.WALL_DOOR_STATES`
 * (CLOSED 0, OPEN 1, LOCKED 2). Opening a locked door opens it (the mechanism works the lock); locking closes it.
 */
export function doorChange(mode, ds, states={ CLOSED: 0, OPEN: 1, LOCKED: 2 }) {
  let next = ds;
  if ( mode === "open" ) next = states.OPEN;
  else if ( mode === "close" ) next = (ds === states.OPEN) ? states.CLOSED : ds;
  else if ( mode === "toggle" ) next = (ds === states.OPEN) ? states.CLOSED : states.OPEN;
  else if ( mode === "lock" ) next = states.LOCKED;
  else if ( mode === "unlock" ) next = (ds === states.LOCKED) ? states.CLOSED : ds;
  return (next === ds) ? null : { ds: next };
}

/** The change of a light or a tile (`hidden`) for this effect, or null. Light up / show: `hidden` false. */
export function visibilityChange(mode, hidden) {
  let next = hidden;
  if ( ["on", "show"].includes(mode) ) next = false;
  else if ( ["off", "hide"].includes(mode) ) next = true;
  else if ( mode === "toggle" ) next = !hidden;
  return (next === hidden) ? null : { hidden: next };
}

/** The image of the mechanism's tile in this position, or null if the GM gave none. */
export function imageFor(active, { imageOn="", imageOff="" }={}) {
  const src = active ? imageOn : imageOff;
  return src || null;
}
