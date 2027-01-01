/** TRP-207, TRP-208: the « Create a trap » window — its screens, what blocks « Next », the sentence, and the actor it makes. */
import { describe, it, expect } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { CREATOR_STEPS, creatorSteps, firstProblem, sayTrap, setCreatorValue, startCreator, stepFrom, stepProblem } from "../module/scripts/core/trap-creator.mjs";
import { readSimple } from "../module/scripts/core/simple-trap.mjs";

installFakeFoundry();
const ids = { abilities: ["dex", "con"], types: ["piercing", "fire"], conditions: ["prone"] };
const given = (changes, from=startCreator({ name: "Pit" })) => Object.entries(changes).reduce((s, [k, v]) => setCreatorValue(s, k, v), from);

describe("what blocks a screen", () => {
  it("a new trap only misses its name", () => {
    expect(stepProblem("look", startCreator(), ids)).toEqual({ field: "name", why: "name" });
    expect(stepProblem("look", startCreator({ name: "  " }), ids)?.why).toBe("name");
    expect(firstProblem(startCreator({ name: "Pit" }), ids)).toBe(null);
  });
  it("one reason at a time, the first field's", () => {
    expect(stepProblem("strike", given({ dc: "x", formula: "boom" }), ids)).toEqual({ field: "dc", why: "dc" });
    expect(stepProblem("strike", given({ formula: "" }), ids)).toEqual({ field: "formula", why: "nothing" });
    expect(stepProblem("strike", given({ formula: "", condition: "prone" }), ids)).toBe(null);
    expect(stepProblem("strike", given({ kind: "attack" }), ids)).toEqual({ field: "bonus", why: "bonus" });
    expect(stepProblem("strike", given({ kind: "damage", formula: "", condition: "prone" }), ids)?.why).toBe("noDamage");
  });
  it("an unknown field or kind changes nothing, and a change never touches the state it came from", () => {
    const s = startCreator({ name: "Pit" });
    expect([setCreatorValue(s, "nope", 1), setCreatorValue(s, "kind", "nope")]).toEqual([s, s]);
    given({ dc: "15", name: "Other" }, s);
    expect([s.values.dc, s.name]).toEqual(["12", "Pit"]);
  });
});

describe("the list of screens", () => {
  const list = (state, at, seen) => creatorSteps(state, { at, seen, ids }).map(s => `${s.id}${s.current ? "*" : ""}${s.done ? "+" : ""}${s.open ? "" : "-"}`);
  it("opens one by one, each ticked once passed", () => {
    expect(list(startCreator({ name: "Pit" }), "look", 0)).toEqual(["look*", "strike-", "trigger-", "hits-", "check-"]);
    expect(list(startCreator({ name: "Pit" }), "check", 4)).toEqual(["look+", "strike+", "trigger+", "hits+", "check*"]);
    expect(list(startCreator({ name: "Pit" }), "look", 2)).toEqual(["look*", "strike+", "trigger", "hits-", "check-"]);
  });
  it("what follows a screen with something missing is closed again", () => {
    expect(list(given({ dc: "" }), "strike", 4)).toEqual(["look+", "strike*", "trigger-", "hits-", "check-"]);
    expect(list(given({ name: "" }), "look", 4)).toEqual(["look*", "strike-", "trigger-", "hits-", "check-"]);
  });
  it("before and after", () => {
    expect([stepFrom("look", -1), stepFrom("look", 1), stepFrom("check", 1)]).toEqual([null, "strike", null]);
  });
});

