/**
 * TRP-207, TRP-208: a trap that exists, in the « Create a trap » window — copied, or changed. Pure: what its actor says becomes the answers
 * of each screen; what the window cannot show (a zone drawn by hand, its attack's own area, a sheet richer than the form) is named and kept;
 * only what the GM changed is written back.
 */
import { carriedZones, partsOf, storedZones, zonesUnread } from "./trap-definition.mjs";
import { ZONE_PARTS, shapesFor } from "./trap-creator-zones.mjs";
import { SPOT_SKILLS, trapWithSpot } from "./trap-creator-spot.mjs";
import { readEffects, rebasedEffects, sameEffects, trapWithEffects } from "./trap-creator-effects.mjs";
import { nextName } from "./simple-trap-model.mjs";
import { mergeSimple } from "./simple-trap.mjs";
import { disarmCheckOf, hasDisarmDc } from "./trap-disarm.mjs";
import { normalizeHidden } from "./hidden.mjs";
import { normalizeImages } from "./trap-images.mjs";
import { normalizeTrap } from "./traps.mjs";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = id => ({ id, rotation: 0, length: null });

/**
 * The shapes of a trap. `kept`, for each part: what it has that no card shows — "drawn" by hand, its "attack"'s own area, zones of a
 * "later" version, which are never written over — or null.
 */
export function readZones(trap, hasArea) {
  if ( zonesUnread(trap) ) return { trigger: plain("kept"), hits: plain("kept"), kept: { trigger: "later", hits: "later" } };
  const { pieces } = carriedZones(trap), kept = { trigger: null, hits: null }, out = {};
  for ( const [part, role] of Object.entries(ZONE_PARTS) ) {
    const piece = pieces.find(p => partsOf(p).includes(role)), rest = (part === "trigger") ? "single" : restOf(trap, hasArea);
    if ( piece ? !shapesFor(part).some(l => l.id === piece.layout?.id) : (rest === "attack") ) kept[part] = piece ? "drawn" : "attack";
    out[part] = kept[part] ? plain("kept") : piece ? { ...piece.layout } : plain(rest);
  }
  return { ...out, kept };
}

/** Whom it hits without a zone: as its drop will have it (core/trap-attack-area.mjs `effectAtDrop`). */
const restOf = ({ effectOn }, hasArea) => (effectOn === "cells") ? "single" : ((effectOn === "attack") || (!effectOn && hasArea)) ? "attack" : "opener";

/** Its discovery, its disarming and its rearming. A magical trap keeps its Arcana, which this window does not offer to others. */
export function readSpot(trap) {
  const hidden = normalizeHidden({ enabled: true, ...trap.hidden }), t = normalizeTrap(trap);
  return { hidden: hidden.enabled, skill: hidden.skill, spotDc: String(hidden.dc), disarmDc: hasDisarmDc(t) ? String(t.disarmDc) : "", rearm: t.rearm, delay: String(t.delay),
    skills: (hidden.skill === "arc") ? [...SPOT_SKILLS, "arc"] : SPOT_SKILLS, tools: disarmCheckOf(trap) };
}

/**
 * The window's state from a trap.
 * @param {{ uuid: string, name: string, img: string, values: object|null, sheet: string[], trap: object, hasArea: boolean, text: string|null }} source
 *   adapter/trap-source.mjs `readTrap`; `values` null: its sheet is not one the form holds, `sheet` says what it launches
 * @param {{ state: object, names?: string[], edit?: boolean }} into   `names`: those already borne by an actor
 */
export function fromTrap(source, { state, names=[], edit=false }) {
  const typed = state.name.trim() && (state.name !== state.proposed), proposed = (edit || !names.includes(source.name)) ? source.name : nextName(source.name, names);
  const answers = { name: typed ? state.name : proposed, img: source.img, images: normalizeImages(source.trap.images), effects: readEffects(source.trap), values: source.values ?? state.values, zones: readZones(source.trap, source.hasArea), spot: readSpot(source.trap), text: source.text };
  return { ...state, ...answers, proposed, edit, from: "copy", source: source.uuid, sheet: source.values ? null : source.sheet, trap: source.trap, was: { ...answers, name: source.name } };
}

