/**
 * Lot 4 (TRP-40): what the single trap window shows, prepared from its draft — the banner, the choices of each list, the DMG traps,
 * the trap actor's activities and today's band (TRP-62), the one DC to spot (TRP-64). Kept apart so that apps/trap-editor.mjs stays
 * small. Visible text from `module/lang/` only.
 */
import { MODULE_ID, loc, setting } from "../shared.mjs";
import { fieldsFor, spotDc, ownDetection, shownDisarmDc } from "../core/trap-draft.mjs";
import { hiddenSkills } from "../core/hidden.mjs";
import { disarmCheckChoices } from "../core/trap-disarm.mjs";
import { skillOptions } from "./skill-options.mjs";
import { dmgTraps, isDmgActor, activitiesOf, autoBand, strikeChoice } from "../adapter/trap-carrier.mjs";
import { sourceTile } from "../adapter/trap-origin.mjs";
import { cardsContext } from "./trap-editor-cards.mjs";
import { sceneToolsContext } from "./trap-editor-scene.mjs";
import { areaContext } from "./trap-editor-area.mjs";
import { keptZonesContext } from "./trap-editor-zones.mjs";
import { groupContext } from "./trap-editor-group.mjs";
import { fxContext } from "./trap-editor-fx.mjs";
import { editStrikeContext, followActor } from "./trap-editor-strike.mjs";
import { simpleContext } from "./trap-editor-simple.mjs";
import { readBody } from "../core/trap-body.mjs";
import { firstStill } from "../core/trap-images.mjs";
import { wordsContext, word } from "./trap-editor-words.mjs";
import { strikeSummary } from "../adapter/simple-trap-edit.mjs";
import { changedHere, playedActor } from "../adapter/trap-actor.mjs";

/** Pictogram and label key of each carrier (the banner's first pill, the banner's image without an actor). */
const CARRIER = {
  zone: { icon: "fa-solid fa-draw-polygon", img: "icons/svg/trap.svg", label: "TrapEditor.Carrier.zone" },
  container: { icon: "fa-solid fa-box-open", img: "icons/svg/chest.svg", label: "TrapEditor.Carrier.container" },
  door: { icon: "fa-solid fa-door-closed", img: "icons/svg/door-closed.svg", label: "TrapEditor.Carrier.door" },
  token: { icon: "fa-solid fa-user", img: "icons/svg/trap.svg", label: "TrapEditor.Carrier.token" },
  prototype: { icon: "fa-solid fa-user", img: "icons/svg/trap.svg", label: "TrapEditor.Carrier.prototype" }
};

/** TRP-138: a hazard's own pictogram and pill. */
const HAZARD = { icon: "fa-solid fa-biohazard", img: "icons/svg/biohazard.svg", label: "HazardEditor.Pill" };

/** The choices of each list: value → translation key (written out, for the translation tests). */
const LISTS = {
  rearm: { never: "TrapEditor.Rearm.never", gm: "TrapEditor.Rearm.gm", time: "TrapEditor.Rearm.time" },
  failure: { nothing: "TrapEditor.Failure.nothing", trigger: "TrapEditor.Failure.trigger" },
  activation: { enter: "TrapEditor.Activation.enter", click: "TrapEditor.Activation.click", both: "TrapEditor.Activation.both" },
  trigger: { open: "TrapEditor.Trigger.open", pick: "TrapEditor.Trigger.pick", both: "TrapEditor.Trigger.both" },
  minSize: { tiny: "TrapEditor.MinSize.tiny", sm: "TrapEditor.MinSize.sm", med: "TrapEditor.MinSize.med", lg: "TrapEditor.MinSize.lg",
    huge: "TrapEditor.MinSize.huge", grg: "TrapEditor.MinSize.grg" }
};
const translated = list => Object.fromEntries(Object.entries(list).map(([k, key]) => [k, loc(key)]));

