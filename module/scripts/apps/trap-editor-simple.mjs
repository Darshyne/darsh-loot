/**
 * TRP-117, TRP-118: the « simple trap » form of the « Which trap? » block, for a new trap or for the simple one the trap already uses.
 * What was typed is kept on the window, beside the draft: `app.simple = { uuid, edits, checked }`, `uuid` null for a new trap. The rest
 * is read each time from the actor, so a change made in its dnd5e sheet shows. Nothing is written before « Save »
 * (runtime/trap-simple.mjs). Its actions are called with the window as `this`.
 */
import { loc } from "../shared.mjs";
import { SIMPLE_BOUNDS, SIMPLE_KINDS, emptySimple, setSimpleValue, simpleFields, simpleProblems } from "../core/simple-trap.mjs";
import { BODY_BOUNDS, BODY_FIELDS } from "../core/trap-body.mjs";
import { byLevels, simpleIds, simpleLists } from "../adapter/simple-trap.mjs";
import { otherTrapsOf, simpleTrapOf } from "../adapter/simple-trap-edit.mjs";

export const KIND = { attack: "SimpleTrap.Kind.attack", save: "SimpleTrap.Kind.save", damage: "SimpleTrap.Kind.damage" };
/** When the condition is applied, for each kind. */
export const CONDITION_HINT = { attack: "SimpleTrap.ConditionHint.attack", save: "SimpleTrap.ConditionHint.save", damage: "SimpleTrap.ConditionHint.damage" };
const PROBLEM = { bonus: "SimpleTrap.Problem.bonus", ability: "SimpleTrap.Problem.ability", dc: "SimpleTrap.Problem.dc",
  formula: "SimpleTrap.Problem.formula", type: "SimpleTrap.Problem.type", condition: "SimpleTrap.Problem.condition",
  ac: "SimpleTrap.Problem.ac", hp: "SimpleTrap.Problem.hp", noDamage: "SimpleTrap.Problem.noDamage", nothing: "SimpleTrap.Problem.nothing" };

/** Why a field is wrong, with its bounds. */
export const simpleProblemText = why => loc(PROBLEM[why], SIMPLE_BOUNDS[why] ?? BODY_BOUNDS[why]);

/** A trap token's or a prototype's own actor (TRP-173), read again each time: Foundry may make a token's anew. */
const ownActor = app => (app.carrier.actor ? ((app.carrier.kind === "token") ? app.carrier.doc.actor : app.carrier.actor) : null);
const keyOf = app => ownActor(app)?.uuid ?? (app.draft.actor || null);

/**
 * The form as it stands, or null when there is none: a new trap being made (no actor chosen yet), or the simple trap chosen.
 * @returns {{ actor: Actor|null, base: object, values: object, edits: object, checked: boolean }|null}
 */
function formOf(app) {
  const { simple } = app, own = ownActor(app), uuid = keyOf(app);
  if ( !uuid && (!simple || simple.uuid || (app.which !== "own")) ) return null;
  const actor = own ?? (uuid ? fromUuidSync(uuid, { strict: false }) : null);
  let base = uuid ? simpleTrapOf(actor)?.values : emptySimple();
  if ( !base ) return null;
  if ( app.carrier.kind === "token" ) base = { ...base, name: app.carrier.doc.name };   // TRP-173: the name of the trap is its token's
  const { edits: typed, checked } = (simple?.uuid === uuid) ? simple : { edits: {}, checked: false };
  // TRP-153: with « Destructible » unticked its fields are not shown; what was typed in them is neither checked nor saved.
  const edits = app.draft.destructible ? typed : Object.fromEntries(Object.entries(typed).filter(([field]) => !BODY_FIELDS.includes(field)));
  return { actor, base, values: { ...base, ...edits }, edits, checked };
}

const changed = form => JSON.stringify(form.values) !== JSON.stringify(form.base);
const keep = (app, form, now) => { app.simple = { uuid: keyOf(app), edits: form.edits, checked: form.checked, ...now }; };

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
    // An unlinked token's actor is its own: « Save » asks about the others (TRP-174).
    shared: (actor && !actor.isToken) ? sharedText(otherTrapsOf(actor, app.carrier.doc.uuid)) : "",
    problems: Object.fromEntries(Object.entries(problems).map(([field, why]) => [field, simpleProblemText(why)])) };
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
 * runtime/trap-simple.mjs saves (`was`: the values read from the actor; `token`: the trap token named with it).
 */
export function checkSimple(app, trapName) {
  const form = formOf(app);
  if ( !form || (form.actor && !changed(form)) ) return null;
  const { values, base, actor } = form;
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
  const name = values.name || trapName || loc("TrapEditor.TitleBare");
  return { actor, values, was: base, name, renamed: name !== base.name, token: (app.carrier.kind === "token") ? app.carrier.doc : null, made };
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
