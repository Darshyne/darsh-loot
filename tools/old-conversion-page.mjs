/**
 * For the scenarios of the way back from a zone trap that replaced a trap token in 0.28.0 (TRP-103): the module no longer makes such a trap
 * (TRP-154), so the test fixture that does (tests/old-conversion.mjs) is given to the page as text. A code to put before a script: it
 * defines `convertToken`.
 */
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL(`../tests/${name}`, import.meta.url), "utf8").replaceAll("\r", "");

export const OLD_CONVERSION = `
  const { convertToken } = await (globalThis.dasOldConversion ??= (async () => {
    const load = code => URL.createObjectURL(new Blob([code.replaceAll('"../module/scripts/', '"' + location.origin + '/modules/darsh-loot/scripts/')], { type: "text/javascript" }));
    const map = load(${JSON.stringify(read("old-conversion-map.mjs"))});
    return import(load(${JSON.stringify(read("old-conversion.mjs"))}.replace("./old-conversion-map.mjs", map)));
  })());`;
