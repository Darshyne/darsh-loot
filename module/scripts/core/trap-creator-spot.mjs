/**
 * TRP-208, step « spot it, disarm it » of the « Create a trap » window: is it hidden, with which DCs, and what happens once it has gone off.
 * Pure. The draft holds what is typed, as text: `{ hidden, skill, spotDc, disarmDc, rearm, delay }`; an empty disarm DC is a disarming that
 * always succeeds (TRP-176). `skills` and `tools` are not asked: a magical trap (Arcana) is made one in the trap's own window, and stays one here.
 */

/** What is offered, in display order. */
export const SPOT_SKILLS = Object.freeze(["prc", "inv"]);
export const REARM_CHOICES = Object.freeze(["never", "gm", "time"]);

const DELAY_MAX = 99999;

/** The ready-made trap's answers, from what its tokens are born with. */
export const startSpot = ({ hidden, disarmDc }) => ({ hidden: hidden.enabled, skill: hidden.skill, spotDc: String(hidden.dc), disarmDc: String(disarmDc), rearm: "never", delay: "60",
  skills: SPOT_SKILLS, tools: "thief" });

const READ = {
  hidden: value => value === "true",
  skill: (value, { skills }) => (skills.includes(value) ? value : undefined),
  rearm: value => (REARM_CHOICES.includes(value) ? value : undefined)
};

/** One field typed or chosen; null when it is none of these, the same answers when it is not one offered. */
export function setSpot(spot, field, value) {
  if ( !Object.hasOwn(spot, field) || ["skills", "tools"].includes(field) ) return null;
  const read = READ[field] ? READ[field](String(value), spot) : String(value ?? "");
  return ((read === undefined) || (read === spot[field])) ? spot : { ...spot, [field]: read };
}

const whole = (text, max) => /^\d+$/.test(text.trim()) && (Number(text) >= 1) && (Number(text) <= max);

/** The fields that are wrong, in the order of the screen. A field that is not shown is never wrong. */
export function spotProblems({ hidden, spotDc, disarmDc, rearm, delay }) {
  return [hidden && !whole(spotDc, 40) && "spotDc", disarmDc.trim() && !whole(disarmDc, 40) && "disarmDc", (rearm === "time") && !whole(delay, DELAY_MAX) && "delay"].filter(Boolean);
}

/** What its tokens are born with, once these answers are in it. */
export function trapWithSpot(trap, { hidden, skill, spotDc, disarmDc, rearm, delay }) {
  const spot = hidden ? { enabled: true, skill, dc: Number(spotDc) } : { enabled: false };
  return { ...trap, disarmDc: disarmDc.trim() ? Number(disarmDc) : null, hidden: { ...trap.hidden, ...spot }, rearm, ...((rearm === "time") ? { delay: Number(delay) } : {}) };
}

/** How it is spotted and disarmed, for the sentence that reads the trap aloud. `sure`: this screen was reached. */
export function saySpot(spot, sure) {
  const wrong = spotProblems(spot), missing = { key: "Say.missing", data: {}, sure: false };
  return [
    wrong.includes("spotDc") ? missing : spot.hidden ? { key: "Say.hidden", data: { skill: spot.skill, dc: Number(spot.spotDc) }, sure } : { key: "Say.seen", data: {}, sure },
    wrong.includes("disarmDc") ? missing : spot.disarmDc.trim() ? { key: (spot.tools === "arc") ? "Say.disarmArcana" : "Say.disarm", data: { dc: Number(spot.disarmDc) }, sure } : { key: "Say.disarmSure", data: {}, sure }
  ];
}
