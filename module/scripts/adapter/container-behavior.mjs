/**
 * « Conteneur » region behaviour (SPEC §3.2): `darsh-loot.container`, declared in module.json
 * (`documentTypes.RegionBehavior.container`). It reacts to no region event: the click is read by
 * runtime/pointer.mjs (region behaviours receive no click, and the region layer is never active for a player —
 * same finding as tile-companions).
 *
 * The contents live in a dnd5e **Group** actor (native inventory and purse, the GM drags objects into it from its
 * sheet), created by the GM when the behaviour is created, filed in the « Butin — conteneurs » folder, « Limité »
 * ownership for everyone: players thus receive its objects and its updates.
 */
import { MODULE_ID } from "../shared.mjs";
import { hiddenField, behaviorConcealed } from "./hidden.mjs";
import { trapField } from "./trap-behavior.mjs";

export const CONTAINER_TYPE = `${MODULE_ID}.container`;

const fields = foundry.data.fields;

/** The sound sets of the core doors (`CONFIG.Wall.doorSounds`), plus « aucun ». */
const soundChoices = () => ({ "": "DLO.ContainerBehavior.Sound.None",
  ...Object.fromEntries(Object.entries(CONFIG.Wall.doorSounds ?? {}).map(([k, v]) => [k, v.label])) });

/** A container's sound set (`{ open, close, lock, unlock, test }`), or null if it has none. */
export const containerSounds = behavior => CONFIG.Wall.doorSounds?.[behavior?.system?.sound] ?? null;

export class ContainerBehaviorType extends foundry.data.regionBehaviors.RegionBehaviorType {
  static LOCALIZATION_PREFIXES = ["DLO.ContainerBehavior", "DLO.Hidden", "DLO.TrappedTrap"];

  static defineSchema() {
    return {
      label: new fields.StringField({ required: true, blank: true, initial: "" }),
      actor: new fields.DocumentUUIDField({ type: "Actor", nullable: true, initial: null }),
      table: new fields.DocumentUUIDField({ type: "RollTable", nullable: true, initial: null }),
      draws: new fields.NumberField({ required: true, integer: true, min: 0, max: 20, initial: 1 }),
      hoard: new fields.StringField({ required: true, blank: true, initial: "",
        choices: { "": "DLO.ContainerBehavior.Hoard.None", 0: "DLO.ContainerBehavior.Hoard.B0",
          5: "DLO.ContainerBehavior.Hoard.B5", 11: "DLO.ContainerBehavior.Hoard.B11", 17: "DLO.ContainerBehavior.Hoard.B17" } }),
      theme: new fields.StringField({ required: true, blank: false, initial: "any",
        choices: { any: "DND5E.Treasure.Categories.Any", arcana: "DND5E.Treasure.Categories.Arcana",
          armaments: "DND5E.Treasure.Categories.Armaments", implements: "DND5E.Treasure.Categories.Implements",
          relics: "DND5E.Treasure.Categories.Relics" } }),
      rolled: new fields.BooleanField({ initial: false }),
      locked: new fields.BooleanField({ initial: false }),
      dc: new fields.NumberField({ required: true, integer: true, min: 1, max: 40, initial: 15 }),
      key: new fields.StringField({ required: true, blank: true, initial: "" }),
      // 2026-10-28 (user request): the chest's sounds, taken from those of the core doors (open, lock); empty: none.
      sound: new fields.StringField({ required: true, blank: true, initial: "woodBasic", choices: soundChoices }),
      // Owner of the contents (a person, a house): what is taken from it is marked stolen (SPEC §3.3).
      owner: new fields.StringField({ required: true, blank: true, initial: "" }),
      // Players' deposit (2026-12-06): players may put their own items and coins in, when the world setting `playerDeposit` is
      // « marked » (core/deposit.mjs) — a stash, a vault.
      deposit: new fields.BooleanField({ initial: false }),
      // « cachée » option (SPEC §3.12): a hiding place.
      hidden: hiddenField(),
      // Trapped chest (0.16.0): on opening and / or on a failed lockpick.
      trap: trapField()
    };
  }

  static events = {};

  /** Name shown to the player: the label, otherwise the region's name. */
  get displayName() {
    return this.label || this.region?.name || "";
  }
}

export function registerContainerBehavior() {
  CONFIG.RegionBehavior.dataModels[CONTAINER_TYPE] = ContainerBehaviorType;
  CONFIG.RegionBehavior.typeIcons[CONTAINER_TYPE] = "fa-solid fa-treasure-chest";
}

/** The active containers of a scene, visible to the user (a hiding place not found yet: GM only). */
export function sceneContainers(scene) {
  const out = [];
  if ( !scene ) return out;
  for ( const region of scene.regions ) {
    if ( region.hidden && !game.user.isGM ) continue;
    for ( const behavior of region.behaviors ) {
      if ( (behavior.type !== CONTAINER_TYPE) || behavior.disabled ) continue;
      if ( !game.user.isGM && behaviorConcealed(behavior) ) continue;
      out.push(behavior);
    }
  }
  return out;
}
