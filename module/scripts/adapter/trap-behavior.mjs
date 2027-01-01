/**
 * « DAS · Piège » region behaviour (SPEC §3.12): `darsh-loot.trap`, declared in module.json.
 *
 * 0.17.0 (traps v2): the region that carries it is the **effect area**, and it carries the whole configuration. It designates its
 * **trigger** (`triggerRegion`: another region, the plate; empty: this region) and its **source** (`source.uuid`: a region
 * or a tile, where the effect starts from; empty: the trigger), each with its own detection. A trigger elsewhere receives a
 * **relay** (`darsh-loot.trapTrigger`), added by the module: Foundry only informs of an entry the region that carries the
 * behaviour. The old `effectRegion` field (0.16.0: the trap on its plate, the effect area elsewhere) is now only read for
 * the data migration.
 *
 * It reacts to the core event "a token enters the region" (`tokenMoveIn`, V14: also during a movement, whether it
 * comes from the engine's walk or from a drag), modelled on the core's « Mettre en pause » behaviour
 * (client/data/region-behaviors/pause-game.mjs): the client that moves stops its token, the active GM does the rest. That
 * rest is in runtime/traps.mjs, which provides `TrapZoneType.onEnter` at startup (an `adapter/` layer does not know
 * `runtime/`).
 */
import { MODULE_ID } from "../shared.mjs";
import { hiddenField } from "./hidden.mjs";
import { TRAP_DEFAULTS, SIZES } from "../core/traps.mjs";
import { disarmCheckChoices } from "../core/trap-disarm.mjs";
import { FX_MODES, normalizeFx } from "../core/trap-fx.mjs";
import { normalizeOnTrap } from "../core/trap-effects.mjs";

export const TRAP_ZONE = `${MODULE_ID}.trap`;
export const TRAP_RELAY = `${MODULE_ID}.trapTrigger`;

/** The minimum sizes offered for triggering (dnd5e labels). */
const SIZE_CHOICES = () => Object.fromEntries(SIZES.map(k => [k, CONFIG.DND5E?.actorSizes?.[k]?.label ?? k]));

/**
 * The `source` group: the region or tile the effect comes from, and its detection. `likeTrigger` (TRP-136): the trigger's detection
 * is the origin's too — hidden while it is, found with it. Null (every trap made before the box): a detection of its own.
 */
function sourceField() {
  const hidden = hiddenField();
  hidden.fields.enabled.initial = true;
  return new fields.SchemaField({
    uuid: new fields.DocumentUUIDField({ nullable: true, initial: null }),
    likeTrigger: new fields.BooleanField({ required: false, nullable: true, initial: null }),
    hidden
  });
}

const fields = foundry.data.fields;

export class TrapZoneType extends foundry.data.regionBehaviors.RegionBehaviorType {
  static LOCALIZATION_PREFIXES = ["DLO.Zone", "DLO.Hidden", "DLO.TrapZone"];

