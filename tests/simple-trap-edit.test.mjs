/** TRP-118: a simple trap edited again — what is read back from its item, what is refused, and what a saved form writes. */
import { describe, it, expect } from "vitest";
import { emptySimple, readSimple, simpleChanges, simpleItem } from "../module/scripts/core/simple-trap.mjs";

const ACT = "a".repeat(16), EFF = "e".repeat(16), NEW = "n".repeat(16);
const values = v => ({ ...emptySimple(), name: "Trap", ...v });
const DART = values({ kind: "attack", bonus: "8", formula: "2d10", type: "piercing" });
const GAS = values({ kind: "save", ability: "con", dc: "13", condition: "poisoned" });
const ROCK = values({ kind: "damage", formula: "1d6 + 2", type: "bludgeoning", condition: "prone" });
const FIRE = values({ kind: "save", ability: "dex", dc: "15", half: true, formula: "4d6", type: "fire" });
const itemOf = v => ({ _id: "i".repeat(16), ...structuredClone(simpleItem(v, { name: "Trap", img: "x", activity: ACT, effect: EFF, condition: { label: "C", img: "y" } })) });
const read = item => readSimple("Trap", [item]);
const act = item => item.system.activities[ACT];
const changes = (from, to) => { const item = itemOf(from); return simpleChanges(read(item), { ...from, ...to }, act(item), NEW); };

describe("read back", () => {
  it("what the form made comes back as it was typed", () => {
    for ( const v of [DART, GAS, ROCK, FIRE] ) expect(read(itemOf(v)).values).toEqual(v);
    expect(read(itemOf(GAS)).ids).toEqual({ item: "i".repeat(16), activity: ACT, effect: EFF });
  });
  it("damage written in dnd5e's own fields (number, die, bonus)", () => {
    const item = itemOf(DART);
    act(item).damage.parts = [{ number: 3, denomination: 6, bonus: "2", types: ["fire"], custom: { enabled: false, formula: "" } }];
    expect(read(item).values).toMatchObject({ formula: "3d6 + 2", type: "fire" });
  });
  it("anything the form would not show: not a simple trap any more", () => {
    const cases = {
      "another activity": i => { i.system.activities.b = { type: "damage" }; },
      "another kind": i => { act(i).type = "heal"; },
      "two damage parts": i => { act(i).damage.parts.push(act(i).damage.parts[0]); },
      "two damage types": i => { act(i).damage.parts[0].types.push("cold"); },
      "a formula with a value": i => { act(i).damage.parts[0].custom.formula = "2d6 + @mod"; },
      "a computed DC": i => { act(i).save.dc.calculation = "con"; },
      "two abilities": i => { act(i).save.ability.push("str"); },
      "full damage on a success": i => { act(i).damage.onSave = "full"; },
      "another effect": i => { i.effects.push({ _id: NEW, statuses: ["prone"] }); },
      "an effect that is not applied": i => { act(i).effects = []; },
      "a duration": i => { i.effects[0].duration = { value: 1, units: "minutes" }; },
      "a change of a number": i => { i.effects[0].system = { changes: [{ key: "x" }] }; },
      "a condition also on a success": i => { act(i).effects[0].onSave = true; },
      "a rider condition": i => { i.effects[0].system = { rider: { statuses: ["prone"] } }; },
      "an effect under conditions": i => { i.effects[0].system = { conditions: '{"k":"x"}' }; },
      "a magical effect": i => { i.effects[0].system = { magical: true }; },
      "a bonus to the save": i => { act(i).save.bonus = "1"; },
      "a save hidden from the players": i => { act(i).save.visible = false; },
      "damage that grows": i => { act(i).damage.parts[0].scaling = { mode: "whole", number: 1 }; },
      "a damage modifier": i => { act(i).damage.parts[0].modifiers = ["r1"]; },
      "an effect by level": i => { act(i).effects[0].level = { min: 5, max: null }; },
      "another item type": i => { i.type = "weapon"; }
    };
    for ( const [name, change] of Object.entries(cases) ) {
      const item = itemOf({ ...FIRE, condition: "poisoned" });
      expect(read(item), name).not.toBe(null);
      change(item);
      expect(read(item), name).toBe(null);
    }
    const enrich = { "a critical threshold": a => { a.attack.critical = { threshold: 19 }; }, "more critical damage": a => { a.damage.critical = { bonus: "1d6" }; } };
    for ( const [name, change] of Object.entries(enrich) ) { const item = itemOf(DART); change(act(item)); expect(read(item), name).toBe(null); }
    const rock = itemOf(ROCK);
    act(rock).damage.critical = { allow: true };
    expect(read(rock)).toBe(null);
    const dart = itemOf(DART);
    act(dart).attack.flat = false;
    expect(read(dart)).toBe(null);
    expect(readSimple("Trap", [])).toBe(null);
    expect(readSimple("Trap", [itemOf(DART), itemOf(DART)])).toBe(null);
  });
});

