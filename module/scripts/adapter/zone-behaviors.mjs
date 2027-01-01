/**
 * "DAS · …" interactive areas (SPEC §3.12), taken from `coc7-dialogues`: Macro on click, To a scene, Open a
 * document. Like the Container, they react to no region event: the click is read by
 * runtime/pointer.mjs, and what it does by runtime/zones.mjs.
 *
 * ⚠️ No field named `scene`, `region` or `behavior`: the base class has getters with those names that would hide it
 * (seen in `coc7-dialogues` 0.9.2: `system.scene` returned the current scene).
 */
import { MODULE_ID } from "../shared.mjs";
import { hiddenField, behaviorConcealed } from "./hidden.mjs";
import { ACTIVATIONS, MECHANISM_MODES, ACTION_TYPES } from "../core/mechanisms.mjs";
import { SIZES } from "../core/traps.mjs";

export const MACRO_ZONE = `${MODULE_ID}.macro`;
export const SCENE_ZONE = `${MODULE_ID}.scene`;
export const DOCUMENT_ZONE = `${MODULE_ID}.document`;
/** Step 13 (SPEC §3.13): a lever, a button, a plate, and its actions. */
export const MECHANISM_ZONE = `${MODULE_ID}.mechanism`;
export const ZONE_TYPES = [MACRO_ZONE, SCENE_ZONE, DOCUMENT_ZONE, MECHANISM_ZONE];

const fields = foundry.data.fields;

/** Common fields: a name, and the reach required or not (a map exit, a lever: yes; a poster read from afar: no). */
const commonFields = () => ({
  label: new fields.StringField({ required: true, blank: true, initial: "" }),
  reach: new fields.BooleanField({ initial: true }),
  // « cachée » option (SPEC §3.12): a secret lever, a passage, an inscription.
  hidden: hiddenField()
});

class ZoneBehaviorType extends foundry.data.regionBehaviors.RegionBehaviorType {
  static events = {};

  /** The targeted document, if it is known to this client (a player does not receive a journal without permission). */
  get target() { return null; }

  /** Name shown: the label, otherwise the name of the targeted document, otherwise that of the region. */
  get displayName() {
    return this.label || this.target?.name || this.region?.name || "";
  }
}

export class MacroZoneType extends ZoneBehaviorType {
  static LOCALIZATION_PREFIXES = ["DLO.Zone", "DLO.Hidden", "DLO.MacroZone"];

  static defineSchema() {
    return {
      ...commonFields(),
      macro: new fields.DocumentUUIDField({ type: "Macro", nullable: true, initial: null })
    };
  }

  get target() { return this.macro ? fromUuidSync(this.macro, { strict: false }) : null; }
}

export class SceneZoneType extends ZoneBehaviorType {
  static LOCALIZATION_PREFIXES = ["DLO.Zone", "DLO.Hidden", "DLO.SceneZone"];

  static defineSchema() {
    return {
      ...commonFields(),
      targetScene: new fields.DocumentUUIDField({ type: "Scene", nullable: true, initial: null }),
      // GM only: activate the scene for the whole table instead of viewing it alone.
      activateForAll: new fields.BooleanField({ initial: false })
    };
  }

  get target() { return this.targetScene ? fromUuidSync(this.targetScene, { strict: false }) : null; }
}

export class DocumentZoneType extends ZoneBehaviorType {
  static LOCALIZATION_PREFIXES = ["DLO.Zone", "DLO.Hidden", "DLO.DocumentZone"];

  static defineSchema() {
    return {
      ...commonFields(),
      // A journal or one of its pages: checked on click (no single `type` here).
      document: new fields.DocumentUUIDField({ nullable: true, initial: null }),
      // The active GM grants Observer to whoever clicks if they have no right to read.
      grant: new fields.BooleanField({ initial: true })
    };
  }

  get target() { return this.document ? fromUuidSync(this.document, { strict: false }) : null; }
}

/**
 * « DAS · Mécanisme » (step 13, SPEC §3.13): a lever, a button or a plate. It goes off on click (an area like the others: cursor,
 * reach, « cachée » option, highlight), on a token's entry (a plate), or both; its actions are done by the active GM
 * (runtime/mechanisms.mjs): door, light, tile, sound, trap, macro. Toggling, it has two positions, and the tile that shows it can
 * change image with them. The actions are a list, set in its window (apps/mechanism-config.mjs).
 */
export class MechanismZoneType extends ZoneBehaviorType {
  static LOCALIZATION_PREFIXES = ["DLO.Zone", "DLO.Hidden", "DLO.MechanismZone"];

