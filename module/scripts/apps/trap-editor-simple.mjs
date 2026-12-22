/**
 * TRP-117: the « simple trap » form of the « Which trap? » block. What it holds is kept on the window (`app.simple`), beside the draft:
 * its actor does not exist before « Save » (runtime/trap-simple.mjs). Its actions are called with the window as `this`.
 */
import { loc } from "../shared.mjs";
import { SIMPLE_BOUNDS, SIMPLE_KINDS, emptySimple, setSimpleValue, simpleFields, simpleProblems } from "../core/simple-trap.mjs";
import { simpleIds, simpleLists } from "../adapter/simple-trap.mjs";

const KIND = { attack: "SimpleTrap.Kind.attack", save: "SimpleTrap.Kind.save", damage: "SimpleTrap.Kind.damage" };
/** When the condition is applied, for each kind. */
const CONDITION_HINT = { attack: "SimpleTrap.ConditionHint.attack", save: "SimpleTrap.ConditionHint.save", damage: "SimpleTrap.ConditionHint.damage" };
const PROBLEM = { bonus: "SimpleTrap.Problem.bonus", ability: "SimpleTrap.Problem.ability", dc: "SimpleTrap.Problem.dc",
  formula: "SimpleTrap.Problem.formula", type: "SimpleTrap.Problem.type", condition: "SimpleTrap.Problem.condition",
  noDamage: "SimpleTrap.Problem.noDamage", nothing: "SimpleTrap.Problem.nothing" };

/** Is this window making a simple trap? Not while a DMG trap is being chosen, nor once an actor is. */
export const makingSimple = app => !!app.simple && !app.carrier.actor && !app.draft.actor && (app.which === "own");

/** Has the form been typed in, and not saved? */
export const simpleUnsaved = app => makingSimple(app) && (JSON.stringify(app.simple.values) !== JSON.stringify(emptySimple()));

const problemsOf = values => simpleProblems(values, simpleIds(simpleLists()));

/**
 * The form's context, or null when it is not shown.
 * @param {import("./trap-editor.mjs").TrapEditor} app
 * @param {string} trapName   the trap's name, taken when the form's is left empty
 */
export function simpleContext(app, trapName) {
  if ( !makingSimple(app) ) return null;
  const { values, checked } = app.simple;
  const problems = checked ? problemsOf(values) : {};
  return { values, trapName, lists: simpleLists(), has: simpleFields(values.kind),
    kinds: Object.fromEntries(SIMPLE_KINDS.map(k => [k, loc(KIND[k])])),
    conditionHint: loc(CONDITION_HINT[values.kind]),
    problems: Object.fromEntries(Object.entries(problems).map(([field, why]) => [field, loc(PROBLEM[why], SIMPLE_BOUNDS[why])])) };
}

/** A field of the form changed: drawn again when the fields shown depend on it, or when messages are shown. */
export function onSimpleChange(app, el) {
  if ( !app.simple ) return;
  const field = el.dataset.simple;
  app.simple.values = setSimpleValue(app.simple.values, field, (el.type === "checkbox") ? el.checked : el.value);
  if ( (field === "kind") || app.simple.checked ) app.render({ parts: ["simple"] });
}

/**
 * Before « Save »: null when there is no form to save, false when a field is wrong (each one says why), else what
 * runtime/trap-simple.mjs saves.
 */
export function checkSimple(app, trapName) {
  if ( !makingSimple(app) ) return null;
  const { values } = app.simple;
  if ( Object.keys(problemsOf(values)).length ) {
    app.simple.checked = true;
    ui.notifications.warn(loc("SimpleTrap.Fix"));
    app.changeTab("simple", "view");
    app.render({ parts: ["simple"] });
    return false;
  }
  // Told once saved: a « Save » that then fails to put the trap in play keeps the window open, and must not make a second actor.
  const made = uuid => { app.draft = { ...app.draft, actor: uuid, activity: "" }; app.simple = null; };
  return { values, name: values.name || trapName || loc("TrapEditor.TitleBare"), made };
}

function onNewSimple() {
  this.simple = { values: emptySimple(), checked: false };
  this.render();
}

function onDropSimple() {
  this.simple = null;
  this.render();
}

/** The actions of this part, merged into the window's `DEFAULT_OPTIONS.actions`. */
export const SIMPLE_ACTIONS = { newSimple: onNewSimple, dropSimple: onDropSimple };