  static defineSchema() {
    const hidden = hiddenField();
    // A trap is hidden by nature: the option is checked from the start.
    hidden.fields.enabled.initial = true;
    return {
      label: new fields.StringField({ required: true, blank: true, initial: "" }),
      // The actor that "casts" the trap (a DMG 2024 trap, or homemade) and the activity used (empty: the first).
      actor: new fields.DocumentUUIDField({ type: "Actor", nullable: true, initial: null }),
      activity: new fields.StringField({ required: true, blank: true, initial: "" }),
      // The trigger: another region of the scene (the plate), or this region (empty).
      triggerRegion: new fields.DocumentUUIDField({ type: "Region", nullable: true, initial: null }),
      // Step 13 (issue darsh-loot#4): it goes off when a token enters the trigger, when it is clicked (a lever, a
      // booby-trapped button), or both.
      activation: new fields.StringField({ required: true, blank: false, initial: "enter",
        choices: { enter: "DLO.TrapZone.Activation.enter", click: "DLO.TrapZone.Activation.click", both: "DLO.TrapZone.Activation.both" } }),
      // The smallest creature that sets it off (2026-10-27: Small by default).
      minSize: new fields.StringField({ required: true, blank: false, initial: TRAP_DEFAULTS.minSize, choices: SIZE_CHOICES }),
      // Height above the trigger's floor under which it goes off (0: only what touches the floor).
      height: new fields.NumberField({ required: true, min: 0, initial: 0 }),
      source: sourceField(),
      // Its place in the tracker once converted into a trap token that acts each round (TRP-154, TRP-159). No field in a zone's window.
      initiative: new fields.NumberField({ required: true, integer: true, min: 1, max: 40, initial: TRAP_DEFAULTS.initiative }),
      // 0.16.0: the effect area when the trap was placed on its plate. Only read by the data migration.
      effectRegion: new fields.DocumentUUIDField({ type: "Region", nullable: true, initial: null }),
      armed: new fields.BooleanField({ initial: true }),
      rearm: new fields.StringField({ required: true, blank: false, initial: "never",
        choices: { never: "DLO.TrapZone.Rearm.Never", gm: "DLO.TrapZone.Rearm.Gm", time: "DLO.TrapZone.Rearm.Time" } }),
      // Rearm delay, in minutes of world time (calendar).
      delay: new fields.NumberField({ required: true, min: 0, initial: 60 }),
      triggeredAt: new fields.NumberField({ required: false, nullable: true, initial: null }),
      disarmDc: new fields.NumberField({ required: true, nullable: true, integer: true, min: 1, max: 40, initial: 15 }),   // TRP-176: null, no DC
      // Lot 3e (TRP-89): thieves' tools, or Arcana for a magical trap.
      disarmCheck: new fields.StringField({ required: true, blank: false, initial: TRAP_DEFAULTS.disarmCheck, choices: disarmCheckChoices }),
      failure: new fields.StringField({ required: true, blank: false, initial: "trigger",
        choices: { nothing: "DLO.TrapZone.Failure.Nothing", trigger: "DLO.TrapZone.Failure.Trigger" } }),
      disarmed: new fields.BooleanField({ initial: false }),
      // Lot 3b (TRP-08): locked, its elements move together. A behavior written before has no value and reads `true`.
      linked: new fields.BooleanField({ initial: true }),
      // Lot 5d: out of play by its own mark, as a door's or a token's; its regions, which other traps may use, are not hidden for it.
      masked: new fields.BooleanField({ initial: false }),
      // Lot 3d (TRP-53 to TRP-56): a hazard — visible, strikes on entry and at turn start, once per turn, disarmable only if ticked.
      variant: new fields.StringField({ required: true, blank: false, initial: "trap",
        choices: { trap: "DLO.TrapZone.Variant.trap", hazard: "DLO.TrapZone.Variant.hazard" } }),
      disarmable: new fields.BooleanField({ initial: false }),
      // Lot 4c (TRP-70): the animation and the sound when it goes off (core/trap-fx.mjs).
      animation: fxField(),
      sound: fxField({ sound: true }),
      // The « once per turn » memory (core/hazards.mjs) `{ turn, ids }`: an object field, so no form shows it.
      hazardHits: new fields.ObjectField({ initial: () => ({ turn: "", ids: [] }) }),
      hidden
    };
  }

  /** Provided by runtime/traps.mjs: `(behavior, event) => void`. */
  static onEnter = null;

  static async #onTokenMoveIn(event) {
    return TrapZoneType.onEnter?.(this.parent, event);
  }

  /** Lot 3d: given by runtime/hazards.mjs, `(behavior, event) => void` — a creature starts its turn inside (a hazard strikes). */
  static onTurnStart = null;

  static async #onTokenTurnStart(event) {
    return TrapZoneType.onTurnStart?.(this.parent, event);
  }

  static events = {
    [CONST.REGION_EVENTS.TOKEN_MOVE_IN]: this.#onTokenMoveIn,
    [CONST.REGION_EVENTS.TOKEN_TURN_START]: this.#onTokenTurnStart
  };

  get displayName() {
    return this.label || this.region?.name || "";
  }
}

/**
 * The `trap` field group of a trapped container (0.16.0): the settings of a « DAS · Piège », plus `enabled` and `trigger`. Without an
 * effect area, the trap only affects the one who opens; the effect area can be elsewhere (the dart wall opposite).
 * Its « cachée » option is its own: a clearly visible chest can hide its needle.
 */
/** Lot 4c (TRP-70): « Automatic », « None » or a chosen file (core/trap-fx.mjs). */
function fxField({ sound=false }={}) {
  return new fields.SchemaField({
    ...(sound ? { volume: new fields.NumberField({ required: false, nullable: true, min: 0, max: 1, initial: null }) } : {}),   // TRP-227
    mode: new fields.StringField({ required: true, blank: false, initial: "auto", choices: [...FX_MODES] }),
    src: new fields.StringField({ required: true, blank: true, initial: "" })
  });
}

