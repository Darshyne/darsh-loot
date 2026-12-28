/**
 * TRP-171: the chat card of a trap that goes off — whole for the GM, reduced for the players. One message for both: the usage message is
 * marked as it is made, and a player's client takes the secret parts out of the card before it enters the page (dnd5e's own hook,
 * `dnd5e.renderChatMessage`, comes before the insertion: they are never in the document, neither folded nor hidden by a style).
 *
 * A player keeps: the trap's public name (its real one once spotted, TRP-177), its image, the roll asked (its buttons), the attack and the damage (dnd5e folds their messages
 * into the card). Taken out: the description, the flavour, the activation, the properties, the activity's name, and the trap's own name
 * wherever it is written (TRP-119). It is what the page shows that is reduced: the message document itself still names its item, as
 * every dnd5e message does.
 */
import { MODULE_ID, loc } from "../shared.mjs";

const FLAG = "trapCard";
/** dnd5e 6.1 `templates/chat/parts/card-face.hbs`, and the sheet's description of an older card. */
const SECRET = [".card-description", ".card-flavor", ".card-header .subtitle", ".card-header .chevron", ".card-header .activity-icon", ".supplement",
  ".icon-row:has(> .fa-tag)", ".description.collapsible", ".message-sender .subtitle"].join(", ");
const ATTRIBUTES = ["alt", "title", "aria-label", "data-tooltip", "data-tooltip-text"];

/**
 * The usage message of a trap's activity, marked.
 * @param {object} message      the message configuration given to `activity.use`
 * @param {object} activity
 * @param {string|null} name    the name the players may read, null: « Trap », in the reader's language
 */
export function markTrapCard(message, activity, name) {
  const own = [...new Set([activity.actor?.name, activity.item?.name])].filter(Boolean);
  const flags = message.data?.flags ?? {};
  return { ...message, data: { ...message.data, flags: { ...flags, [MODULE_ID]: { ...flags[MODULE_ID], [FLAG]: { name, own } } } } };
}

/** Who reads a trap's card: dnd5e gives a usage message this client's message mode. The line of a trap that hits nobody takes the same. */
export const usageMessageMode = () => CONFIG.Dice.BasicRoll.getMessageMode();

/** The mark of a trap's card, or of a roll made from one (its attack, its damage); null for any other message. */
export const trapCardOf = message => message.getFlag(MODULE_ID, FLAG) ?? message.getOriginatingMessage?.()?.getFlag?.(MODULE_ID, FLAG) ?? null;

/** A letter or a digit that makes a word with its neighbour: not in the scripts written without spaces. */
const IN_WORD = "(?![\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}])[\\p{L}\\p{N}]";

/** This text without the trap's own names, as whole words: « Pit » is not cut out of « pitch ». One pass, the longest first: the name shown may hold one of them (TRP-177), and stays whole. */
export function withoutNames(text, own, name) {
  const names = [...new Set([...own, name])].filter(Boolean).sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return names.length ? text.replace(new RegExp(`(?<!${IN_WORD})(?:${names.join("|")})(?!${IN_WORD})`, "gu"), () => name) : text;
}

/** Takes out of a rendered message what a player must not read. */
export function reduceTrapCard(html, { name, own=[] }) {
  const shown = name || loc("PointTargets.Trap");
  html.querySelectorAll(SECRET).forEach(el => el.remove());
  for ( const header of html.querySelectorAll(".card-header") ) {
    header.classList.add("no-description");
    delete header.dataset.action;
    const icon = header.querySelector(".item-icon");
    if ( icon ) { delete icon.dataset.action; delete icon.dataset.uuid; }
    const title = header.querySelector(".title");
    if ( title ) title.textContent = shown;
  }
  const sender = html.querySelector(".message-sender .title") ?? html.querySelector(".message-sender");
  if ( sender && !sender.querySelector("img, .title") ) sender.textContent = shown;
  const walker = html.ownerDocument.createTreeWalker(html, NodeFilter.SHOW_TEXT);
  while ( walker.nextNode() ) {
    const node = walker.currentNode, text = withoutNames(node.data, own, shown);
    if ( text !== node.data ) node.data = text;
  }
  for ( const attribute of ATTRIBUTES ) for ( const el of html.querySelectorAll(`[${attribute}]`) ) {
    el.setAttribute(attribute, withoutNames(el.getAttribute(attribute), own, shown));
  }
}
