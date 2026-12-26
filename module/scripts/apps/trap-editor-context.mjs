/**
 * Lot 4 (TRP-40): what the single trap window shows, prepared from its draft — the banner, the choices of each list, the DMG traps,
 * the trap actor's activities and today's band (TRP-62), the one DC to spot (TRP-64). Kept apart so that apps/trap-editor.mjs stays
 * small. Visible text from `module/lang/` only.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { fieldsFor, spotDc, ownDetection } from "../core/trap-draft.mjs";
import { HIDDEN_SKILLS } from "../core/hidden.mjs";
import { disarmCheckChoices } from "../core/trap-disarm.mjs";
import { dmgTraps, isDmgActor, activitiesOf, autoBand } from "../adapter/trap-carrier.mjs";
import { sourceTile } from "../adapter/trap-origin.mjs";
import { cardsContext } from "./trap-editor-cards.mjs";
import { sceneToolsContext } from "./trap-editor-scene.mjs";
import { areaContext } from "./trap-editor-area.mjs";
import { groupContext } from "./trap-editor-group.mjs";
import { fxContext } from "./trap-editor-fx.mjs";
import { editStrikeContext, followActor } from "./trap-editor-strike.mjs";
import { simpleContext } from "./trap-editor-simple.mjs";
import { strikeSummary } from "../adapter/simple-trap-edit.mjs";

/** Pictogram and label key of each carrier (the banner's first pill, the banner's image without an actor). */
const CARRIER = {
  zone: { icon: "fa-solid fa-draw-polygon", img: "icons/svg/trap.svg", label: "TrapEditor.Carrier.zone" },
  container: { icon: "fa-solid fa-box-open", img: "icons/svg/chest.svg", label: "TrapEditor.Carrier.container" },
  door: { icon: "fa-solid fa-door-closed", img: "icons/svg/door-closed.svg", label: "TrapEditor.Carrier.door" },
  token: { icon: "fa-solid fa-user", img: "icons/svg/trap.svg", label: "TrapEditor.Carrier.token" },
  prototype: { icon: "fa-solid fa-user", img: "icons/svg/trap.svg", label: "TrapEditor.Carrier.prototype" }
};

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

/** The trap actor: the token's or the prototype's own, else the one the draft names (cached on the window by UUID). */
async function actorOf(app) {
  if ( app.carrier.actor ) return app.carrier.actor;
  const uuid = app.draft.actor;
  if ( !uuid ) return null;
  app.actorCache ??= new Map();
  if ( !app.actorCache.has(uuid) ) app.actorCache.set(uuid, await fromUuid(uuid).catch(() => null));
  return app.actorCache.get(uuid);
}

/** The banner (TRP-40): image (decision 7: the origin's tile or its region's image, else the trap actor), name, pills. */
function headerContext(app, actor) {
  const { kind } = app.carrier;
  const d = app.draft;
  const origin = d.source.uuid ? fromUuidSync(d.source.uuid, { strict: false }) : null;
  const tileImg = sourceTile(origin)?.texture?.src ?? null;
  return {
    img: tileImg || actor?.img || CARRIER[kind].img,
    imgEditable: !!tileImg,   // TRP-93 (lot 4c): a click changes the origin tile's image
    carrierIcon: CARRIER[kind].icon,
    carrierLabel: loc(CARRIER[kind].label),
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
  const options = [{ value: "", label: loc("TrapEditor.Power.Auto") }, ...activities.map(a => ({ value: a.id, label: a.label }))];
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
    activities: options,
    edit: editStrikeContext(app, actor),   // TRP-116
    simple,
    summary: (simple || fixed) ? [] : strikeSummary(actor),
    bandHint: band ? loc("TrapEditor.Power.Band", band) : ""
  };
}

/** Every list of choices, translated; the finding skills and disarm checks are lot 3e's (Arcana for a magical trap). */
function listsContext() {
  const localized = list => Object.fromEntries(Object.entries(list).map(([id, key]) => [id, game.i18n.localize(key)]));
  return { ...Object.fromEntries(Object.entries(LISTS).map(([k, list]) => [k, translated(list)])),
    skills: localized(HIDDEN_SKILLS), disarmCheck: localized(disarmCheckChoices()) };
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
  const spot = spotDc(app.draft);
  return {
    draft: app.draft,
    kind,
    is: { [kind]: true, opener: ["container", "door"].includes(kind) },
    has,
    header: headerContext(app, actor),
    strike: await strikeContext(app, actor),
    lists: listsContext(),
    cards: cardsContext(app),
    tools: sceneToolsContext(app),   // TRP-133
    area: areaContext(app),   // lot 4b
    group: groupContext(app),   // lot 4c
    fx: fxContext(app),
    spot: { value: spot.differs ? "" : spot.value, differs: spot.differs, both: ownDetection(app.draft) },   // only when the origin's DC is really written
    arcana: app.draft.disarmCheck === "arc",
    moduleId: MODULE_ID
  };
}
