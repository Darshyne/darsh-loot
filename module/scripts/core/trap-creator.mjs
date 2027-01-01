/**
 * TRP-207, TRP-208: what the step-by-step « Create a trap » window knows — its screens in order, what is missing on each, which ones can be
 * reached, and the sentence that reads the trap aloud. Pure: plain data in and out, no text (keys of the lang files under
 * `TrapCreator.`) and no Foundry global.
 *
 * The window works on one plain state: `{ from, name, img, images, effects, folder, values, zones, spot }` — `images` those of its states (core/trap-images.mjs), `effects` what it shows and plays when it strikes (core/trap-creator-effects.mjs) — `values` the simple trap's form
 * (core/simple-trap.mjs), `zones` the shapes chosen (core/trap-creator-zones.mjs), `spot` its discovery, its disarming and its rearming
 * (core/trap-creator-spot.mjs), `from` « new » or « copy » (core/trap-creator-source.mjs adds what it comes from). It starts as a complete trap (the ready-made « Simple trap »), so that every screen after the name can be
 * passed. `text`: the GM's own words (core/trap-creator-text.mjs), null when the trap's text is not to be touched.
 */
import { setSimpleValue, simpleProblems } from "./simple-trap.mjs";
import { setZone, startZones, trapWithZones } from "./trap-creator-zones.mjs";
import { saySpot, setSpot, spotProblems, startSpot, trapWithSpot } from "./trap-creator-spot.mjs";
import { copiedSettings } from "./trap-creator-source.mjs";
import { tidyWords } from "./trap-creator-text.mjs";
import { chosenEffects, readEffects, setEffect, silentEffects, trapWithEffects } from "./trap-creator-effects.mjs";
import { IMAGE_STATES, normalizeImages } from "./trap-images.mjs";
import { MODEL_VALUES, modelTrap } from "./simple-trap-model.mjs";

export const CREATOR_STEPS = Object.freeze(["start", "look", "strike", "trigger", "hits", "spot", "images", "effects", "text", "check"]);

/** The screens of this trap, in order: one being changed has no starting point to choose. */
export const stepsOf = state => (state.edit ? CREATOR_STEPS.slice(1) : CREATOR_STEPS);

/** A new trap. */
export const startCreator = ({ name="", img="", folder=null }={}) => ({ from: "new", source: "", proposed: "", name: String(name ?? "").trim(), img, folder, first: img, values: { ...MODEL_VALUES },
  images: normalizeImages(), effects: readEffects(), zones: startZones(), spot: startSpot(modelTrap()), text: "" });

/** What the tokens of the trap chosen are born with (`prototypeToken.flags.darsh-loot.trap`). */
export function chosenTrap(state) {
  if ( state.was ) return copiedSettings(state);
  const trap = { ...trapWithSpot(trapWithZones(modelTrap(), state.zones), state.spot), ...(Object.values(state.images).some(Boolean) ? { images: state.images } : {}) };
  return (chosenEffects(state.effects).length || silentEffects(state.effects).length) ? trapWithEffects(trap, state.effects) : trap;
}

/** « A new trap » or « Copy a trap »: going back to a new one gives up the trap copied, never the name typed. */
function setFrom(state, value) {
  if ( (value === state.from) || !["new", "copy"].includes(value) ) return state;
  return ((value === "new") && state.was) ? startCreator({ name: (state.name === state.proposed) ? "" : state.name, folder: state.folder, img: state.first }) : { ...state, from: value };
}

/** « — Choose — » again: still a copy, of none yet. */
export const withoutSource = state => (state.was ? { ...setFrom(state, "new"), from: "copy" } : state);

/** One field typed or chosen: the trap's own (`name`, `img`), a state's image (`sprung`…), an effect's file or how long they last, a shape's, its discovery's, else the simple form's. An unknown field or kind changes nothing. */
export function setCreatorValue(state, field, value) {
  if ( (field === "name") || (field === "img") ) return { ...state, [field]: String(value ?? "") };
  if ( IMAGE_STATES.includes(field) ) return { ...state, images: normalizeImages({ ...state.images, [field]: value }) };
  const effects = setEffect(state.effects, field, value);
  if ( effects ) return (effects === state.effects) ? state : { ...state, effects };
  if ( field === "text" ) {
    const text = tidyWords(value);
    return ((state.text === null) || (state.text === text)) ? state : { ...state, text };
  }
  if ( field === "from" ) return setFrom(state, value);
  const zones = setZone(state.zones, field, value);
  if ( zones ) return (zones === state.zones) ? state : { ...state, zones };
  const spot = setSpot(state.spot, field, value);
  if ( spot ) return (spot === state.spot) ? state : { ...state, spot };
  if ( state.sheet ) return state;   // its blow is its sheet's
  const values = setSimpleValue(state.values, field, value);
  return (values === state.values) ? state : { ...state, values };
}

