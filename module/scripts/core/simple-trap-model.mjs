/**
 * TRP-168: the ready-made « Simple trap » a GM without premium content drops on the scene. Pure: what it starts with, and the name of
 * the new trap each drop makes.
 */
import { emptySimple } from "./simple-trap.mjs";

/** What it does: a Dexterity save, DC 12, 1d10 piercing, half on a success — a mild trap for a first-level party. */
export const MODEL_VALUES = Object.freeze({ ...emptySimple(), kind: "save", ability: "dex", dc: "12", half: true, formula: "1d10", type: "piercing" });

/** How it is found and disarmed, on the prototype token (`flags.darsh-loot.trap`): each token and each object it traps starts with it. */
export const modelTrap = () => ({ enabled: true, disarmDc: 12, hidden: { enabled: true, skill: "prc", dc: 12 } });

/** « Simple trap 2 », 3…: the first number no actor bears yet. */
export function nextName(base, names) {
  const taken = new Set(names);
  let n = 2;
  while ( taken.has(`${base} ${n}`) ) n++;
  return `${base} ${n}`;
}

/**
 * A duplicate made with the core's « Duplicate », or a copy made in the « Create a trap » window (`ownTrap`, TRP-208): a kind of trap of its own (TRP-168). It keeps the flags of the actor it was copied from,
 * which say « the one copy of this compendium trap », « the carrier of this item », « the model »: none of that is true of it.
 */
export const isDuplicate = actor => String(actor?._stats?.duplicateSource ?? "").startsWith("Actor.") || (actor?.flags?.["darsh-loot"]?.ownTrap === true);
