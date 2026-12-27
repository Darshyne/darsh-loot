/** TRP-180: the sheet a trap plays, and when the window says it is no longer the original's. */
import { describe, expect, it } from "vitest";
import { playsAlike, sameTrap, sheetPlayed } from "../module/scripts/core/trap-played-sheet.mjs";

const SOURCE = "Compendium.some-book.traps.Actor.lances";
const sheet = (dc="15", more={}) => ({ _id: "a", name: "Lances", system: { details: { cr: 2 }, abilities: { dex: { value: 10 } }, attributes: { ac: { override: 15 }, hp: { max: 10, value: 10 } }, traits: { di: { value: [] } } },
  items: [{ _id: "i", name: "Lances", system: { uses: { spent: 0 }, activities: { x: { _id: "x", name: "Levels 1-4", type: "save", save: { ability: ["dex"], dc: { formula: dc } } } } }, effects: [] }], ...more });

describe("the sheet played", () => {
  it("a compendium trap: its world copy, else its own sheet; a world actor, itself", () => {
    const copy = { uuid: "Actor.copy" };
    expect(sheetPlayed(SOURCE, uuid => (uuid === SOURCE) ? copy : null)).toEqual({ copy, uuid: null });
    expect(sheetPlayed(SOURCE, () => null)).toEqual({ copy: null, uuid: SOURCE });
    expect(sheetPlayed("Actor.mine", () => { throw new Error("never asked"); })).toEqual({ copy: null, uuid: "Actor.mine" });
    expect(sheetPlayed(null, () => copy)).toEqual({ copy: null, uuid: null });
  });
});

describe("an actor imported by hand", () => {
  it("is the trap of its source under its name, translated or not; under another name it is another trap", () => {
    expect(sameTrap(["Poisoned Darts"], ["Poisoned Darts"])).toBe(true);
    expect(sameTrap(["Poisoned Darts"], ["Fléchettes empoisonnées", "Poisoned Darts"])).toBe(true);
    expect(sameTrap(["Central Spears", undefined], ["Poisoned Darts", null])).toBe(false);
    expect(sameTrap(["Central Spears"], [undefined])).toBe(true);   // its compendium is gone
  });
});

describe("like the original", () => {
  const changed = fn => { const s = sheet(); fn(s); return s; };
  it("a copy as it was made, translated, moved, used or hurt", () => {
    expect(playsAlike(sheet(), changed(s => { s._id = "b"; s.name = "Spears"; s.flags = { x: 1 }; s.folder = "f"; s.items[0].name = "Spears"; s.items[0].system.uses.spent = 2;
      s.items[0].system.activities.x.name = "Niveaux 1-4"; s.items[0].system.activities.x.img = null; s.system.attributes.hp.value = 3; s.system.traits.di.value = ["poison", "psychic"]; }))).toBe(true);
  });
  it("another DC, damage, band, score, AC, HP: no longer", () => {
    for ( const fn of [s => { s.items[0].system.activities.x.save.dc.formula = "18"; }, s => { s.items[0].system.activities.x.damage = { parts: [{ number: 2 }] }; },
      s => { s.items[0].system.activities.x.name = "Levels 5-10"; }, s => { s.system.abilities.dex.value = 14; }, s => { s.system.attributes.ac.override = 17; },
      s => { s.system.attributes.hp.max = 30; }, s => { s.items = []; }] ) expect(playsAlike(sheet(), changed(fn))).toBe(false);
  });
});
