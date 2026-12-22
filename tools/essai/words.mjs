/**
 * The French sentences of Loot, and of the Core (`core:` before the key), read from their lang/fr.json by key (without « DLO. » and
 * « DND5ECOMBAT. »), so that the protocol, the macro and the bench
 * plays quote what the screen shows, whatever is reworded. Node only: bundle.mjs and protocol.mjs fill the steps before they leave this folder.
 * In a step: `{{Window.Title|name=Coffre ancien}}`, `{{core:Porte.TropLoin}}`; a value that starts with `@` is itself a key.
 * The Core: the folder `DAS_CORE`, else its repository beside this one. Without it (CI) its sentences are their key between ⟨ ⟩: write.mjs refuses.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DLO = JSON.parse(readFileSync(new URL("../../module/lang/fr.json", import.meta.url), "utf8")).DLO;
const above = dir => dirname(dir) === dir ? [dir] : [dir, ...above(dirname(dir))];
const CORE_LANG = [process.env.DAS_CORE, ...above(dirname(fileURLToPath(import.meta.url))).map(dir => join(dir, "Foundry dnd5e moteur de combat"))]
  .filter(Boolean).map(dir => join(dir, "module/lang/fr.json")).find(existsSync);
/** The Core's texts, flat; null when its folder is not here. */
export const CORE_WORDS = CORE_LANG ? JSON.parse(readFileSync(CORE_LANG, "utf8")) : null;
const plain = html => html.replace(/<[^>]+>/g, "");

function raw(key) {
  if ( key.startsWith("core:") ) {
    const name = `DND5ECOMBAT.${key.slice(5)}`;
    if ( !CORE_WORDS ) return `⟨${name}⟩`;
    if ( typeof CORE_WORDS[name] !== "string" ) throw new Error(`no French text ${name}: renamed or removed in the Core?`);
    return plain(CORE_WORDS[name]);
  }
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

const QUOTE = /\{\{((?:core:)?[A-Z]\w*(?:\.\w+)*)((?:\|\w+=[^|{}]*)*)\}\}/g;
/** Every `{{Key|name=…}}` of a text replaced by its sentence. `escape`: when the text is source code. */
export const fill = (text, escape=s => s) => text.replace(QUOTE, (_, key, data) => escape(word(key, Object.fromEntries(data.split("|").slice(1).map(p => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)])))));

/** Written inside a "…" or a `…` of the macro's source. */
export const inSource = s => JSON.stringify(s).slice(1, -1).replace(/`|\$\{/g, "\\$&");