export function trapField() {
  const d = TRAP_DEFAULTS;
  const hidden = hiddenField();
  hidden.fields.enabled.initial = true;
  return new fields.SchemaField({
    enabled: new fields.BooleanField({ initial: d.enabled }),
    // Lot 4 (decision 4 of its study): the trap's own name, optional; empty, the window says « Trap of the container — <its name> ».
    label: new fields.StringField({ required: true, blank: true, initial: "" }),
    actor: new fields.DocumentUUIDField({ type: "Actor", nullable: true, initial: null }),
    activity: new fields.StringField({ required: true, blank: true, initial: d.activity }),
    effectRegion: new fields.DocumentUUIDField({ type: "Region", nullable: true, initial: null }),
    // Lot 4b (TRP-82): without an effect area, the trap hits the opener alone, or the opener and every creature around them.
    effectMode: new fields.StringField({ required: true, blank: false, initial: "opener", choices: { opener: "DLO.TrapArea.Layout.opener",
      openerAround: "DLO.TrapArea.Layout.openerAround" } }),
    trigger: new fields.StringField({ required: true, blank: false, initial: d.trigger,
      choices: { open: "DLO.TrappedTrap.Trigger.Open", pick: "DLO.TrappedTrap.Trigger.Pick", both: "DLO.TrappedTrap.Trigger.Both" } }),
    armed: new fields.BooleanField({ initial: d.armed }),
    rearm: new fields.StringField({ required: true, blank: false, initial: d.rearm,
      choices: { never: "DLO.TrapZone.Rearm.Never", gm: "DLO.TrapZone.Rearm.Gm", time: "DLO.TrapZone.Rearm.Time" } }),
    delay: new fields.NumberField({ required: true, min: 0, initial: d.delay }),
    triggeredAt: new fields.NumberField({ required: false, nullable: true, initial: null }),
    disarmDc: new fields.NumberField({ required: true, nullable: true, integer: true, min: 1, max: 40, initial: d.disarmDc }),
    disarmCheck: new fields.StringField({ required: true, blank: false, initial: d.disarmCheck, choices: disarmCheckChoices }),   // lot 3e
    failure: new fields.StringField({ required: true, blank: false, initial: d.failure,
      choices: { nothing: "DLO.TrapZone.Failure.Nothing", trigger: "DLO.TrapZone.Failure.Trigger" } }),
    disarmed: new fields.BooleanField({ initial: d.disarmed }),
    minSize: new fields.StringField({ required: true, blank: false, initial: d.minSize, choices: SIZE_CHOICES }),
    initiative: new fields.NumberField({ required: true, integer: true, min: 1, max: 40, initial: d.initiative }),
    hidden,
    source: sourceField(),
    linked: new fields.BooleanField({ initial: d.linked }),   // lot 3b (TRP-08)
    animation: fxField(),   // lot 4c (TRP-70)
    sound: fxField({ sound: true }),
    // Lot 5 (TRP-42): a trap just made by a GM's gesture is out of play until its window's first « Save » (adapter/trapped.mjs
    // `trapMasked`); the container itself stays as it is (its own « out of play » is its region's, OBJ-30).
    masked: new fields.BooleanField({ initial: false })
  });
}

/**
 * A trigger's relay (0.17.0): placed by the module on the region designated as the trigger of a « DAS · Piège »; an
 * entry into its region sets off the named trap. The GM has nothing to set on it.
 */
export class TrapRelayType extends foundry.data.regionBehaviors.RegionBehaviorType {
  static LOCALIZATION_PREFIXES = ["DLO.TrapRelay"];

  static defineSchema() {
    // The trap: a « DAS · Piège » behaviour, or (0.17.0) a trap token.
    return { trap: new fields.DocumentUUIDField({ nullable: true, initial: null }) };
  }

  /** Provided by runtime/traps.mjs: `(relay, event) => void`. */
  static onEnter = null;

  static async #onTokenMoveIn(event) {
    return TrapRelayType.onEnter?.(this.parent, event);
  }

  static events = {
    [CONST.REGION_EVENTS.TOKEN_MOVE_IN]: this.#onTokenMoveIn
  };
}

export function registerTrapBehavior() {
  CONFIG.RegionBehavior.dataModels[TRAP_ZONE] = TrapZoneType;
  CONFIG.RegionBehavior.typeIcons[TRAP_ZONE] = "fa-solid fa-burst";
  if ( CONFIG.RegionBehavior.typeHints ) CONFIG.RegionBehavior.typeHints[TRAP_ZONE] = "DLO.TrapZone.Hint";
  CONFIG.RegionBehavior.dataModels[TRAP_RELAY] = TrapRelayType;
  CONFIG.RegionBehavior.typeIcons[TRAP_RELAY] = "fa-solid fa-shoe-prints";
  if ( CONFIG.RegionBehavior.typeHints ) CONFIG.RegionBehavior.typeHints[TRAP_RELAY] = "DLO.TrapRelay.Hint";
}

/**
 * For the `darsh-loot.trapFired` payload: the trap's animation and sound in its zone (TRP-70), on the trap itself (TRP-212), and whether the
 * players have no image of it (TRP-148).
 */
export const trapFx = h => ({ animation: normalizeFx(h.trap?.animation), sound: normalizeFx(h.trap?.sound), onTrap: normalizeOnTrap(h.trap?.onTrap),
  noImage: h.trap?.noImage === true });

/** A region's relays (0.17.0). */
export const relaysOf = region => (region?.behaviors ?? []).filter(b => b.type === TRAP_RELAY);

/** A scene's (active) traps. */
export function sceneTraps(scene) {
  const out = [];
  for ( const region of scene?.regions ?? [] ) {
    for ( const behavior of region.behaviors ) if ( (behavior.type === TRAP_ZONE) && !behavior.disabled ) out.push(behavior);
  }
  return out;
}
