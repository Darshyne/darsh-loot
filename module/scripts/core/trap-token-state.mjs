/**
 * The one state of a trap token (TRP-147, TRP-161), pure: which of the six it is in, what putting it in one writes, and what an update
 * drags along so that the token's « hidden » and « spotted » never disagree. Nothing here is stored beyond the trap's own settings:
 * the icon (runtime/trap-token-look.mjs) and the status panel (runtime/trap-token-state.mjs) only show what `trapStateOf` answers.
 */

/** In the order of the status panel. `gm`: its icon is for the GM alone. */
export const TRAP_STATES = Object.freeze([
  { id: "hidden", icon: "trap-hidden", gm: true },
  { id: "spotted", icon: "trap-spotted" },
  { id: "sprung", icon: "trap-sprung" },
  { id: "disarmed", icon: "trap-disarmed" },
  { id: "destroyed", icon: "trap-destroyed" },
  { id: "out", icon: "trap-out", gm: true }
].map(Object.freeze));

/**
 * @param {object} t
 * @param {boolean} [t.masked]     out of play
 * @param {boolean} [t.known]      found by the players, or never hidden
 * @param {boolean} [t.armed]      armed at this instant (core/traps.mjs `armedAt`)
 * @param {{ destroyed?: boolean, disarmed?: boolean, triggeredAt?: number|null }} t.trap
 * @returns {"hidden"|"spotted"|"sprung"|"disarmed"|"destroyed"|"out"}
 */
export function trapStateOf({ masked=false, known=false, armed=true, trap={} }) {
  if ( masked ) return "out";
  if ( trap.destroyed ) return "destroyed";
  // A trap that never rearms is written disarmed as it goes off (core/traps.mjs `firedUpdate`); the hour tells it from a disarmed one.
  if ( !armed && Number.isFinite(trap.triggeredAt) ) return "sprung";
  if ( trap.disarmed ) return "disarmed";
  if ( !armed ) return "sprung";
  return known ? "spotted" : "hidden";
}

/** What « seen by the players » is, in the trap's settings: found, or never hidden. */
export const knownOf = hidden => (hidden?.enabled === false) || (hidden?.found === true);

/**
 * TRP-170: the marks a GM's token carries beside its state's icon — disarmed while the players never saw it (nothing else tells it from a
 * trap disarmed before their eyes), and « no image for the players ».
 * @param {string} id   its state
 * @param {{ hidden: object, trap: { noImage?: boolean } }} h
 * @returns {("hidden"|"noImage")[]}
 */
export const gmMarks = (id, h) => [...(((id === "disarmed") && !knownOf(h.hidden)) ? ["hidden"] : []), ...(h.trap.noImage ? ["noImage"] : [])];

/** The writes that show the trap to the players or hide it, whatever else its state. */
export const sightChanges = known => ({ "hidden.found": known, "source.hidden.found": known, ...(known ? {} : { "hidden.enabled": true }) });

/**
 * What putting the trap in this state writes (paths of its settings). « out » is not here: it takes the whole group out of play.
 * @param {string} id
 * @param {{ rearm?: string }} trap
 * @param {number} now   world time, seconds
 */
export function stateChanges(id, trap, now) {
  const live = { armed: true, disarmed: false, destroyed: false, triggeredAt: null };
  switch ( id ) {
    case "hidden": return { ...live, ...sightChanges(false) };
    case "spotted": return { ...live, ...sightChanges(true) };
    case "sprung": return { ...live, armed: false, disarmed: !["gm", "time"].includes(trap?.rearm), triggeredAt: now, ...sightChanges(true) };
    case "disarmed": return { armed: false, disarmed: true, destroyed: false, triggeredAt: null };
    case "destroyed": return { armed: false, disarmed: true, destroyed: true, triggeredAt: null, ...sightChanges(true) };
    default: return null;
  }
}

/** A state unticked in the panel: the trap is in play again, seen by the players or not as it was; those two are each other's opposite. */
export function afterUntick(id, known) {
  if ( id === "hidden" ) return "spotted";
  if ( id === "spotted" ) return "hidden";
  return known ? "spotted" : "hidden";
}

/**
 * What an update of a trap token drags along, so that nothing is written twice nor half: the GM's eye (`hidden` on the token) finds or
 * conceals the trap, a trap found or concealed shows or hides its token; « disarmed » forgets when it went off; a trap put back in
 * working order is no longer destroyed.
 * @param {object} raw        the trap's stored settings
 * @param {object} changes    what the update changes in them (nested)
 * @param {boolean} [eye]     the token's new `hidden`, when the update changes it
 * @returns {{ trap: object, shown: boolean|null }}  `trap`: paths to write as well; `shown`: whether the players see the token, null: as it is
 */
export function stateConsequences(raw={}, changes={}, eye) {
  const trap = {};
  let shown = null;
  const h = changes.hidden ?? {};
  if ( ("found" in h) || ("enabled" in h) ) shown = knownOf({ ...(raw.hidden ?? {}), ...h });
  else if ( (typeof eye === "boolean") && (knownOf(raw.hidden) === eye) ) {
    shown = !eye;
    Object.assign(trap, sightChanges(shown));
  }
  if ( (changes.disarmed === true) && !("triggeredAt" in changes) && !("destroyed" in changes) ) trap.triggeredAt = null;
  if ( raw.destroyed && !("destroyed" in changes) && ((changes.disarmed === false) || (changes.armed === true)) ) {
    trap.destroyed = false;
    if ( !("disarmed" in changes) ) trap.disarmed = false;
  }
  return { trap, shown };
}
