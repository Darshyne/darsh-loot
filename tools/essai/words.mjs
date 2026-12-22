/**
 * The module's own French sentences, read from module/lang/fr.json by their key (without « DLO. »), so that the protocol, the macro and the bench
 * plays quote what the screen shows, whatever is reworded. Node only: bundle.mjs and protocol.mjs fill the steps before they leave this folder.
 * In a step: `{{Window.Title|name=Coffre ancien}}`; a value that starts with `@` is itself a key.
 */
import { readFileSync } from "node:fs";

const DLO = JSON.parse(readFileSync(new URL("../../module/lang/fr.json", import.meta.url), "utf8")).DLO;
const plain = html => html.replace(/<[^>]+>/g, "");

function raw(key) {
  const text = key.split(".").reduce((at, part) => at?.[part], DLO);
  if ( typeof text !== "string" ) throw new Error(`no French text DLO.${key}: renamed or removed in module/lang/fr.json?`);
  return plain(text);
}

/** The sentence, its `{blanks}` filled. A blank left empty is an error. */
export function word(key, data={}) {
  return raw(key).replace(/\{(\w+)\}/g, (_, blank) => {
    const value = data[blank];
    if ( value === undefined ) throw new Error(`DLO.${key}: nothing for {${blank}}`);
    return String(value).startsWith("@") ? word(value.slice(1)) : String(value);
  });
}

/** Its longest piece without a blank, where the name in it is not known beforehand. */
export const part = key => raw(key).split(/\{\w+\}/).reduce((a, b) => b.length > a.length ? b : a).trim();

const QUOTE = /\{\{([A-Z]\w*(?:\.\w+)*)((?:\|\w+=[^|{}]*)*)\}\}/g;
/** Every `{{Key|name=…}}` of a text replaced by its sentence. `escape`: when the text is source code. */
export const fill = (text, escape=s => s) => text.replace(QUOTE, (_, key, data) => escape(word(key, Object.fromEntries(data.split("|").slice(1).map(p => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)])))));

/** Written inside a "…" or a `…` of the macro's source. */
export const inSource = s => JSON.stringify(s).slice(1, -1).replace(/`|\$\{/g, "\\$&");
