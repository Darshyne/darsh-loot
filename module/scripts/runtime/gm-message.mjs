/**
 * A private message to a GM about a deleted trap, kept in the chat because it has buttons. Every client receives a whisper: what is
 * stored is one bare sentence and the ids the buttons need. The names and the buttons are written by the GM's own client each time it
 * shows the message (`fillMessage`), from hooks registered at "init": Foundry draws the chat before "ready".
 */
import { MODULE_ID, loc } from "../shared.mjs";

/** The flag keys of the two messages, and the ones they had before 0.28.0, still read. */
export const KEPT = "keptCopy";
export const DELETED = "deletion";
const FORMER = { [KEPT]: "trapCopy", [DELETED]: "trapRestore" };
export const messageInfo = (message, key) => message.getFlag?.(MODULE_ID, key) ?? message.getFlag?.(MODULE_ID, FORMER[key]);

/** What every client receives: neither a name nor that it was a trap. */
export const bareContent = () => `<p>${foundry.utils.escapeHTML(loc("TrapDelete.MessageBare"))}</p>`;

/** To this GM alone. `flags`: this module's flags on the message, ids only, under a key that does not say « trap » (`KEPT`, `DELETED`). */
export const sendBare = flags => ChatMessage.implementation.create({
  whisper: [game.user.id], speaker: { alias: loc("TrapDelete.Speaker") }, flags: { [MODULE_ID]: flags }, content: bareContent()
});

/**
 * On the client of the GM it is for.
 * @param {HTMLElement} html    The message as drawn.
 * @param {string} button       The selector of its buttons.
 * @param {string|null} text    The details, HTML; null when they are lost: the bare sentence stays.
 * @param {string} below        The buttons, or why there are none any more, HTML.
 */
export function fillMessage(html, button, text, below) {
  if ( html.querySelector(button) ) return;   // written by an earlier version, with everything in it
  const box = html.querySelector(".message-content");
  if ( box ) box.innerHTML = `${text ? `<p>${text}</p>` : box.innerHTML}${below}`;
}

/** In place of buttons that would do nothing. */
export const noButton = why => `<p class="hint">${foundry.utils.escapeHTML(why)}</p>`;