/** The name shown when the trap has none of its own (decision 4 of the lot 4 study). */
export function defaultName(carrier) {
  const { kind, doc } = carrier;
  if ( kind === "zone" ) return doc.region?.name ?? "";
  if ( kind === "container" ) return loc("TrapEditor.DefaultName.container", { name: doc.system?.label || doc.region?.name || "" });
  if ( kind === "door" ) return loc("TrapEditor.DefaultName.door");
  if ( kind === "token" ) return doc.name ?? "";
  return doc.prototypeToken?.name || doc.name || "";
}

/** The trap actor: the token's or the prototype's own, else the one that plays for the draft's (TRP-180; a compendium's is read once). */
async function actorOf(app) {
  if ( app.carrier.actor ) return (app.carrier.kind === "token") ? app.carrier.doc.actor : app.carrier.actor;
  const uuid = app.draft.actor;
  if ( !uuid ) return null;
  return playedActor(uuid);
}

/** The banner (TRP-40): image (decision 7: the origin's tile, else the token's own picture, else the trap actor's), name, pills. */
function headerContext(app, actor) {
  const { kind } = app.carrier;
  const d = app.draft;
  const shown = (d.variant === "hazard") ? HAZARD : CARRIER[kind];
  const origin = d.source.uuid ? fromUuidSync(d.source.uuid, { strict: false }) : null;
  const tileImg = sourceTile(origin)?.texture?.src ?? null;
  return {
    img: firstStill(tileImg, (kind === "token") && app.carrier.doc.texture?.src, actor?.img) ?? shown.img,
    imgEditable: !!tileImg,   // TRP-93 (lot 4c): a click changes the origin tile's image
    carrierIcon: shown.icon,
    carrierLabel: loc(shown.label),
    nameEditable: ["zone", "container", "door"].includes(kind),
    name: ["zone", "container", "door"].includes(kind) ? d.label : defaultName(app.carrier),
    placeholder: defaultName(app.carrier),
    state: kind !== "prototype",
    armed: d.armed && !d.disarmed,
    toDiscover: d.hidden.enabled && !d.hidden.found
  };
}

/** The « Which trap? » block and the « Power » list (TRP-62). */
async function strikeContext(app, actor) {
  const d = app.draft;
  app.dmgList ??= await dmgTraps();
  const fixed = !!app.carrier.actor;
  const hazard = d.variant === "hazard";   // TRP-74: only « My own hazard » until the DMG hazard guide (darsh-loot#27)
  const activities = activitiesOf(actor);
  const choice = strikeChoice(activities, d.activity);   // TRP-175: nothing shown when there is nothing to choose
  const options = [{ value: "", label: loc((choice === "tiers") ? "TrapEditor.Power.Auto" : "TrapEditor.Strike.First") }, ...activities.map(a => ({ value: a.id, label: a.label }))];
  if ( d.activity && !activities.some(a => a.id === d.activity) ) options.push({ value: d.activity, label: loc("TrapSections.ActivityMissing", { id: d.activity }) });
  const band = autoBand(actor, app.carrier.scene);
  const simple = simpleContext(app, d.label || defaultName(app.carrier));   // TRP-117, TRP-118
  return {
    fixed,
    actorName: actor?.name ?? "",
    which: hazard ? "own" : app.which,
    hazard,
    dmgAvailable: !hazard && (app.dmgList.length > 0),
    dmg: [{ value: "", label: loc("TrapEditor.Which.None") }, ...app.dmgList.map(t => ({ value: t.uuid, label: t.name }))],
    dmgSelected: isDmgActor(d.actor) ? d.actor : "",
    ownActor: (!fixed && d.actor && (hazard || !isDmgActor(d.actor))) ? (actor?.name ?? d.actor) : "",
    choice: choice && { tiers: choice === "tiers", options },
    edit: editStrikeContext(app, actor),   // TRP-116
    simple,
    summary: simple ? [] : strikeSummary(actor),
    changedHere: (!simple && await changedHere(actor)) ? loc("TrapEditor.Strike.ChangedHere", { name: actor.name }) : "",   // TRP-180
    bandHint: band ? loc("TrapEditor.Power.Band", band) : ""
  };
}

