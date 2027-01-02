/**
 * Lot 3e (TRP-89, darsh-loot#18): how a trap is disarmed — a thieves' tools check (the default), or a skill check.
 * Same DC (`disarmDc`) and same failure setting either way. Pure: the roll itself is runtime/trap-roll.mjs.
 */

import { hiddenSkills, isHiddenSkill } from "./hidden.mjs";

/** The choices of a schema field: labels or full i18n keys. */
export const disarmCheckChoices = () => ({ thief: "DLO.TrapZone.DisarmCheck.Thief", ...hiddenSkills() });

export const isDisarmCheck = value => (value === "thief") || isHiddenSkill(value);

/** A trap's disarm check; absent or invalid checks use thieves' tools. */
export const disarmCheckOf = trap => (isDisarmCheck(trap?.disarmCheck)) ? trap.disarmCheck : "thief";

/**
 * TRP-170, TRP-176: a trap with no DC to disarm it — emptied by the GM (null), or the 1 written when its sheet gives no check
 * (core/traps.mjs `trapChecks`). The window shows both empty, and disarming succeeds whatever the roll.
 */
const NO_CHECK_DC = 1;
export const hasDisarmDc = trap => Number(trap?.disarmDc) > NO_CHECK_DC;

/** Does this roll disarm the trap? */
export const disarmSucceeds = (trap, total) => !hasDisarmDc(trap) || (Number(total) >= trap.disarmDc);
