/**
 * 3D dice — Dice So Nice, Dicer… (DAS rule, 2026-10-27): a result that follows a roll appears only once the 3D dice have stopped. Same rule as the
 * engine (`waitForDice`, dnd5e-combat runtime/shared.mjs): bounded wait — `waitFor3DAnimationByMessageID` only returns on the
 * message's `diceSoNiceRollComplete` hook, which never comes if rendering is suspended (window in the background).
 */

import { log } from "../shared.mjs";

export const DICE_WAIT_MAX_MS = 8000;

/**
 * #286 (dnd5e-combat): 3D dice come from whatever module provides Dice So Nice's API (`game.dice3d`): Dice So Nice, Dicer… Recognised
 * by the function, not by the module id — Dicer cannot run beside Dice So Nice, so a `dice-so-nice` check never waited for it.
 */
const dice3d = () => globalThis.game?.dice3d;

/** This client's roll messages created since `known` (set of ids taken before the roll): the last one, or null. */
export function newRollMessage(known) {
  return game.messages.contents.findLast(m => !known.has(m.id) && m.isAuthor && m.rolls?.length) ?? null;
}

/** Waits for the end of this message's 3D dice animation (nothing without 3D dice, nor with a hidden window; at most `maxMs`). */
export async function waitForDice(message, maxMs=DICE_WAIT_MAX_MS) {
  if ( !message || !dice3d()?.waitFor3DAnimationByMessageID ) return;
  if ( document.hidden ) return log.info("3D dice: continuing without waiting (window in the background)");
  const pending = dice3d().waitFor3DAnimationByMessageID(message.id);
  if ( !pending ) return;
  const late = await Promise.race([pending.then(() => false), new Promise(resolve => setTimeout(() => resolve(true), maxMs))]);
  if ( late ) log.info(`3D dice: continuing without waiting (over ${maxMs} ms)`);
}

/**
 * 0.21.0 (issue #5): a secret roll without a chat message (the core shows players that a hidden roll happened: « X lance des dés
 * en privé » would give a theft away). The 3D dice roll on this client only (`showForRoll`, without synchronising), at most `maxMs`.
 */
export async function showDiceLocally(roll, maxMs=DICE_WAIT_MAX_MS) {
  if ( !roll || !dice3d()?.showForRoll ) return;
  if ( document.hidden ) return log.info("3D dice: continuing without waiting (window in the background)");
  const shown = Promise.resolve(dice3d().showForRoll(roll, game.user, false)).catch(() => {});
  const late = await Promise.race([shown.then(() => false), new Promise(resolve => setTimeout(() => resolve(true), maxMs))]);
  if ( late ) log.info(`3D dice: continuing without waiting (over ${maxMs} ms)`);
}
