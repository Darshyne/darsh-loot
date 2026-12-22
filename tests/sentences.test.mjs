/**
 * Sentences built around a name the module does not choose ("this door", a chest called « Malle »): nothing in French may agree with it,
 * and one that starts with it starts with a capital.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { installFakeFoundry } from "./fake-foundry.mjs";

installFakeFoundry();
const { sentence } = await import("../module/scripts/shared.mjs");
const fr = JSON.parse(readFileSync(new URL("../module/lang/fr.json", import.meta.url), "utf8")).DLO;
const texts = (node, path="") => Object.entries(node).flatMap(([k, v]) => ((typeof v === "string") ? [[path + k, v]] : texts(v, `${path}${k}.`)));

describe("a sentence about a name", () => {
  it("French: no participle or adjective agrees with a bare {name}", () => {
    // « {name} est piégé », « {name} : verrouillé », « {name} reste fermé ». « L'acteur « {name} » est marqué » agrees with « acteur ».
    const agrees = /^(<strong>)?\{name\}(<\/strong>)?( (n'|ne )?(peut pas être|est|reste|a été)| :) (pas |plus )?(piégé|fermé|verrouillé|déverrouillé|désactivé|remis|réinitialisé|revenu|pris|vendu)(?![a-zà-ÿ])/;
    expect(agrees.test("{name} est piégé. Que faire ?")).toBe(true);
    expect(texts(fr).filter(([, text]) => agrees.test(text)).map(([key]) => key)).toEqual([]);
  });
  it("starts with a capital, whatever the name", () => {
    expect(["cette porte : le piège", "Étal : ouvert", "« Fosse » est là", ""].map(sentence)).toEqual(["Cette porte : le piège", "Étal : ouvert", "« Fosse » est là", ""]);
  });
});
