/**
 * TRP-208: what the screens of the « Create a trap » window show (core/trap-creator.mjs holds the rules): dnd5e's names for its ids, the
 * images offered, the recap and the sentence that reads the trap aloud.
 */
import { loc, sentence } from "../shared.mjs";
import { SIMPLE_KINDS, simpleFields } from "../core/simple-trap.mjs";
import { creatorSteps, sayTrap, stepFrom, stepProblem } from "../core/trap-creator.mjs";
import { TRAP_IMG, byLevels, simpleIds, simpleLists } from "../adapter/simple-trap.mjs";
import { placedOf, seenByPlayers } from "../adapter/trap-source.mjs";
import { gridContext, partName, shapesContext } from "./trap-creator-shapes.mjs";
import { placedSaid, sheetContext, startContext, startSaid } from "./trap-creator-source.mjs";
import { biographyText, textContext, textSaid } from "./trap-creator-text.mjs";
import { SPOT_PROBLEMS, spotContext, spotRecap, spotSaid } from "./trap-creator-spot.mjs";
import { CONDITION_HINT, KIND, simpleProblemText } from "./trap-editor-simple.mjs";

const ART = "icons/environment/traps/";
/** Foundry's own images, by name: nothing is copied. */
const IMAGES = { [TRAP_IMG]: "TrapCreator.Image.plain", [`${ART}trap-jaw-steel.webp`]: "TrapCreator.Image.jaw", [`${ART}metal-spikes.webp`]: "TrapCreator.Image.spikes",
  [`${ART}spiked-wall.webp`]: "TrapCreator.Image.wall", [`${ART}pressure-plate.webp`]: "TrapCreator.Image.plate",
  [`${ART}saw-mechanical-steel.webp`]: "TrapCreator.Image.saw", [`${ART}net.webp`]: "TrapCreator.Image.net" };
const STEP = { start: "TrapCreator.Step.start", look: "TrapCreator.Step.look", strike: "TrapCreator.Step.strike", trigger: "TrapCreator.Step.trigger", hits: "TrapCreator.Step.hits", spot: "TrapCreator.Step.spot", text: "TrapCreator.Step.text", check: "TrapCreator.Step.check" };
const ASK = { start: "TrapCreator.Start.Ask", look: "TrapCreator.Look.Ask", strike: "TrapCreator.Strike.Ask", trigger: "TrapCreator.Trigger.Ask", hits: "TrapCreator.Hits.Ask", spot: "TrapCreator.Spot.Ask", text: "TrapCreator.Text.Ask", check: "TrapCreator.Check.Ask" };
const LEAD = { start: "TrapCreator.Start.Lead", look: "TrapCreator.Look.Lead", strike: "TrapCreator.Strike.Lead", trigger: "TrapCreator.Trigger.Lead", hits: "TrapCreator.Hits.Lead", spot: "TrapCreator.Spot.Lead", text: "TrapCreator.Text.Lead", check: "TrapCreator.Check.Lead" };
/** Its words when a trap is being changed. */
const EDIT = { step: "TrapCreator.Edit.Step", ask: "TrapCreator.Edit.Ask", lead: "TrapCreator.Edit.Lead" };
const ICON = { attack: "fa-solid fa-crosshairs", save: "fa-solid fa-shield-halved", damage: "fa-solid fa-burst" };
const KIND_HINT = { attack: "TrapCreator.Strike.attack", save: "TrapCreator.Strike.save", damage: "TrapCreator.Strike.damage" };
/** The sentence's parts (core/trap-creator.mjs `sayTrap`). */
const SAY = { "Say.trigger": "TrapCreator.Say.trigger", "Say.triggerTile": "TrapCreator.Say.triggerTile", "Say.triggerZone": "TrapCreator.Say.triggerZone",
  "Say.triggerKept": "TrapCreator.Say.triggerKept", "Say.hitsKept": "TrapCreator.Say.hitsKept", "Say.hitsAttack": "TrapCreator.Say.hitsAttack",
  "Say.sheet": "TrapCreator.Say.sheet", "Say.sheetMore": "TrapCreator.Say.sheetMore", "Say.sheetEmpty": "TrapCreator.Say.sheetEmpty", "Say.disarmArcana": "TrapCreator.Say.disarmArcana",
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
  text: loc(SAY[(data.more > 0) ? `${key}More` : key], { ...named(data, lists), ...(gives ? { gives: loc(SAY[gives.key], named(gives.data, lists)) } : {}) }) }));

