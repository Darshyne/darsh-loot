/**
 * A trap can be disarmed with a tool (thieves' tools by default) or a skill.
 * Same DC (`disarmDc`) and same failure setting either way. Pure: the roll itself is runtime/trap-roll.mjs.
 */

import { hiddenSkills, isHiddenSkill } from "./hidden.mjs";

let readTools = () => ({});
let toolLabel = id => id;

export function configureDisarmTools(read, label) {
  readTools = read;
  toolLabel = label;
}

export const isDisarmTool = id => (id === "thief") || Object.hasOwn(readTools(), id);
export const isDisarmCheck = value => isDisarmTool(value) || isHiddenSkill(value);

export function disarmToolChoices() {
  const tools = { thief: "DLO.TrapZone.DisarmCheck.Thief" };
  for ( const [id, tool] of Object.entries(readTools()) ) {
    if ( id === "thief" ) continue;
    const label = toolLabel(id);
    tools[id] = label && (label !== id) ? label : tool.label ?? id;
  }
  return tools;
}

/** The choices of a schema field: labels or full i18n keys. */
export const disarmCheckChoices = () => ({ ...disarmToolChoices(), ...hiddenSkills() });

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
