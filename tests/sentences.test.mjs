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
  it("French: no participle or adjective agrees with a bare placeholder", () => {
    // « {name} est piégé », « {name} : verrouillé », « {corpse} ({scene}) est remplacé ». A noun before it takes the agreement:
    // « L'acteur « {name} » est marqué ». After « c'est », nothing agrees with the name, but the sentence is clumsy: refused too.
    const agrees = new RegExp([/(?<!\p{L}[\s«]*)\{\w+\}(<\/strong>)?(\s»)?(\s\([^)]*\))?(\s:)?\s/,
      /((n['’]|ne\s)?(est|sont|reste|restent|sera|seront|a été|ont été|peut (pas )?être|peuvent (pas )?être|c['’]est)\s)?((pas|plus|déjà|encore|toujours|maintenant)\s)*/,
      /((pié|fer|verrouill|déverrouill|désactiv|activ|réinitialis|remplac|désamorc|arm|cach|repér|trouv|supprim|retir|marqu|vol|bloqu|cass|vid|coinc)(g|m)?é|remis|mis|pris|revenu|vendu|perdu|ouvert|détruit|mort|absent)(?![\p{L}])/]
      .map(r => r.source).join(""), "u");
    for ( const bad of ["{name} est piégé. Que faire ?", "{name} : verrouillé.", "{name} : c'est remis en jeu.", "<strong>{name}</strong> reste fermé", "{hazard} ne peut pas être désamorcé.",
      "{corpse} ({scene}) est remplacé par un mort-vivant", "Fini : « {name} » n’est plus armé"] ) expect(agrees.test(bad), bad).toBe(true);
    for ( const good of ["L'acteur « {name} » est marqué", "{name} : verrouillage fait.", "{name} : mise hors jeu", "{name} : piège verrouillé"] ) expect(agrees.test(good), good).toBe(false);
    expect(texts(fr).filter(([, text]) => agrees.test(text)).map(([key]) => key)).toEqual([]);
  });
  it("starts with a capital, whatever the name", () => {
    expect(["cette porte : le piège", "Étal : ouvert", "« Fosse » est là", ""].map(sentence)).toEqual(["Cette porte : le piège", "Étal : ouvert", "« Fosse » est là", ""]);
  });
});