/** What the GM changed of the trap it comes from: `{ name, img, images, effects, values, zones, spot, text }`, each true or false. */
export const changesOf = state => Object.fromEntries(Object.keys(state.was).map(key => [key, !((key === "effects") ? sameEffects : same)(state.was[key], state[key])]));

const BLOW = ["kind", "bonus", "ability", "dc", "half", "formula", "type", "condition"];

/** The form's answers on the sheet as it is now. Another kind meanwhile, and the GM changed the blow: theirs, as they read it, whole. */
function blowNow(now, was, values) {
  const turned = (now.kind !== was.kind) && BLOW.some(field => was[field] !== values[field]);
  return mergeSimple(now, turned ? { ...was, kind: null } : was, values);
}

/**
 * The trap changed elsewhere (its sheet, a placed trap's window) while this window was open: what the GM touched here, on what it is now.
 * @param {object} state    `fromTrap`
 * @param {object} source   the trap read again
 * @returns {{ state: object, lost: boolean, notes: boolean }}  `lost`: its blow was changed here, and its sheet now does more than the form
 *   holds; `notes`: its notes were changed on both sides, and those typed here will replace the others
 */
export function rebase(state, source) {
  const changed = changesOf(state), now = fromTrap(source, { state: { ...state, name: "" }, edit: state.edit });
  const mine = (key, base=now[key]) => Object.fromEntries(Object.entries(base).map(([k, v]) => [k, same(state.was[key][k], state[key][k]) ? v : state[key][k]]));
  const { kept, ...parts } = now.zones, later = kept.trigger === "later";
  const notes = changed.text && !same(now.text, state.was.text) && !same(now.text, state.text);
  return { notes, lost: changed.values && !source.values, state: { ...now, name: changed.name ? state.name : now.name, proposed: state.edit ? now.proposed : state.proposed, img: changed.img ? state.img : now.img, images: mine("images"), effects: rebasedEffects(state.was.effects, state.effects, now.effects),
    values: (changed.values && source.values) ? blowNow(source.values, state.was.values, state.values) : now.values,
    zones: later ? now.zones : { ...mine("zones", parts), kept }, spot: { ...mine("spot"), skills: now.spot.skills, tools: now.spot.tools }, text: changed.text ? state.text : now.text } };
}

/** The zones chosen, in the trap's settings: a part left alone keeps its own. */
function withZones(trap, { zones, was }) {
  const pieces = carriedZones(trap).pieces, out = [];
  for ( const [part, role] of Object.entries(ZONE_PARTS) ) {
    const { id, rotation, length } = zones[part];
    const piece = !same(zones[part], was.zones[part]) ? (["single", "opener"].includes(id) ? null : { layout: { id, rotation, length } }) : pieces.find(p => partsOf(p).includes(role));
    if ( piece ) out.push({ ...piece, role });
  }
  return { ...trap, zones: storedZones(out), ...(same(zones.hits, was.zones.hits) ? {} : { effectOn: (zones.hits.id === "single") ? "cells" : "opener" }) };
}

/** What the tokens of a copy are born with. */
export function copiedSettings(state) {
  const changed = changesOf(state);
  const zoned = changed.zones ? withZones(state.trap, state) : state.trap, trap = changed.effects ? trapWithEffects(zoned, state.effects) : zoned;
  return { ...trapWithSpot(trap, state.spot), ...(changed.images ? { images: state.images } : {}), enabled: true };
}

/** What a trap changed writes on its settings: the parts the GM touched, nothing else. */
export function editedSettings(state) {
  const changed = changesOf(state), all = copiedSettings(state);
  const keys = [...(changed.zones ? ["zones", "effectOn"] : []), ...(changed.spot ? ["disarmDc", "hidden", "rearm", "delay", "failure"] : []), ...(changed.images ? ["images"] : []), ...(changed.effects ? ["animation", "sound", "onTrap"] : [])];
  return Object.fromEntries(keys.filter(key => all[key] !== undefined).map(key => [key, all[key]]));
}