/** What is missing on this screen, said. */
const problemText = why => ((why === "name") ? loc("TrapCreator.NeedName") : (why === "source") ? loc("TrapCreator.Start.Need") : SPOT_PROBLEMS[why] ? loc(SPOT_PROBLEMS[why]) : simpleProblemText(why));

/** The last screen's lines: what was chosen, with its screen. */
function recapOf(state, strike) {
  const line = (label, value, step) => ({ label, value, step, change: loc("TrapCreator.Check.ChangeWhat", { what: label }) });
  return [line(loc("TrapCreator.Look.Name"), state.name, "look"), line(loc(STEP.strike), strike, "strike"),
    line(loc("TrapCreator.Check.Trigger"), partName(state.zones, "trigger"), "trigger"), line(loc("TrapCreator.Check.Hits"), partName(state.zones, "hits"), "hits"),
    ...spotRecap(state.spot).map(([label, value]) => line(label, value, "spot"))];
}

/** What it does, in one sentence. */
const strikeSaid = said => sentence(said[2].text);

/** The biography of the trap chosen (TRP-209), or null: its text stays as it is. */
export function biographyOf(state) {
  const lists = simpleLists();
  return biographyText(state, recapOf(state, strikeSaid(aloud(state, { seen: Infinity, ids: simpleIds(lists) }, lists))));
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
export function creatorContext({ id, draft: state, at, seen, ids, busy, noScene, sources, editing }) {
  const lists = simpleLists(), { values } = state, now = { at, seen, ids };
  const said = aloud(state, now, lists), recap = recapOf(state, strikeSaid(said));
  const wrong = stepProblem(at, state, ids);
  const short = { start: startSaid(state, sources), look: state.name, strike: state.sheet ? loc("TrapCreator.Sheet.Short") : loc(KIND[values.kind]), trigger: partName(state.zones, "trigger"), hits: partName(state.zones, "hits"), spot: spotSaid(state.spot), text: textSaid(state) };
  const edit = state.edit && (at === "check");
  return { id, state, edit: state.edit, start: (at === "start") ? startContext(state, sources) : null, sheet: sheetContext(state, editing), values, lists, busy, said, unsure: said.some(p => !p.sure), at: { [at]: true }, shapes: shapesContext(state.zones, at), grid: gridContext(state, seen),
    spot: (at === "spot") ? spotContext(state.spot) : null, words: (at === "text") ? textContext(state, recap, !!editing && seenByPlayers(editing)) : null, ask: loc(edit ? EDIT.ask : ASK[at]), lead: loc(edit ? EDIT.lead : (state.sheet && (at === "strike")) ? "TrapCreator.Sheet.Lead" : LEAD[at]),
    steps: creatorSteps(state, now).map(s => ({ ...s, label: loc((state.edit && (s.id === "check")) ? EDIT.step : STEP[s.id]), said: s.done ? short[s.id] : "" })),
    images: imagesOf(state.img), has: simpleFields(values.kind),
    kinds: SIMPLE_KINDS.map(kind => ({ kind, icon: ICON[kind], label: loc(KIND[kind]), hint: loc(KIND_HINT[kind]), on: kind === values.kind })),
    conditionHint: loc(CONDITION_HINT[values.kind]), levelHint: byLevels(values.condition) ? loc("SimpleTrap.LevelHint") : "",
    recap: [...recap, { label: loc("TrapCreator.Check.Text"), value: textSaid(state), step: "text", change: loc("TrapCreator.Check.ChangeWhat", { what: loc("TrapCreator.Check.Text") }) }], folderSaid: edit ? placedSaid(placedOf(editing)) : editing ? "" : loc("TrapCreator.Check.Folder", { folder: folderName(state.folder) }),
    problem: wrong ? problemText(wrong.why) : "",
    previous: stepFrom(at, -1, state), last: !stepFrom(at, 1, state), noScene: noScene() };
}

/** The folder the trap goes to: the one chosen in the core's dialog, else the trap actors'. */
export const folderName = id => game.folders.get(id)?.name ?? loc("TrapActor.Folder");