  static defineSchema() {
    const choices = (list, prefix) => Object.fromEntries(list.map(k => [k, `DLO.MechanismZone.${prefix}.${k}`]));
    return {
      ...commonFields(),
      activation: new fields.StringField({ required: true, blank: false, initial: "click", choices: choices(ACTIVATIONS, "Activation") }),
      // The smallest creature that presses the plate (like a trap: a rat passes).
      minSize: new fields.StringField({ required: true, blank: false, initial: "sm",
        choices: () => Object.fromEntries(SIZES.map(k => [k, CONFIG.DND5E?.actorSizes?.[k]?.label ?? k])) }),
      mode: new fields.StringField({ required: true, blank: false, initial: "toggle", choices: choices(MECHANISM_MODES, "Mode") }),
      // The state: the lever's position (toggling), already used (once).
      active: new fields.BooleanField({ initial: false }),
      used: new fields.BooleanField({ initial: false }),
      // The tile that shows the lever, and its image in each position (empty: it does not change).
      tile: new fields.DocumentUUIDField({ type: "Tile", nullable: true, initial: null }),
      imageOff: new fields.FilePathField({ categories: ["IMAGE"], required: false, nullable: true, initial: null }),
      imageOn: new fields.FilePathField({ categories: ["IMAGE"], required: false, nullable: true, initial: null }),
      // The operating sound, heard by everyone (empty: the default lever sound).
      sound: new fields.FilePathField({ categories: ["AUDIO"], required: false, nullable: true, initial: null }),
      actions: new fields.ArrayField(new fields.SchemaField({
        type: new fields.StringField({ required: true, blank: false, initial: "door", choices: Object.fromEntries(ACTION_TYPES.map(k => [k, k])) }),
        target: new fields.StringField({ required: false, nullable: true, blank: true, initial: null }),
        mode: new fields.StringField({ required: true, blank: false, initial: "open" }),
        src: new fields.StringField({ required: false, blank: true, initial: "" }),
        volume: new fields.NumberField({ required: false, nullable: true, min: 0, max: 1, initial: 0.8 })
      }))
    };
  }

  /** Provided by runtime/mechanisms.mjs: `(behavior, event) => void`. */
  static onEnter = null;

  static async #onTokenMoveIn(event) {
    return MechanismZoneType.onEnter?.(this.parent, event);
  }

  static events = {
    [CONST.REGION_EVENTS.TOKEN_MOVE_IN]: this.#onTokenMoveIn
  };
}

const ICONS = {
  [MACRO_ZONE]: "fa-solid fa-hand-pointer",
  [SCENE_ZONE]: "fa-solid fa-door-open",
  [DOCUMENT_ZONE]: "fa-solid fa-scroll",
  [MECHANISM_ZONE]: "fa-solid fa-gears"
};

export function registerZoneBehaviors() {
  CONFIG.RegionBehavior.dataModels[MACRO_ZONE] = MacroZoneType;
  CONFIG.RegionBehavior.dataModels[SCENE_ZONE] = SceneZoneType;
  CONFIG.RegionBehavior.dataModels[DOCUMENT_ZONE] = DocumentZoneType;
  CONFIG.RegionBehavior.dataModels[MECHANISM_ZONE] = MechanismZoneType;
  for ( const [type, icon] of Object.entries(ICONS) ) CONFIG.RegionBehavior.typeIcons[type] = icon;
  // `typeHints` only exists in V14.
  const hints = CONFIG.RegionBehavior.typeHints;
  if ( hints ) {
    hints[MACRO_ZONE] = "DLO.MacroZone.Hint";
    hints[SCENE_ZONE] = "DLO.SceneZone.Hint";
    hints[DOCUMENT_ZONE] = "DLO.DocumentZone.Hint";
    hints[MECHANISM_ZONE] = "DLO.MechanismZone.Hint";
  }
}

/** A scene's active areas, visible to the user (hidden region, area not found yet: GM only). */
export function sceneZones(scene) {
  const out = [];
  if ( !scene ) return out;
  const types = new Set(ZONE_TYPES);
  for ( const region of scene.regions ) {
    if ( region.hidden && !game.user.isGM ) continue;
    for ( const behavior of region.behaviors ) {
      if ( !types.has(behavior.type) || behavior.disabled ) continue;
      if ( !game.user.isGM && behaviorConcealed(behavior) ) continue;
      out.push(behavior);
    }
  }
  return out;
}
