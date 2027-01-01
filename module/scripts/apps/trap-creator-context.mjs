/**
 * TRP-208: what the screens of the « Create a trap » window show (core/trap-creator.mjs holds the rules): dnd5e's names for its ids, the
 * images offered, the recap and the sentence that reads the trap aloud.
 */
import { loc, sentence } from "../shared.mjs";
import { SIMPLE_KINDS, simpleFields } from "../core/simple-trap.mjs";
import { creatorSteps, sayTrap, stepFrom, stepProblem } from "../core/trap-creator.mjs";
import { TRAP_IMG, byLevels, simpleLists } from "../adapter/simple-trap.mjs";
import { gridContext, shapeName, shapesContext } from "./trap-creator-shapes.mjs";
import { CONDITION_HINT, KIND, simpleProblemText } from "./trap-editor-simple.mjs";

const ART = "icons/environment/traps/";
/** Foundry's own images, by name: nothing is copied. */
const IMAGES = { [TRAP_IMG]: "TrapCreator.Image.plain", [`${ART}trap-jaw-steel.webp`]: "TrapCreator.Image.jaw", [`${ART}metal-spikes.webp`]: "TrapCreator.Image.spikes",
  [`${ART}spiked-wall.webp`]: "TrapCreator.Image.wall", [`${ART}pressure-plate.webp`]: "TrapCreator.Image.plate",
  [`${ART}saw-mechanical-steel.webp`]: "TrapCreator.Image.saw", [`${ART}net.webp`]: "TrapCreator.Image.net" };
const STEP = { look: "TrapCreator.Step.look", strike: "TrapCreator.Step.strike", trigger: "TrapCreator.Step.trigger", hits: "TrapCreator.Step.hits", check: "TrapCreator.Step.check" };
const ASK = { look: "TrapCreator.Look.Ask", strike: "TrapCreator.Strike.Ask", trigger: "TrapCreator.Trigger.Ask", hits: "TrapCreator.Hits.Ask", check: "TrapCreator.Check.Ask" };
const LEAD = { look: "TrapCreator.Look.Lead", strike: "TrapCreator.Strike.Lead", trigger: "TrapCreator.Trigger.Lead", hits: "TrapCreator.Hits.Lead", check: "TrapCreator.Check.Lead" };
const ICON = { attack: "fa-solid fa-crosshairs", save: "fa-solid fa-shield-halved", damage: "fa-solid fa-burst" };
const KIND_HINT = { attack: "TrapCreator.Strike.attack", save: "TrapCreator.Strike.save", damage: "TrapCreator.Strike.damage" };
/** The sentence's parts (core/trap-creator.mjs `sayTrap`). */
const SAY = { "Say.trigger": "TrapCreator.Say.trigger", "Say.triggerTile": "TrapCreator.Say.triggerTile", "Say.triggerZone": "TrapCreator.Say.triggerZone",
  "Say.opener": "TrapCreator.Say.opener", "Say.hitsCells": "TrapCreator.Say.hitsCells", "Say.hitsZone": "TrapCreator.Say.hitsZone",
  "Say.missing": "TrapCreator.Say.missing", "Say.attack": "TrapCreator.Say.attack",
  "Say.save": "TrapCreator.Say.save", "Say.saveHalf": "TrapCreator.Say.saveHalf", "Say.damage": "TrapCreator.Say.damage", "Say.hidden": "TrapCreator.Say.hidden",
  "Say.seen": "TrapCreator.Say.seen", "Say.disarm": "TrapCreator.Say.disarm", "Say.disarmSure": "TrapCreator.Say.disarmSure",
  "Gives.damage": "TrapCreator.Gives.damage", "Gives.condition": "TrapCreator.Gives.condition", "Gives.both": "TrapCreator.Gives.both" };