it("a duration is read in its V14 fields only: the old ones warn in the console, and the GM is shown an error notice", () => {
  const old = duration => Object.defineProperties(duration, Object.fromEntries(["seconds", "rounds", "turns"].map(k => [k, {
    get: () => { throw new Error(`deprecated: duration.${k}`); } }])));
  const item = itemOf(GAS);
  item.effects[0].duration = old({ value: null, units: "seconds", expiry: null, expired: false });
  expect(read(item).values).toEqual(GAS);
  item.effects[0].duration = old({ value: 3, units: "rounds", expiry: "turnStart", expired: false });
  expect(read(item)).toBe(null);
});

it("dnd5e's own empty values are nothing added", () => {
  const item = itemOf({ ...FIRE, condition: "poisoned" });
  item.effects[0].system = { changes: [], conditions: "{}", magical: false, rider: { statuses: [] } };
  Object.assign(act(item).save, { bonus: "", visible: true });
  act(item).effects[0] = { _id: EFF, level: { min: null, max: null }, onSave: false };
  Object.assign(act(item).damage.parts[0], { modifiers: [], scaling: { mode: "", number: 1, formula: "" } });
  expect(read(item)).not.toBe(null);
});

describe("what is written", () => {
  it("nothing changed, or written another way: nothing", () => {
    expect(changes(DART, {})).toEqual({ fields: {}, replace: null, effect: "keep" });
    expect(changes(DART, { bonus: "+8", formula: "2D10" })).toEqual({ fields: {}, replace: null, effect: "keep" });
  });
  it("only the field that changed", () => {
    expect(changes(GAS, { dc: "15" })).toEqual({ fields: { "save.dc.formula": "15" }, replace: null, effect: "keep" });
    expect(changes(FIRE, { half: false }).fields).toEqual({ "damage.onSave": "none" });
    expect(Object.keys(changes(DART, { type: "fire" }).fields)).toEqual(["damage.parts"]);
  });
  it("another condition is another effect; none takes it away", () => {
    expect(changes(GAS, { condition: "prone" })).toEqual({ fields: { effects: [{ _id: NEW }] }, replace: null, effect: "new" });
    expect(changes(DART, { condition: "prone" }).effect).toBe("new");
    expect(changes(ROCK, { condition: "" })).toEqual({ fields: { effects: [] }, replace: null, effect: "drop" });
  });
  it("another kind replaces the activity: same id, its condition and what the form does not hold kept, nothing left of the old kind", () => {
    const item = itemOf(ROCK);
    act(item).name = "Falling rock"; act(item).damage.critical = { allow: false, bonus: "" };
    const { replace, effect } = simpleChanges(read(item), { ...ROCK, kind: "save", ability: "dex", dc: "12" }, act(item), NEW);
    expect(effect).toBe("keep");
    expect(replace).toMatchObject({ _id: ACT, name: "Falling rock", type: "save", save: { ability: ["dex"], dc: { formula: "12" } }, effects: [{ _id: EFF }] });
    expect(replace.damage.critical).toBe(undefined);
    expect(replace.attack).toBe(undefined);
  });
});
