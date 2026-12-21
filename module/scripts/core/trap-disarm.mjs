/**
 * Lot 3e (TRP-89, darsh-loot#18): how a trap is disarmed — a thieves' tools check (the default), or an Arcana check for a magical
 * trap. Same DC (`disarmDc`) and same failure setting either way. Pure: the roll itself is runtime/trap-roll.mjs.
 */

/** The disarm checks, by id, with their label (a `DLO.` key without its prefix, or a dnd5e key). */
export const DISARM_CHECKS = Object.freeze({ thief: "TrapZone.DisarmCheck.Thief", arc: "DND5E.SkillArc" });

/** A trap's disarm check; anything else than `arc` (absent on every trap made before lot 3e) is thieves' tools. */
export const disarmCheckOf = trap => (trap?.disarmCheck === "arc") ? "arc" : "thief";

/** The choices of a schema field: full i18n keys. */
export const disarmCheckChoices = () => Object.fromEntries(Object.entries(DISARM_CHECKS)
  .map(([id, label]) => [id, label.startsWith("DND5E.") ? label : `DLO.${label}`]));
