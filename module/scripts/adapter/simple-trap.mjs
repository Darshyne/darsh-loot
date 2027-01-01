/**
 * TRP-117: the actor of a simple trap (core/simple-trap.mjs) in this world — the lists its form offers, read from dnd5e, and the actor
 * itself: an NPC of creature type « Trap » in the trap actors' folder, marked `flags.darsh-loot.simpleTrap`, with no right for players.
 */
import { MODULE_ID } from "../shared.mjs";
import { simpleItem } from "../core/simple-trap.mjs";
import { summaryLines } from "../core/trap-creator-text.mjs";
import { isVideo } from "../core/trap-images.mjs";
import { bodySystem } from "../core/trap-body.mjs";
import { trapFolder } from "./trap-actor.mjs";

/** The image of a trap that was given none (Foundry's own, transparent). */
export const TRAP_IMG = "icons/svg/trap.svg";

/** dnd5e's abilities, damage types and conditions, by id, as the GM's client names them. */
export function simpleLists() {
  const { abilities, damageTypes, conditionTypes } = CONFIG.DND5E;
  const labels = (list, key) => Object.fromEntries(Object.entries(list).map(([id, c]) => [id, game.i18n.localize(c[key])]));
  // Conditions only: not dnd5e's other statuses (`pseudo`: burning, falling…).
  const conditions = Object.fromEntries(Object.entries(conditionTypes).filter(([, c]) => !c.pseudo));
  return { abilities: labels(abilities, "label"), types: labels(damageTypes, "label"), conditions: labels(conditions, "name") };
}

/** The ids of these lists, as the form's checks want them. */
export const simpleIds = lists => Object.fromEntries(Object.entries(lists).map(([k, list]) => [k, Object.keys(list)]));

/** Does this condition go by levels (Exhaustion)? The Core adds one to the creature's own, up to the last, each time the effect lands. */
export const byLevels = id => Number.isFinite(CONFIG.DND5E.conditionTypes[id]?.levels);

/** A condition as dnd5e names and draws it, or null. */
export const conditionOf = id => {
  const c = CONFIG.DND5E.conditionTypes[id];
  return c ? { label: game.i18n.localize(c.name), img: c.img } : null;
};

/**
 * Makes the actor of a simple trap.
 * @param {object} values   checked (`simpleProblems`)
 * @param {string} name
 * @param {{ trap?: object|null, flags?: object, img?: string, folder?: string|null }} [given]  `trap`: what its tokens are born with (DCs…);
 *   `flags`: more of this module's; `folder`: an actors' folder of the GM's choice, else « DAS · Traps »; `biography`: its text (TRP-209)
 * @returns {Promise<Actor>}
 */
export async function createSimpleTrap(values, name, { trap=null, flags={}, img=TRAP_IMG, folder=null, biography="" }={}) {
  const into = folder ?? (await trapFolder())?.id ?? null;
  const id = foundry.utils.randomID, still = isVideo(img) ? TRAP_IMG : img;   // only a token may be a video
  return Actor.implementation.create({
    name, type: "npc", img: still, folder: into,
    system: { ...bodySystem(values), details: { type: { value: "custom", custom: "Trap" }, ...(biography ? { biography: { value: biography } } : {}) } },
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    items: [simpleItem(values, { name, img: still, activity: id(), effect: id(), condition: conditionOf(values.condition) })],
    prototypeToken: { name, texture: { src: img }, ...(trap ? { flags: { [MODULE_ID]: { trap } } } : {}) },
    flags: { [MODULE_ID]: { simpleTrap: true, ...(biography ? { trapSummary: summaryLines(biography) } : {}), ...flags } }
  });
}
