/**
 * TRP-207, TRP-208: a trap that exists, in the « Create a trap » window — copied, or changed. Pure: what its actor says becomes the answers
 * of each screen; what the window cannot show (a zone drawn by hand, its attack's own area, a sheet richer than the form) is named and kept;
 * only what the GM changed is written back.
 */
import { carriedZones, partsOf, storedZones } from "./trap-definition.mjs";
import { ZONE_PARTS, shapesFor } from "./trap-creator-zones.mjs";
import { SPOT_SKILLS, trapWithSpot } from "./trap-creator-spot.mjs";
import { nextName } from "./simple-trap-model.mjs";
import { disarmCheckOf, hasDisarmDc } from "./trap-disarm.mjs";
import { normalizeHidden } from "./hidden.mjs";
import { normalizeTrap } from "./traps.mjs";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = id => ({ id, rotation: 0, length: null });

/** The shapes of a trap. `kept`, for each part: what it has that no card shows — "drawn" by hand, its "attack"'s own area — or null. */
export function readZones(trap, hasArea) {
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
 * @param {{ uuid: string, name: string, img: string, values: object|null, sheet: string[], trap: object, hasArea: boolean }} source
 *   adapter/trap-source.mjs `readTrap`; `values` null: its sheet is not one the form holds, `sheet` says what it launches
 * @param {{ state: object, names?: string[], edit?: boolean }} into   `names`: those already borne by an actor
 */
export function fromTrap(source, { state, names=[], edit=false }) {
  const typed = state.name.trim() && (state.name !== state.proposed), proposed = edit ? source.name : nextName(source.name, names);
  const answers = { name: typed ? state.name : proposed, img: source.img, values: source.values ?? state.values, zones: readZones(source.trap, source.hasArea), spot: readSpot(source.trap) };
  return { ...state, ...answers, proposed, edit, from: "copy", source: source.uuid, sheet: source.values ? null : source.sheet, trap: source.trap, was: { ...answers, name: source.name } };
}

/** What the GM changed of the trap it comes from: `{ name, img, values, zones, spot }`, each true or false. */
export const changesOf = state => Object.fromEntries(Object.keys(state.was).map(key => [key, !same(state.was[key], state[key])]));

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
  const trap = changed.zones ? withZones(state.trap, state) : state.trap;
  return { ...trapWithSpot(trap, state.spot), enabled: true };
}

/** What a trap changed writes on its settings: the parts the GM touched, nothing else. */
export function editedSettings(state) {
  const changed = changesOf(state), all = copiedSettings(state);
  const keys = [...(changed.zones ? ["zones", "effectOn"] : []), ...(changed.spot ? ["disarmDc", "hidden", "rearm", "delay", "failure"] : [])];
  return Object.fromEntries(keys.filter(key => all[key] !== undefined).map(key => [key, all[key]]));
}
