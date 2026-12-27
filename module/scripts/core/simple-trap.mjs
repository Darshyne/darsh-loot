/**
 * TRP-117: a simple trap made by the GM from the trap window — one of three kinds (an attack, a saving throw, damage only),
 * a damage formula and its type, one optional condition. Pure: the form's values, what is wrong with them, the dnd5e item they make
 * (one activity), and the way back from that item to the values. No Foundry global: the lists of dnd5e are given.
 * TRP-153: the form also holds the trap's body (core/trap-body.mjs), shown on a trap token only.
 */
import { BODY_FIELDS, BODY_LISTS, BODY_START, bodyProblems, readBody } from "./trap-body.mjs";

export const SIMPLE_KINDS = Object.freeze(["attack", "save", "damage"]);

/**
 * The item's own identifier: without it dnd5e derives one from the name, and the engine would give a trap named like a spell that
 * spell's rules.
 */
export const SIMPLE_IDENTIFIER = "das-simple-trap";

/** The bounds of the two numbers. */
export const SIMPLE_BOUNDS = Object.freeze({ bonus: Object.freeze({ min: -10, max: 30 }), dc: Object.freeze({ min: 1, max: 40 }) });

/** An empty form: nothing is suggested. */
export const emptySimple = () => ({ name: "", kind: "attack", bonus: "", ability: "", dc: "", half: false, formula: "", type: "", condition: "",
  ...structuredClone(BODY_START) });