/** TRP-153: the body of a trap whose sheet holds it — read, never edited here; null when the simple form has its fields. */
function sheetBody(actor, simple) {
  if ( simple || !actor ) return null;
  const { ac, hp, di, dr } = readBody(actor.system);
  const names = ids => ids.map(id => game.i18n.localize(CONFIG.DND5E.damageTypes[id]?.label ?? id)).join(", ") || loc("TrapToken.Destructible.None");
  return { line: loc("TrapToken.Destructible.Sheet", { ac, hp }), di: loc("TrapToken.Destructible.DiLine", { list: names(di) }),
    dr: loc("TrapToken.Destructible.DrLine", { list: names(dr) }) };
}

/** Every list of choices, translated; including the finding skills and disarm checks. */
function listsContext(draft) {
  return { ...Object.fromEntries(Object.entries(LISTS).map(([k, list]) => [k, translated(list)])),
    failure: { ...translated(LISTS.failure), trigger: word(draft, "failure") }, skills: skillOptions(draft.hidden.skill), sourceSkills: skillOptions(draft.source.hidden.skill),
    disarmCheck: skillOptions(draft.disarmCheck, { disarm: true }) };
}

/**
 * The whole context of the window.
 * @param {import("./trap-editor.mjs").TrapEditor} app
 */
export async function editorContext(app) {
  const actor = await actorOf(app);
  followActor(app, actor);
  const { kind } = app.carrier;
  const shown = fieldsFor(kind, app.draft.variant);
  const has = Object.fromEntries([...shown].map(k => [k.replace(".", "_"), true]));
  const hazard = app.draft.variant === "hazard";
  const spot = spotDc(app.draft);
  const trapToken = !!app.draft.effectOn;   // TRP-156: the token is the trap and its image
  const ownToken = trapToken || (kind === "prototype");
  const strike = await strikeContext(app, actor);
  return {
    draft: app.draft,
    kind,
    // TRP-138: a hazard is one area — no trigger part, and an origin only when it was converted from a trap that had one.
    is: { [kind]: true, opener: ["container", "door"].includes(kind), hazard, origin: trapToken ? !!app.draft.source.uuid : (!hazard || !!app.draft.source.uuid), trapToken },
    has,
    // TRP-148, TRP-153, TRP-159: a trap token of 0.17 has none of these boxes.
    show: { noImage: has.noImage && ownToken, eachRound: has.eachRound && ownToken, destructible: has.destructible && ownToken },
    objectImmunities: setting("trapImmunities"),   // runtime/trap-tokens.mjs gives them back at each change
    body: (has.destructible && ownToken) ? sheetBody(actor, strike.simple) : null,
    header: headerContext(app, actor),
    strike,
    lists: listsContext(app.draft),
    words: wordsContext(app.draft),   // TRP-138
    cards: cardsContext(app),
    tools: sceneToolsContext(app),   // TRP-133
    area: areaContext(app),   // lot 4b
    triggerArea: areaContext(app, "trigger"),   // TRP-156: a trap token only
    kept: keptZonesContext(app),   // TRP-206
    group: groupContext(app),   // lot 4c
    fx: fxContext(app),
    // The hint names the skill the trap is really spotted with (owner, 2026-12-26: it said « Perception » for a trap whose sheet
    // gave Investigation — a search that rolled 18 in Perception found nothing, and nothing told why).
    spot: { value: spot.differs ? "" : spot.value, differs: spot.differs, both: !trapToken && ownDetection(app.draft),
      hint: loc("TrapEditor.Difficulty.SpotHint", { skill: game.i18n.localize(hiddenSkills()[app.draft.hidden.skill]) }) },   // only when the origin's DC is really written
    disarmDc: shownDisarmDc(app.draft),   // TRP-170
    disarmHint: loc("TrapEditor.Difficulty.DisarmHint", { check: game.i18n.localize(disarmCheckChoices()[app.draft.disarmCheck]) }),
    moduleId: MODULE_ID
  };
}
