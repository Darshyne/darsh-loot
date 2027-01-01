/**
 * TRP-207, TRP-208: what the step-by-step « Create a trap » window knows — its screens in order, what is missing on each, which ones can be
 * reached, and the sentence that reads the trap aloud. Pure: plain data in and out, no text (keys of the lang files under
 * `TrapCreator.`) and no Foundry global.
 *
 * The window works on one plain state: `{ name, img, folder, values, zones, spot }` — `values` the simple trap's form
 * (core/simple-trap.mjs), `zones` the shapes chosen (core/trap-creator-zones.mjs), `spot` its discovery, its disarming and its rearming
 * (core/trap-creator-spot.mjs). It starts as a complete trap (the ready-made « Simple trap »), so that every screen after the name can be
 * passed.
 */
import { setSimpleValue, simpleProblems } from "./simple-trap.mjs";
import { setZone, startZones, trapWithZones } from "./trap-creator-zones.mjs";
import { saySpot, setSpot, spotProblems, startSpot, trapWithSpot } from "./trap-creator-spot.mjs";
import { MODEL_VALUES, modelTrap } from "./simple-trap-model.mjs";

/** The screens, in order. « start » (a copy) joins the list with the code that fills them. */
export const CREATOR_STEPS = Object.freeze(["look", "strike", "trigger", "hits", "spot", "check"]);

/** A new trap. */
export const startCreator = ({ name="", img="", folder=null }={}) => ({ name: String(name ?? "").trim(), img, folder, values: { ...MODEL_VALUES },
  zones: startZones(), spot: startSpot(modelTrap()) });

/** What the tokens of the trap chosen are born with (`prototypeToken.flags.darsh-loot.trap`). */
export const chosenTrap = ({ zones, spot }) => trapWithSpot(trapWithZones(modelTrap(), zones), spot);

/** One field typed or chosen: the trap's own (`name`, `img`), a shape's, its discovery's, else the simple form's. An unknown field or kind changes nothing. */
export function setCreatorValue(state, field, value) {
  if ( (field === "name") || (field === "img") ) return { ...state, [field]: String(value ?? "") };
  const zones = setZone(state.zones, field, value);
  if ( zones ) return (zones === state.zones) ? state : { ...state, zones };
  const spot = setSpot(state.spot, field, value);
  if ( spot ) return (spot === state.spot) ? state : { ...state, spot };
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
  if ( step === "look" ) return state.name.trim() ? null : { field: "name", why: "name" };
  if ( step === "spot" ) {
    const [field] = spotProblems(state.spot);
    return field ? { field, why: field } : null;
  }
  if ( step !== "strike" ) return null;
  const problems = simpleProblems(state.values, ids);
  const field = ["bonus", "ability", "dc", "formula", "type", "condition"].find(f => problems[f]);
  return field ? { field, why: problems[field] } : null;
}

/** The first screen with something missing, or null: nothing is made while there is one. */
export const firstProblem = (state, ids) => CREATOR_STEPS.find(step => stepProblem(step, state, ids)) ?? null;

/**
 * The list on the left: a screen already passed and right is done; one never seen, or behind a screen with something missing, is closed.
 * @param {object} state
 * @param {{ at: string, seen: number, ids: object }} now  `seen`: the index of the furthest screen shown
 * @returns {{ id: string, number: number, current: boolean, done: boolean, open: boolean }[]}
 */
export function creatorSteps(state, { at, seen, ids }) {
  let wall = false;
  return CREATOR_STEPS.map((id, k) => {
    const open = !wall && (k <= seen);
    const wrong = !!stepProblem(id, state, ids);
    wall ||= wrong;
    return { id, number: k + 1, current: id === at, done: open && (k < seen) && !wrong && (id !== at), open };
  });
}

/** The screen before or after, or null at either end. */
export const stepFrom = (at, by) => CREATOR_STEPS[CREATOR_STEPS.indexOf(at) + by] ?? null;

/** How the blow is told: with what it gives (damage, a condition, both), for its kind. */
function strikeWords({ kind, bonus, ability, dc, half, formula, type, condition }) {
  const gives = (formula && condition) ? "both" : formula ? "damage" : "condition";
  const halved = (kind === "save") && half && !!formula;
  return { key: halved ? "Say.saveHalf" : `Say.${kind}`, data: { bonus: (Number(bonus) < 0) ? String(Number(bonus)) : `+${Number(bonus)}`, ability, dc: Number(dc) },
    gives: { key: `Gives.${gives}`, data: { formula, type, condition } } };
}

/** Where one must step, and who is hit, for the shapes chosen. */
const zoneWords = ({ trigger, hits }) => [{ single: "Say.trigger", tile: "Say.triggerTile" }[trigger.id] ?? "Say.triggerZone",
  { opener: "Say.opener", single: "Say.hitsCells" }[hits.id] ?? "Say.hitsZone"];

/**
 * The trap read aloud, in parts: `{ key, data, gives?, sure }`. `sure` is false while its screen was not reached: the window greys it.
 * An ability, a damage type, a condition and a skill are dnd5e's ids: the window names them.
 * @param {object} state
 * @param {{ seen: number, ids: object }} now
 */
export function sayTrap(state, { seen, ids }) {
  const reached = step => seen >= CREATOR_STEPS.indexOf(step);
  const [where, whom] = zoneWords(state.zones);
  return [
    { key: where, data: {}, sure: reached("trigger") },
    { key: whom, data: {}, sure: reached("hits") },
    stepProblem("strike", state, ids) ? { key: "Say.missing", data: {}, sure: false } : { ...strikeWords(state.values), sure: reached("strike") },
    ...saySpot(state.spot, reached("spot"))
  ];
}
