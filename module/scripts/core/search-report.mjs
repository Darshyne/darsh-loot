/**
 * What a search rolls and what each roll finds (OBJ-55 to OBJ-59): pure rules, read by the search itself and by the message it leaves the GMs.
 */
import { HIDDEN_SKILLS, alreadyTried } from "./hidden.mjs";

/** What this character may still find among the hidden things within reach. */
export const untried = (things, actorId) => things.filter(thing => !alreadyTried(thing.tried, actorId));

/** The skills one search rolls: always Perception, plus each other skill something still to find is found with (OBJ-55). */
export function searchSkills(things) {
  const asked = new Set(["prc", ...things.map(thing => thing.hidden.skill)]);
  return Object.keys(HIDDEN_SKILLS).filter(skill => asked.has(skill));
}

/** The kinds of addition the report can name (`DLO.Hidden.Report.Added.<kind>`). */
export const ADDED_KINDS = ["die", "reroll", "set"];

/** What was added to a search, as the engine hands it over (or another client sends it back): its kind is one the report can name, or null. */
export const addedDie = die => (ADDED_KINDS.includes(die?.kind) ? die : null);

/**
 * The outcome of a search for every hidden thing within reach.
 * @param {{ hidden: { skill: string, dc: number }, tried: string[] }[]} things
 * @param {string} actorId
 * @param {Record<string, number|null>} totals   skill → total, null when it could not be rolled
 * @returns {{ thing: object, skill: string, dc: number, outcome: "found"|"missed"|"tried" }[]}
 */
export function judgeSearch(things, actorId, totals) {
  return things.map(thing => {
    const { skill, dc } = thing.hidden, total = totals[skill];
    const beaten = Number.isFinite(total) && (total >= dc);
    return { thing, skill, dc, outcome: alreadyTried(thing.tried, actorId) ? "tried" : (beaten ? "found" : "missed") };
  });
}