/** dnd5e's name of each id the sentence tells. */
function named({ ability, type, condition, skill, ...data }, lists) {
  return { ...data, ability: lists.abilities[ability] ?? "", type: (lists.types[type] ?? "").toLocaleLowerCase(game.i18n.lang),
    condition: lists.conditions[condition] ?? "", skill: CONFIG.DND5E.skills[skill]?.label ?? "" };
}

/** The sentence, part by part. */
const aloud = (state, now, lists) => sayTrap(state, now).map(({ key, data, gives, sure }) => ({ sure,
  text: loc(SAY[key], { ...named(data, lists), ...(gives ? { gives: loc(SAY[gives.key], named(gives.data, lists)) } : {}) }) }));

/** The last screen's lines: what was chosen, with its screen; what the trap starts with, without one. */
function recapOf(state, strike, lists) {
  const { hidden, disarmDc } = state.trap;
  const skill = named({ skill: hidden?.skill }, lists).skill;
  const line = (label, value, step) => ({ label, value, step, change: loc("TrapCreator.Check.ChangeWhat", { what: label }) });
  return [line(loc("TrapCreator.Look.Name"), state.name, "look"), line(loc(STEP.strike), strike, "strike"),
    line(loc("TrapCreator.Check.Trigger"), shapeName(state.zones.trigger), "trigger"), line(loc("TrapCreator.Check.Hits"), shapeName(state.zones.hits), "hits"),
    line(loc("TrapCreator.Check.Spot"), hidden?.enabled ? loc("TrapCreator.Check.SkillDc", { skill, dc: hidden.dc }) : loc("TrapCreator.Check.Visible")),
    line(loc("TrapCreator.Check.Disarm"), disarmDc ? loc("TrapCreator.Check.ToolsDc", { dc: disarmDc }) : loc("TrapCreator.Check.DisarmSure"))];
}

/** The images offered, the GM's own one added when it is not among them. */
function imagesOf(current) {
  const list = Object.entries(IMAGES).map(([src, key]) => ({ src, label: loc(key), on: src === current }));
  return list.some(i => i.on) ? list : [...list, { src: current, label: loc("TrapCreator.Look.Own"), on: true }];
}

/**
 * @param {import("./trap-creator.mjs").TrapCreator} app
 * @returns {object}
 */
export function creatorContext({ id, draft: state, at, seen, ids, busy }) {
  const lists = simpleLists(), { values } = state, now = { at, seen, ids };
  const said = aloud(state, now, lists), strike = sentence(said[2].text);
  const wrong = stepProblem(at, state, ids);
  const short = { look: state.name, strike: loc(KIND[values.kind]), trigger: shapeName(state.zones.trigger), hits: shapeName(state.zones.hits) };
  return { id, state, values, lists, busy, said, unsure: said.some(p => !p.sure), at: { [at]: true }, shapes: shapesContext(state.zones, at), grid: gridContext(state.zones, seen), ask: loc(ASK[at]), lead: loc(LEAD[at]),
    steps: creatorSteps(state, now).map(s => ({ ...s, label: loc(STEP[s.id]), said: s.done ? short[s.id] : "" })),
    images: imagesOf(state.img), has: simpleFields(values.kind),
    kinds: SIMPLE_KINDS.map(kind => ({ kind, icon: ICON[kind], label: loc(KIND[kind]), hint: loc(KIND_HINT[kind]), on: kind === values.kind })),
    conditionHint: loc(CONDITION_HINT[values.kind]), levelHint: byLevels(values.condition) ? loc("SimpleTrap.LevelHint") : "",
    recap: recapOf(state, strike, lists), folderSaid: loc("TrapCreator.Check.Folder", { folder: folderName(state.folder) }),
    problem: wrong ? ((wrong.why === "name") ? loc("TrapCreator.NeedName") : simpleProblemText(wrong.why)) : "",
    previous: stepFrom(at, -1), last: !stepFrom(at, 1) };
}

/** The folder the trap goes to: the one chosen in the core's dialog, else the trap actors'. */
export const folderName = id => game.folders.get(id)?.name ?? loc("TrapActor.Folder");
