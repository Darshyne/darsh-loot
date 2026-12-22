/**
 * TRP-117, TRP-118: the « simple trap » form of the « Which trap? » block, for a new trap or for the simple one the trap already uses.
 * What was typed is kept on the window, beside the draft: `app.simple = { uuid, edits, checked }`, `uuid` null for a new trap. The rest
 * is read each time from the actor, so a change made in its dnd5e sheet shows. Nothing is written before « Save »
 * (runtime/trap-simple.mjs). Its actions are called with the window as `this`.
 */
import { loc } from "../shared.mjs";
import { SIMPLE_BOUNDS, SIMPLE_KINDS, emptySimple, setSimpleValue, simpleFields, simpleProblems } from "../core/simple-trap.mjs";
import { byLevels, simpleIds, simpleLists } from "../adapter/simple-trap.mjs";
import { otherTrapsOf, simpleTrapOf } from "../adapter/simple-trap-edit.mjs";

const KIND = { attack: "SimpleTrap.Kind.attack", save: "SimpleTrap.Kind.save", damage: "SimpleTrap.Kind.damage" };
/** When the condition is applied, for each kind. */
const CONDITION_HINT = { attack: "SimpleTrap.ConditionHint.attack", save: "SimpleTrap.ConditionHint.save", damage: "SimpleTrap.ConditionHint.damage" };
const PROBLEM = { bonus: "SimpleTrap.Problem.bonus", ability: "SimpleTrap.Problem.ability", dc: "SimpleTrap.Problem.dc",
  formula: "SimpleTrap.Problem.formula", type: "SimpleTrap.Problem.type", condition: "SimpleTrap.Problem.condition",
  noDamage: "SimpleTrap.Problem.noDamage", nothing: "SimpleTrap.Problem.nothing" };

/**
 * The form as it stands, or null when there is none: a new trap being made (no actor chosen yet), or the simple trap chosen.
 * @returns {{ actor: Actor|null, base: object, values: object, edits: object, checked: boolean }|null}
 */
function formOf(app) {
  if ( app.carrier.actor ) return null;
  const { simple } = app, uuid = app.draft.actor || null;
  if ( !uuid && (!simple || simple.uuid || (app.which !== "own")) ) return null;
  const actor = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  const base = uuid ? simpleTrapOf(actor)?.values : emptySimple();
  if ( !base ) return null;
  const { edits, checked } = (simple?.uuid === uuid) ? simple : { edits: {}, checked: false };
  return { actor, base, values: { ...base, ...edits }, edits, checked };
}

const changed = form => JSON.stringify(form.values) !== JSON.stringify(form.base);
const keep = (app, form, now) => { app.simple = { uuid: app.draft.actor || null, edits: form.edits, checked: form.checked, ...now }; };

/** Is this window making a new simple trap? Not while a DMG trap is being chosen, nor once an actor is. */
export const makingSimple = app => { const form = formOf(app); return !!form && !form.actor; };

/** Has the form been typed in, and not saved? */
export const simpleUnsaved = app => { const form = formOf(app); return !!form && changed(form); };

const problemsOf = values => simpleProblems(values, simpleIds(simpleLists()));

const sharedText = n => !n ? "" : (n === 1) ? loc("SimpleTrap.SharedOne") : loc("SimpleTrap.SharedMany", { n });

/**
 * The form's context, or null when it is not shown.
 * @param {import("./trap-editor.mjs").TrapEditor} app
 * @param {string} trapName   the trap's name, taken when the form's is left empty
 */
export function simpleContext(app, trapName) {
  const form = formOf(app);
  if ( !form ) return null;
  const { values, actor } = form;
  const problems = form.checked ? problemsOf(values) : {};
  return { creating: !actor, values, trapName, lists: simpleLists(), has: simpleFields(values.kind),
    kinds: Object.fromEntries(SIMPLE_KINDS.map(k => [k, loc(KIND[k])])),
    conditionHint: loc(CONDITION_HINT[values.kind]),
    levelHint: byLevels(values.condition) ? loc("SimpleTrap.LevelHint") : "",
    shared: actor ? sharedText(otherTrapsOf(actor, app.carrier.doc.uuid)) : "",
    problems: Object.fromEntries(Object.entries(problems).map(([field, why]) => [field, loc(PROBLEM[why], SIMPLE_BOUNDS[why])])) };
}

/** A field of the form changed: drawn again when the fields shown depend on it, or when messages are shown. */
export function onSimpleChange(app, el) {
  const form = formOf(app);
  if ( !form ) return;
  const field = el.dataset.simple;
  const next = setSimpleValue(form.values, field, (el.type === "checkbox") ? el.checked : el.value);
  keep(app, form, { edits: { ...form.edits, [field]: next[field] } });
  if ( ["kind", "condition"].includes(field) || form.checked ) app.render({ parts: ["simple"] });
}

/**
 * Before « Save »: null when there is no form to save, false when a field is wrong (each one says why), else what
 * runtime/trap-simple.mjs saves.
 */
export function checkSimple(app, trapName) {
  const form = formOf(app);
  if ( !form || (form.actor && !changed(form)) ) return null;
  const { values, actor } = form;
  if ( Object.keys(problemsOf(values)).length ) {
    keep(app, form, { checked: true });
    app.which = "own";
    ui.notifications.warn(loc("SimpleTrap.Fix"));
    app.changeTab("simple", "view");
    app.render({ parts: ["simple"] });
    return false;
  }
  // Told once saved: a « Save » that then fails to put the trap in play keeps the window open, and must not make a second actor.
  const made = uuid => { if ( !actor ) app.draft = { ...app.draft, actor: uuid, activity: "" }; app.simple = null; };
  return { actor, values, name: values.name || trapName || loc("TrapEditor.TitleBare"), made };
}

function onNewSimple() {
  this.which = "own";   // a hazard's window shows « my own » whatever this says
  this.simple = { uuid: null, edits: {}, checked: false };
  this.render();
}

function onDropSimple() {
  this.simple = null;
  this.render();
}

/** The actions of this part, merged into the window's `DEFAULT_OPTIONS.actions`. */
export const SIMPLE_ACTIONS = { newSimple: onNewSimple, dropSimple: onDropSimple };
