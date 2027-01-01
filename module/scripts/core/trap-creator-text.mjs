/**
 * TRP-209: the explanatory text of a trap actor, in its biography — a summary the module writes (one list, known by its class), then the
 * GM's own words. Pure: HTML strings in and out. Only the lines the module wrote are ever replaced: a note typed inside the list, on the
 * actor's sheet, is the GM's and joins their words. No DC is read back from either (core/traps.mjs reads the items).
 */
export const SUMMARY_CLASS = "dlo-trap-summary";

const OPENS = new RegExp(`<ul\\b[^>]*\\bclass="[^"]*\\b${SUMMARY_CLASS}\\b[^"]*"[^>]*>`, "i");
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#039;": "'", "&#x27;": "'", "&nbsp;": "" };
/** What an editor may put around a line of ours, or the GM to set it off; anything else is theirs. */
const TRIMMINGS = /^<\/?(?:p|strong|b|em|i|u|span|br)\b/i;

const decoded = token => (ENTITIES[token] ?? token).replace(/\s/g, "");
/** The text alone, without its spaces: an editor writes the same line otherwise. */
const plain = html => html.replace(/<[^>]*>/g, "").replace(/&[#\w]+;/g, decoded).replace(/\s/g, "");
const hollow = html => !plain(html) && !(html.match(/<[^>]*>/g) ?? []).some(tag => !TRIMMINGS.test(tag));

/** What stands in the list opened just before this place: each of its lines, whatever is between them, and where it ends. A list never closed ends with the text. */
function listAt(html, from) {
  const parts = [];
  let depth = 0, start = from;
  for ( const tag of html.slice(from).matchAll(/<(\/?)(ul|ol|li)\b[^>]*>/gi) ) {
    const at = from + tag.index, line = tag[2].toLowerCase() === "li";
    if ( !line && !tag[1] ) depth += 1;
    else if ( !line && depth ) depth -= 1;
    else if ( !depth ) {
      parts.push(html.slice(start, at));
      start = at + tag[0].length;
      if ( !line ) return { parts, end: start };
    }
  }
  return { parts: [...parts, html.slice(start)], end: html.length };
}

/** What follows this line of ours at the head of a text, the tags still open there opened again; null when the text does not start with it. */
function after(html, line) {
  const open = [];
  let read = 0;
  for ( const { 0: token, index } of html.matchAll(/<[^>]*>|&[#\w]+;|[^]/gu) ) {
    if ( token.startsWith("<") && (token.length > 1) ) {
      if ( !TRIMMINGS.test(token) ) return null;
      if ( token.startsWith("</") ) open.pop();
      else if ( !/^<br/i.test(token) ) open.push(token);
      continue;
    }
    const text = decoded(token);
    if ( !line.startsWith(text, read) ) return null;
    read += text.length;
    if ( read < line.length ) continue;
    const rest = html.slice(index + token.length);
    return (/\d$/.test(line) && /^\d/.test(rest)) ? null : open.join("") + rest;   // « DC 12 » made « DC 120 »: another line
  }
  return null;
}

/** What the GM wrote in one line of the list, as text of its own; empty for a line of ours. */
function added(html, ours) {
  let rest = html;
  for ( let cut = html; cut !== undefined; ) {
    rest = cut;
    [cut] = ours.map(line => after(rest, line)).filter(r => r !== null).sort((a, b) => a.length - b.length);
  }
  if ( hollow(rest) ) return "";
  rest = rest.trim().replace(/^(?:<p\b[^>]*>\s*<\/p>\s*)+/i, "").replace(/^(<p\b[^>]*>)\s+/i, "$1");
  return /^<(?:p|ul|ol|h\d|table|div|blockquote|section|figure|hr|pre)\b/i.test(rest) ? rest : `<p>${rest}</p>`;
}

/** Nothing but empty paragraphs is no text. */
export const tidyWords = html => (/^(?:\s|&nbsp;|<\/?p\b[^>]*>|<br\s*\/?>)*$/i.test(html ?? "") ? "" : html.trim());

/**
 * A biography in its two parts: is there a summary of ours (`summary`), and the GM's own `words`, those typed inside the list included.
 * @param {string} html
 * @param {string[]} [ours]   the lines the module wrote (`summaryLines`, kept on the actor); any other line is the GM's
 */
export function readText(html, ours=[]) {
  const lines = ours.filter(Boolean);
  let words = String(html ?? ""), summary = false;
  for ( let found = OPENS.exec(words); found; found = OPENS.exec(words) ) {
    summary = true;
    const { parts, end } = listAt(words, found.index + found[0].length);
    words = words.slice(0, found.index) + parts.map(part => added(part, lines)).join("") + words.slice(end);
  }
  return { summary, words: tidyWords(words) };
}

/** The lines of a text's summary, as they are kept on the actor. */
export function summaryLines(html) {
  const found = OPENS.exec(html ?? "");
  return found ? listAt(html, found.index + found[0].length).parts.map(plain).filter(Boolean) : [];
}

/** Do these two biographies say the same? An editor writes the same text otherwise, and the GM may have moved the summary. */
export function sameText(a, b, ours) {
  const [x, y] = [a, b].map(html => summaryLines(html).join("\n"));
  return (x === y) && (readText(a, ours).words === readText(b, summaryLines(b)).words);
}

/** The summary's list. `lines`: HTML, already escaped. */
export const summaryList = lines => `<ul class="${SUMMARY_CLASS}">${lines.map(line => `<li>${line}</li>`).join("")}</ul>`;