/** One field set from the form; an unknown field or kind changes nothing. */
export function setSimpleValue(values, field, value) {
  if ( !(field in emptySimple()) || ((field === "kind") && !SIMPLE_KINDS.includes(value)) ) return values;
  if ( BODY_LISTS.includes(field) ) return { ...values, [field]: [...(value ?? [])].map(String).sort() };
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
  const out = bodyProblems(values);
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

/* -------------------------------------------- */
/*  Edited again (TRP-118)                      */
/* -------------------------------------------- */

const changesOf = effect => effect.system?.changes ?? effect.changes ?? [];
/** dnd5e's filters are kept as JSON text (`"{}"`: none). */
const filtered = text => { try { return Object.keys(JSON.parse(text || "{}") ?? {}).length > 0; } catch { return false; } };
/**
 * Only « this condition, until the GM removes it »: anything more would be hidden by the form, and lost with another condition. A duration
 * is `value` + `units` since V14; the old `seconds`, `rounds` and `turns` are turned into them by Foundry when the effect is loaded.
 */
const plainEffect = e => (e.statuses?.length === 1) && !changesOf(e).length && !e.disabled && !e.transfer
  && !e.system?.rider?.statuses?.length && !e.system?.magical && !filtered(e.system?.conditions)
  && [e.duration?.value, e.duration?.expiry].every(d => (d ?? null) === null);

/** A damage part as the form writes it: `{ formula, type }`, or null when it says more. */
function readPart(part) {
  const formula = part.custom?.enabled ? part.custom.formula
    : (part.number && part.denomination) ? `${part.number}d${part.denomination}${part.bonus ? `+${part.bonus}` : ""}`.replace(/\+([+-])/, "$1") : part.bonus;
  const plain = plainFormula(formula);
  return (plain && (part.types?.length === 1) && !part.modifiers?.length && !part.scaling?.mode) ? { formula: plain, type: part.types[0] } : null;
}

/** What the GM may have added to the activity in its sheet and another kind, or another condition, would drop without a word. */
const enriched = a => !!(a.attack?.critical?.threshold || a.damage?.critical?.bonus || a.damage?.critical?.allow || a.save?.bonus
  || (a.save?.visible === false) || a.effects?.some(e => e.onSave || e.level?.min || e.level?.max));

/** What only one kind has, or null when it is not as the form makes it. */
const READ_KIND = {
  attack: a => (a.attack?.flat && (a.attack.ability === "none")) ? { bonus: String(a.attack.bonus ?? "") } : null,
  save: a => {
    const { ability=[], dc={} } = a.save ?? {};
    if ( (ability.length !== 1) || dc.calculation || !["half", "none"].includes(a.damage?.onSave) ) return null;
    return { ability: ability[0], dc: String(dc.formula ?? ""), half: a.damage.onSave === "half" };
  },
  damage: () => ({})
};

/**
 * The form's values read back from a trap actor's items: exactly one feature with one activity, holding nothing the form would not show.
 * @param {string} name       the actor's name
 * @param {object[]} items    its items, as stored
 * @param {object} [system]   its prepared data, for its body
 * @returns {{ values: object, ids: { item: string, activity: string, effect: string|null } }|null}  null: not a simple trap (any more)
 */
export function readSimple(name, items, system) {
  const [item] = items;
  const activities = Object.entries(item?.system?.activities ?? {});
  if ( (items.length !== 1) || (item.type !== "feat") || (activities.length !== 1) ) return null;
  const [id, activity] = activities[0];
  if ( !SIMPLE_KINDS.includes(activity.type) || enriched(activity) ) return null;
  const own = READ_KIND[activity.type](activity);
  const parts = activity.damage?.parts ?? [], effects = item.effects ?? [], applied = activity.effects ?? [];
  if ( !own || (parts.length > 1) || (effects.length > 1) || (applied.length !== effects.length) ) return null;
  const damage = parts.length ? readPart(parts[0]) : { formula: "", type: "" };
  if ( !damage ) return null;
  const [effect] = effects;
  if ( effect && (!plainEffect(effect) || (applied[0]._id !== effect._id)) ) return null;
  return { values: { ...emptySimple(), name, kind: activity.type, ...own, ...damage, condition: effect?.statuses[0] ?? "", ...readBody(system) },
    ids: { item: item._id, activity: id, effect: effect?._id ?? null } };
}

/**
 * TRP-174: the changes made on one trap's form, carried to another trap of the same kind — it keeps what the GM did not touch, and its own
 * kind of effect when that is not what changed. Never a trap left with nothing to do.
 * @param {object} target   the other trap's values
 * @param {object} was      the form as it opened
 * @param {object} now      the form saved
 */
export function mergeSimple(target, was, now) {
  const body = {};
  for ( const field of BODY_FIELDS ) body[field] = (JSON.stringify(was[field]) === JSON.stringify(now[field])) ? target[field] : now[field];
  if ( was.kind !== now.kind ) return { ...now, name: target.name, ...body };
  const out = { ...target, ...body };
  for ( const field of ["bonus", "ability", "dc", "half", "condition"] ) if ( was[field] !== now[field] ) out[field] = now[field];
  if ( (was.formula !== now.formula) || (was.type !== now.type) ) Object.assign(out, { formula: now.formula, type: now.type });
  if ( !out.formula && ((out.kind !== "save") || !out.condition) ) Object.assign(out, { formula: target.formula, type: target.type });
  if ( !out.formula && !out.condition ) out.condition = target.condition;
  return out;
}

/**
 * What a saved form writes on the item it was read from: only the fields that changed; another kind replaces the activity, which keeps
 * its id (the trap may name it) and what the form does not hold (its name, its range…).
 * @param {{ values: object, ids: object }} read   `readSimple`
 * @param {object} values     the form's
 * @param {object} activity   the activity as stored
 * @param {string} effect     an id for a new effect
 * @returns {{ fields: object, replace: object|null, effect: "keep"|"new"|"drop" }}  `fields`: activity paths
 */
export function simpleChanges(read, values, activity, effect) {
  // Another condition is another effect: under the same id, dnd5e would take it for the one a creature already has.
  const change = (values.condition === read.values.condition) ? "keep" : values.condition ? "new" : "drop";
  const id = (change === "keep") ? read.ids.effect : (change === "new") ? effect : null;
  if ( values.kind !== read.values.kind ) {
    const { attack, save, damage, effects, ...rest } = activity;
    return { fields: {}, replace: { ...rest, ...simpleActivity(values, { activity: read.ids.activity, effect: id }) }, effect: change };
  }
  const was = activityFields(read.values, read.ids.effect);
  const fields = Object.fromEntries(Object.entries(activityFields(values, id)).filter(([path, v]) => JSON.stringify(v) !== JSON.stringify(was[path])));
  return { fields, replace: null, effect: change };
}
