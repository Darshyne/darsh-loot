/**
 * TRP-209: the explanatory text of a trap actor, in its biography — a summary the module writes (one list, known by its class), then the
 * GM's own words. Pure: HTML strings in and out. Only the first is ever rewritten; no DC is read back from either (core/traps.mjs reads
 * the items).
 */
export const SUMMARY_CLASS = "dlo-trap-summary";

const OPENS = new RegExp(`<ul\\b[^>]*\\bclass="[^"]*\\b${SUMMARY_CLASS}\\b[^"]*"[^>]*>`, "i");

/** Where the list opened at this place ends (a list may hold others), or the end of the text. */
function listEnd(html, from) {
  let depth = 0;
  for ( const tag of html.slice(from).matchAll(/<(\/?)ul\b[^>]*>/gi) ) {
    depth += tag[1] ? -1 : 1;
    if ( !depth ) return from + tag.index + tag[0].length;
  }
  return html.length;
}

/** Nothing but empty paragraphs is no text. */
export const tidyWords = html => (/^(?:\s|&nbsp;|<\/?p\b[^>]*>|<br\s*\/?>)*$/i.test(html ?? "") ? "" : html.trim());

/** A biography in its two parts: is there a summary of ours (`summary`), and the GM's own `words`. A list the GM cut in two goes whole. */
export function readText(html) {
  let words = String(html ?? ""), summary = false;
  for ( let found = OPENS.exec(words); found; found = OPENS.exec(words) ) {
    summary = true;
    words = words.slice(0, found.index) + words.slice(listEnd(words, found.index));
  }
  return { summary, words: tidyWords(words) };
}

/** The summary's list. `lines`: HTML, already escaped. */
export const summaryList = lines => `<ul class="${SUMMARY_CLASS}">${lines.map(line => `<li>${line}</li>`).join("")}</ul>`;
