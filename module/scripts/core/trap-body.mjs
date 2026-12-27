/**
 * TRP-153: the body of a destructible trap — its Armor Class, its Hit Points, what does not hurt it, and when it can be attacked. Pure. The values
 * live on the trap's own dnd5e sheet: a simple trap's are fields of its form (core/simple-trap.mjs), any other trap keeps its sheet's.
 */

/** What a new simple trap is made with (owner, 2026-12-27). Numbers as text, like every field of the form. */
export const BODY_START = Object.freeze({ ac: "15", hp: "10", di: Object.freeze([]), dr: Object.freeze([]) });
export const BODY_FIELDS = Object.freeze(Object.keys(BODY_START));
export const BODY_LISTS = Object.freeze(["di", "dr"]);
export const BODY_BOUNDS = Object.freeze({ ac: Object.freeze({ min: 1, max: 99 }), hp: Object.freeze({ min: 1, max: 9999 }) });

const list = v => [...(v ?? [])].map(String).sort();

/**
 * The body as a sheet has it now; the start value for a number it does not give.
 * @param {{ attributes?: { ac?: { value?: number }, hp?: { max?: number } }, traits?: { di?: { value }, dr?: { value } } }} [system]  prepared data
 */
export function readBody({ attributes={}, traits={} }={}) {
  const number = (v, start) => ((Number.isFinite(v) && (v >= 1)) ? String(v) : start);
  return { ac: number(attributes.ac?.value, BODY_START.ac), hp: number(attributes.hp?.max, BODY_START.hp),
    di: list(traits.di?.value), dr: list(traits.dr?.value) };
}

/** What is wrong with the two numbers, by field. */
export function bodyProblems(values) {
  const out = {};
  for ( const [field, { min, max }] of Object.entries(BODY_BOUNDS) ) {
    const text = String(values[field] ?? "").trim();
    if ( !/^\d+$/.test(text) || (Number(text) < min) || (Number(text) > max) ) out[field] = field;
  }
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The `system` a new simple trap is made with, its creature type left to the caller. */
export function bodySystem(values) {
  const { ac, hp, di, dr } = { ...BODY_START, ...values };
  return { attributes: { ac: { override: Number(ac) }, hp: { max: Number(hp), value: Number(hp) } }, traits: { di: { value: list(di) }, dr: { value: list(dr) } } };
}

/**
 * What a saved form writes on the sheet: only the fields that changed. A trap never damaged stays whole with its new maximum; a damaged one keeps the HP
 * it has left, never more than the maximum.
 * @param {object} was        `readBody`
 * @param {object} now        the form's values
 * @param {number} hpValue    the HP left
 */
export function bodyWrites(was, now, hpValue) {
  const out = {};
  if ( was.ac !== now.ac ) out["system.attributes.ac.override"] = Number(now.ac);   // dnd5e 6.1: this number, whatever the sheet computes
  if ( was.hp !== now.hp ) {
    const max = Number(now.hp);
    out["system.attributes.hp.max"] = max;
    out["system.attributes.hp.value"] = (hpValue >= Number(was.hp)) ? max : Math.min(hpValue, max);
  }
  for ( const field of BODY_LISTS ) if ( !same(list(was[field]), list(now[field])) ) out[`system.traits.${field}.value`] = list(now[field]);
  return out;
}

/**
 * Can this trap be aimed at, attacked and hurt by an area now? Ticked, seen by the players with an image of its own, in play and still
 * working or gone off. Hidden, it never is: nothing may tell a player it is there.
 * @param {{ destructible?: boolean, noImage?: boolean }} trap
 * @param {string} state   core/trap-token-state.mjs `trapStateOf`
 */
export const attackableIn = (trap, state) => (trap?.destructible === true) && !trap.noImage && ["spotted", "sprung"].includes(state);

/**
 * TRP-181: the Hit Points a damaged trap has left; null for one that is whole, already destroyed, or that nothing can damage.
 * @param {{ destructible?: boolean, destroyed?: boolean }} trap
 * @param {{ value?: number, max?: number }} [hp]
 */
export const damageOf = (trap, hp) => ((trap?.destructible === true) && !trap.destroyed && Number.isFinite(hp?.value) && (hp.value < hp.max))
  ? { value: hp.value, max: hp.max } : null;

/** Has this trap just lost its last Hit Points, and must it be written destroyed? */
export const brokenBy = (trap, hp) => (trap?.destructible === true) && !trap.destroyed && Number.isFinite(hp) && (hp <= 0);
