/**
 * TRP-117: a simple trap made by the GM from the trap window — one of three kinds (an attack, a saving throw, damage only),
 * a damage formula and its type, one optional condition. Pure: the form's values, what is wrong with them, the dnd5e item they make
 * (one activity), and the way back from that item to the values. No Foundry global: the lists of dnd5e are given.
 */

export const SIMPLE_KINDS = Object.freeze(["attack", "save", "damage"]);

/**
 * The item's own identifier: without it dnd5e derives one from the name, and the engine would give a trap named like a spell that
 * spell's rules.
 */
export const SIMPLE_IDENTIFIER = "das-simple-trap";

/** The bounds of the two numbers. */
export const SIMPLE_BOUNDS = Object.freeze({ bonus: Object.freeze({ min: -10, max: 30 }), dc: Object.freeze({ min: 1, max: 40 }) });

/** An empty form: nothing is suggested. */
export const emptySimple = () => ({ name: "", kind: "attack", bonus: "", ability: "", dc: "", half: false, formula: "", type: "", condition: "" });

/** One field set from the form; an unknown field or kind changes nothing. */
export function setSimpleValue(values, field, value) {
  if ( !(field in emptySimple()) || ((field === "kind") && !SIMPLE_KINDS.includes(value)) ) return values;
  return { ...values, [field]: (field === "half") ? (value === true) : String(value ?? "").trim() };
}

/** The fields each kind shows. */
export const simpleFields = kind => ({ bonus: kind === "attack", ability: kind === "save", dc: kind === "save", half: kind === "save" });

const TERM = /^(?:(\d{1,3})?d(\d{1,4})|\d{1,4})$/;

/**
 * A dice formula in its plain form (`2D10+3` → `2d10 + 3`), or null: dice and numbers, added or subtracted, nothing else (no `@`
 * value: a trap has no ability to read).
 */
export function plainFormula(text) {
  const compact = String(text ?? "").toLowerCase().replace(/\s+/g, "").replace(/[−–]/g, "-");
  const parts = compact.split(/([+-])/);
  if ( !parts[0] ) return null;
  let some = false;
  for ( let i = 0; i < parts.length; i += 2 ) {
    const m = TERM.exec(parts[i]);
    if ( !m ) return null;
    const dice = m[2] !== undefined;
    if ( dice && ((m[1] !== undefined && Number(m[1]) < 1) || (Number(m[2]) < 2)) ) return null;
    if ( (parts[i - 1] !== "-") && (dice || (Number(parts[i]) > 0)) ) some = true;
  }
  return some ? parts.map((p, i) => (i % 2) ? ` ${p} ` : p.replace(/^d/, "1d")).join("") : null;
}

const integerIn = (value, { min, max }) => /^[+-]?\d+$/.test(value) && (Number(value) >= min) && (Number(value) <= max);

/**
 * What is wrong with the values, by field: `{ field: reason }`, empty when they make a trap.
 * @param {object} values
 * @param {{ abilities: string[], types: string[], conditions: string[] }} lists  dnd5e's ids
 */
export function simpleProblems(values, { abilities, types, conditions }) {
  const out = {};
  if ( values.kind === "attack" && !integerIn(values.bonus, SIMPLE_BOUNDS.bonus) ) out.bonus = "bonus";
  if ( values.kind === "save" ) {
    if ( !abilities.includes(values.ability) ) out.ability = "ability";
    if ( !integerIn(values.dc, SIMPLE_BOUNDS.dc) ) out.dc = "dc";
  }
  if ( values.condition && !conditions.includes(values.condition) ) out.condition = "condition";
  if ( values.formula ) {
    if ( !plainFormula(values.formula) ) out.formula = "formula";
    if ( !types.includes(values.type) ) out.type = "type";
  }
  else if ( values.kind !== "save" ) out.formula = "noDamage";
  else if ( !values.condition ) out.formula = "nothing";   // a saving throw against nothing
  return out;
}

const damagePart = values => ({ custom: { enabled: true, formula: plainFormula(values.formula) ?? "" }, types: values.type ? [values.type] : [] });

/** The activity's fields the form holds, by path: what a saved form writes, and nothing else of the activity. */
function activityFields(values, effect) {
  const out = { "damage.parts": values.formula ? [damagePart(values)] : [], effects: (values.condition && effect) ? [{ _id: effect }] : [] };
  // `flat`: the bonus is the whole attack roll, no ability nor proficiency of the trap's sheet is added.
  if ( values.kind === "attack" ) out["attack.bonus"] = String(Number(values.bonus));
  if ( values.kind === "save" ) {
    out["save.ability"] = [values.ability];
    out["save.dc.formula"] = String(Number(values.dc));
    out["damage.onSave"] = values.half ? "half" : "none";
  }
  return out;
}

const nested = fields => {
  const out = {};
  for ( const [path, value] of Object.entries(fields) ) {
    const keys = path.split(".");
    const last = keys.pop();
    keys.reduce((o, k) => (o[k] ??= {}), out)[last] = value;
  }
  return out;
};

/** The whole activity of these values. */
export function simpleActivity(values, { activity, effect }) {
  const out = nested(activityFields(values, effect));
  Object.assign(out, { _id: activity, type: values.kind });
  // One creature or many: the trap's own area names its targets, dnd5e asks for no template.
  if ( values.kind === "attack" ) {
    Object.assign(out.attack, { flat: true, ability: "none", type: { value: "ranged", classification: "weapon" } });
    out.damage.includeBase = false;
  }
  if ( values.kind === "save" ) out.save.dc.calculation = "";   // the formula alone: a fixed DC
  return out;
}

/** The effect that carries the condition: no duration, it stays until the GM removes it. */
export const simpleEffect = (condition, { effect, label, img }) => ({ _id: effect, name: label, img, transfer: false, disabled: false,
  statuses: [condition] });

/**
 * The dnd5e item of these values: one feature, one activity.
 * @param {object} values
 * @param {{ name: string, img: string, activity: string, effect: string, condition: { label: string, img: string }|null }} given  ids of
 *   16 characters, and the condition as dnd5e names it
 */
export function simpleItem(values, { name, img, activity, effect, condition }) {
  return { name, img, type: "feat",
    system: { identifier: SIMPLE_IDENTIFIER, activities: { [activity]: simpleActivity(values, { activity, effect }) } },
    effects: values.condition ? [simpleEffect(values.condition, { effect, ...condition })] : [] };
}