/**
 * What is missing or wrong on a screen: `{ field, why }`, the first one in the order of its fields, or null.
 * @param {string} step
 * @param {object} state
 * @param {{ abilities: string[], types: string[], conditions: string[] }} ids  dnd5e's ids
 */
export function stepProblem(step, state, ids) {
  if ( step === "start" ) return ((state.from === "copy") && !state.source) ? { field: "source", why: "source" } : null;
  if ( step === "look" ) return state.name.trim() ? null : { field: "name", why: "name" };
  if ( step === "spot" ) {
    const [field] = spotProblems(state.spot);
    return field ? { field, why: field } : null;
  }
  if ( (step !== "strike") || state.sheet ) return null;
  const problems = simpleProblems(state.values, ids);
  const field = ["bonus", "ability", "dc", "formula", "type", "condition"].find(f => problems[f]);
  return field ? { field, why: problems[field] } : null;
}

/** The first screen with something missing, or null: nothing is made while there is one. */
export const firstProblem = (state, ids) => stepsOf(state).find(step => stepProblem(step, state, ids)) ?? null;

/**
 * The list on the left: a screen already passed and right is done; one never seen, or behind a screen with something missing, is closed.
 * @param {object} state
 * @param {{ at: string, seen: number, ids: object }} now  `seen`: the index of the furthest screen shown
 * @returns {{ id: string, number: number, current: boolean, done: boolean, open: boolean }[]}
 */
export function creatorSteps(state, { at, seen, ids }) {
  let wall = false;
  return stepsOf(state).map((id, k) => {
    const open = !wall && (k <= seen);
    const wrong = !!stepProblem(id, state, ids);
    wall ||= wrong;
    return { id, number: k + 1, current: id === at, done: open && (k < seen) && !wrong && (id !== at), open };
  });
}

/** The screen before or after, or null at either end. */
export const stepFrom = (at, by, state) => stepsOf(state)[stepsOf(state).indexOf(at) + by] ?? null;

/** Was this screen reached? */
export const reachedStep = (state, seen, step) => seen >= stepsOf(state).indexOf(step);

/** How the blow is told: with what it gives (damage, a condition, both), for its kind. */
function strikeWords({ kind, bonus, ability, dc, half, formula, type, condition }) {
  const gives = (formula && condition) ? "both" : formula ? "damage" : "condition";
  const halved = (kind === "save") && half && !!formula;
  return { key: halved ? "Say.saveHalf" : `Say.${kind}`, data: { bonus: (Number(bonus) < 0) ? String(Number(bonus)) : `+${Number(bonus)}`, ability, dc: Number(dc) },
    gives: { key: `Gives.${gives}`, data: { formula, type, condition } } };
}

/** Where one must step, and who is hit, for the shapes chosen. */
const zoneWords = ({ trigger, hits, kept }) => [{ single: "Say.trigger", tile: "Say.triggerTile", kept: "Say.triggerKept" }[trigger.id] ?? "Say.triggerZone",
  { opener: "Say.opener", single: "Say.hitsCells", kept: (kept?.hits === "attack") ? "Say.hitsAttack" : "Say.hitsKept" }[hits.id] ?? "Say.hitsZone"];

/**
 * The trap read aloud, in parts: `{ key, data, gives?, sure }`. `sure` is false while its screen was not reached: the window greys it.
 * An ability, a damage type, a condition and a skill are dnd5e's ids: the window names them.
 * @param {object} state
 * @param {{ seen: number, ids: object }} now
 */
export function sayTrap(state, { seen, ids }) {
  const reached = step => reachedStep(state, seen, step);
  const [where, whom] = zoneWords(state.zones);
  return [
    { key: where, data: {}, sure: reached("trigger") },
    { key: whom, data: {}, sure: reached("hits") },
    state.sheet ? { key: state.sheet.length ? "Say.sheet" : "Say.sheetEmpty", data: { what: state.sheet[0], more: state.sheet.length - 1 }, sure: reached("strike") } :
    stepProblem("strike", state, ids) ? { key: "Say.missing", data: {}, sure: false } : { ...strikeWords(state.values), sure: reached("strike") },
    ...saySpot(state.spot, reached("spot"))
  ];
}
