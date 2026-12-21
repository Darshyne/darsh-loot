/**
 * Lot 4d (TRP-43, TRP-94): what a trap file says about the trap actor and about file paths. Pure.
 *
 * The trap actor **never** travels in a file (owner, 2026-12-21, « Route 1 »: TRP-94 reversed). An imported actor's `system` cannot be
 * allow-listed — every installed module may read and evaluate its own fields there — so a file only names the actor: a link to the
 * compendium it lives in or came from (relinked on import when that compendium is here), else its name as plain text.
 *
 * Premium: any package but `world`, `dnd5e` (its SRD content) and this module counts as premium — a module that is not installed
 * here is premium too. A file never holds a path into a premium package's files.
 */
export const FREE_PACKAGES = Object.freeze(["world", "dnd5e", "darsh-loot"]);

/** Is this package premium (anything not known to be free)? */
export const isPremium = id => !FREE_PACKAGES.includes(id);

/** The longest actor name a file carries. */
export const NAME_MAX = 120;

/** The package of a compendium UUID (`Compendium.<package>.<pack>.…`), or null. */
export function packageOf(uuid) {
  const m = (typeof uuid === "string") ? /^Compendium\.([^.]+)\.[^.]+\.Actor\.[^.]+$/.exec(uuid) : null;
  return m ? m[1] : null;
}

/** Every source an actor records: compendium source, duplicate source, the old `flags.core.sourceId`. */
export const sourcesOf = data => [data?._stats?.compendiumSource, data?._stats?.duplicateSource, data?.flags?.core?.sourceId]
  .filter(s => typeof s === "string" && s);

/**
 * The compendium actor a trap actor can be linked to in another world: itself when it lives in a compendium, else the first source it
 * recorded. A world compendium (`Compendium.world.…`) exists in this world only: no link.
 * @param {string} uuid        the actor's UUID
 * @param {string[]} sources   its recorded sources (`sourcesOf`)
 * @returns {{ uuid: string, module: string }|null}
 */
export function compendiumLink(uuid, sources=[]) {
  for ( const candidate of [uuid, ...sources] ) {
    const pkg = packageOf(candidate);
    if ( pkg && (pkg !== "world") ) return { uuid: candidate, module: pkg };
  }
  return null;
}

/** An actor name as a file may carry it: plain text, trimmed, at most NAME_MAX characters ("" if not a string). */
export const actorName = v => (typeof v === "string") ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, NAME_MAX) : "";

/**
 * A path a file may hold for an image or a sound: a local path of this Foundry, no URL (no scheme, no `//`), no `..`, nothing over 500
 * characters. An external URL would be fetched by every client (a beacon); `..` leaves the data folder. No whitespace at either end
 * (Unicode included): the readers trim a path (core/trap-fx.mjs, core/handout.mjs), so " https://…" would become a URL after the check.
 */
export function localPath(v) {
  if ( (typeof v !== "string") || (v.length > 500) || /[\u0000-\u001f\u007f]/.test(v) || (v !== v.trim()) ) return false;
  if ( /^[a-z][a-z0-9+.-]*:/i.test(v) || /^[/\\]{2}/.test(v) ) return false;
  return !v.split(/[/\\]/).includes("..");
}

/**
 * Text from a file made inert for Foundry's and dnd5e's enrichers, which run when a chat message or a journal renders: `@Word[` and
 * `&Word[` (a document link — a Macro runs on click, under the clicker's rights — or a reference) and `[[` (an inline roll) get a
 * zero-width space, so they read as typed but are never enriched.
 */
export const inertText = v => String(v).replace(/([@&])(?=[A-Za-z]+\[)/g, "$1\u200B").replace(/\[\[/g, "[\u200B[");

/** The largest trap file read (characters, or bytes before reading): a trap's settings take a few kilobytes. */
export const MAX_FILE = 1_000_000;

const PATH = /(?:\/)?modules\/([^/"'\s)<>]+)\/[^"'\s)<>]*/g;

/** A string without any reference to a premium module's files (a whole path emptied; an `<img>` or a path inside HTML removed). */
export function stripPremiumText(value) {
  if ( typeof value !== "string" || !value.includes("modules/") ) return value;
  let out = value.replace(/<img\b[^>]*>/gi, tag => {
    for ( const m of tag.matchAll(PATH) ) if ( isPremium(m[1]) ) return "";
    return tag;
  });
  out = out.replace(PATH, (whole, id) => isPremium(id) ? "" : whole);
  return out;
}
