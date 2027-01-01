/**
 * Lot 3e (TRP-89, darsh-loot#18): how a trap is disarmed — a thieves' tools check (the default), or an Arcana check for a magical
 * trap. Same DC (`disarmDc`) and same failure setting either way. Pure: the roll itself is runtime/trap-roll.mjs.
 */

/** The disarm checks, by id, with their label (a `DLO.` key without its prefix, or a dnd5e key). */
export const DISARM_CHECKS = Object.freeze({ thief: "TrapZone.DisarmCheck.Thief", arc: "DND5E.SkillArc" });

/** A trap's disarm check; anything else than `arc` (absent on every trap made before lot 3e) is thieves' tools. */
export const disarmCheckOf = trap => (trap?.disarmCheck === "arc") ? "arc" : "thief";

/**
 * TRP-170, TRP-176: a trap with no DC to disarm it — emptied by the GM (null), or the 1 written when its sheet gives no check
 * (core/traps.mjs `trapChecks`). The window shows both empty, and disarming succeeds whatever the roll.
 */
const NO_CHECK_DC = 1;
export const hasDisarmDc = trap => Number(trap?.disarmDc) > NO_CHECK_DC;

/** Does this roll disarm the trap? */
export const disarmSucceeds = (trap, total) => !hasDisarmDc(trap) || (Number(total) >= trap.disarmDc);

/** The choices of a schema field: full i18n keys. */
export const disarmCheckChoices = () => Object.fromEntries(Object.entries(DISARM_CHECKS)
  .map(([id, label]) => [id, label.startsWith("DND5E.") ? label : `DLO.${label}`]));