describe("the trap read aloud", () => {
  const strike = (changes, seen=2) => sayTrap(given(changes), { seen, ids })[2];
  it("its blow, for each kind and what it gives", () => {
    expect(strike({})).toMatchObject({ key: "Say.saveHalf", data: { ability: "dex", dc: 12 }, gives: { key: "Gives.damage", data: { formula: "1d10", type: "piercing" } }, sure: true });
    expect(strike({ half: false, condition: "prone" })).toMatchObject({ key: "Say.save", gives: { key: "Gives.both" } });
    expect(strike({ formula: "", condition: "prone" })).toMatchObject({ key: "Say.save", gives: { key: "Gives.condition" } });   // nothing to halve
    expect(strike({ kind: "attack", bonus: "5" }).data.bonus).toBe("+5");
    expect(strike({ kind: "attack", bonus: "-2" }).data.bonus).toBe("-2");
    expect(strike({ kind: "damage" }).key).toBe("Say.damage");
  });
  it("is unsure of what was not shown yet, and of a blow not complete", () => {
    expect(sayTrap(startCreator(), { seen: 0, ids }).map(p => p.sure)).toEqual([false, false, false, false, false]);
    expect(sayTrap(startCreator(), { seen: 1, ids }).map(p => p.sure)).toEqual([false, false, true, false, false]);
    expect(strike({ formula: "boom" })).toEqual({ key: "Say.missing", data: {}, sure: false });
  });
  it("its spotting and disarming, as its tokens are born", () => {
    expect(sayTrap(startCreator(), { seen: 2, ids }).slice(3).map(p => p.key)).toEqual(["Say.hidden", "Say.disarm"]);
    const open = { ...startCreator(), trap: { enabled: true, hidden: { enabled: false } } };
    expect(sayTrap(open, { seen: 2, ids }).slice(3).map(p => p.key)).toEqual(["Say.seen", "Say.disarmSure"]);
  });
  it("every sentence is in the lang files", async () => {
    const { readFileSync } = await import("node:fs");
    for ( const lang of ["fr", "en"] ) {
      const t = JSON.parse(readFileSync(new URL(`../module/lang/${lang}.json`, import.meta.url), "utf8")).DLO.TrapCreator;
      for ( const key of ["trigger", "triggerTile", "triggerZone", "opener", "hitsCells", "hitsZone", "missing", "attack", "save", "saveHalf", "damage", "hidden", "seen", "disarm", "disarmSure"] ) expect(t.Say[key], `${lang} Say.${key}`).toBeTruthy();
      for ( const key of ["both", "damage", "condition"] ) expect(t.Gives[key], `${lang} Gives.${key}`).toBeTruthy();
      for ( const key of CREATOR_STEPS ) expect(t.Step[key], `${lang} Step.${key}`).toBeTruthy();
    }
  });
});

describe("the actor it makes", () => {
  it("named, drawn and filed as asked, its blow and its DCs on it, out of the players' reach", async () => {
    const made = [];
    globalThis.Actor = { implementation: { create: async data => { made.push(data); return data; } } };
    CONFIG.DND5E = { ...CONFIG.DND5E, conditionTypes: {} };
    CONST.DOCUMENT_OWNERSHIP_LEVELS = { ...CONST.DOCUMENT_OWNERSHIP_LEVELS, NONE: 0 };
    const { createSimpleTrap } = await import("../module/scripts/adapter/simple-trap.mjs");
    const s = given({ img: "a/pit.webp", dc: "15" });
    await createSimpleTrap(s.values, s.name, { trap: s.trap, img: s.img, folder: "mine" });
    const [a] = made;
    expect(a).toMatchObject({ name: "Pit", type: "npc", img: "a/pit.webp", folder: "mine", ownership: { default: 0 }, system: { details: { type: { value: "custom", custom: "Trap" } } } });
    expect(a.prototypeToken).toMatchObject({ name: "Pit", texture: { src: "a/pit.webp" }, flags: { "darsh-loot": { trap: { enabled: true, disarmDc: 12 } } } });
    expect(a.items[0].img).toBe("a/pit.webp");
    expect(readSimple("Pit", [{ _id: "i", ...a.items[0] }]).values).toMatchObject({ dc: "15", formula: "1d10" });
  });
});
