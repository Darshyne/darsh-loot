/**
 * TRP-168: the ready-made « Simple trap » — what it starts with, the name of the new trap each drop makes, a duplicate of a trap actor,
 * and « Mark as trap » on an NPC.
 */
import { describe, it, expect } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { MODEL_VALUES, modelTrap, nextName, isDuplicate } from "../module/scripts/core/simple-trap-model.mjs";
import { simpleProblems, simpleItem, readSimple } from "../module/scripts/core/simple-trap.mjs";
import { bornTrap } from "../module/scripts/core/trap-token.mjs";

installFakeFoundry();
const { MARKS } = await import("../module/scripts/runtime/trap-mark.mjs");
const { lockedTrapActor } = await import("../module/scripts/adapter/trap-sheet.mjs");

describe("what a simple trap starts with", () => {
  it("a complete trap: nothing to fix in its form, and the form reads it back", () => {
    expect(simpleProblems(MODEL_VALUES, { abilities: ["dex"], types: ["piercing"], conditions: [] })).toEqual({});
    const item = simpleItem(MODEL_VALUES, { name: "Simple trap", img: "x", activity: "a", effect: "e", condition: null });
    expect(readSimple("Simple trap", [{ _id: "i", ...item }]).values).toEqual({ ...MODEL_VALUES, name: "Simple trap" });
  });
  it("its token is born hidden, armed, with its two DCs, and hits whoever sets it off", () => {
    expect(bornTrap(modelTrap())).toMatchObject({ enabled: true, armed: true, effectOn: "opener", disarmDc: 12, hidden: { enabled: true, found: false, skill: "prc", dc: 12 } });
  });
});

describe("the name of the new trap", () => {
  it("the first free number, from 2", () => {
    expect(nextName("Simple trap", ["Simple trap"])).toBe("Simple trap 2");
    expect(nextName("Simple trap", ["Simple trap", "Simple trap 2", "Simple trap 4"])).toBe("Simple trap 3");
    expect(nextName("Simple trap", [])).toBe("Simple trap 2");
  });
});

describe("a duplicate is a kind of its own", () => {
  const actor = (source, flags={}) => ({ pack: null, _stats: { compendiumSource: "Compendium.some-premium.actors.Actor.a", duplicateSource: source }, flags: {},
    system: { details: { type: { value: "custom", custom: "Trap" } } }, getFlag: (_m, key) => flags[key] });
  it("known by its source in this world", () => {
    expect(isDuplicate(actor("Actor.abc"))).toBe(true);
    expect([isDuplicate(actor(null)), isDuplicate(actor("Compendium.x.y.Actor.z")), isDuplicate(null)]).toEqual([false, false, false]);
  });
  it("never taken for the one world copy of a compendium trap", async () => {
    const { worldCopyOf } = await import("../module/scripts/adapter/trap-actor.mjs");
    const list = [{ ...actor("Actor.copy", { trapCopy: true }), id: "dup", items: [] }];
    game.actors = { filter: f => list.filter(f) };
    expect(await worldCopyOf("Compendium.some-premium.actors.Actor.a")).toBe(null);
    list.push({ ...actor(null, { trapCopy: true }), id: "copy", items: [] });
    expect((await worldCopyOf("Compendium.some-premium.actors.Actor.a")).id).toBe("copy");
  });
  it("the copy every trap shares is locked; the GM's duplicate of it is not", () => {
    expect(lockedTrapActor(actor(null, { trapCopy: true }))).toBe("copy");
    expect(lockedTrapActor(actor("Actor.abc", { trapCopy: true }))).toBe(null);
  });
});

describe("« Mark as trap » on an actor", () => {
  const actor = ({ type="npc", creature="beast", box }={}) => ({ type, system: { details: { type: creature === "trap" ? { value: "custom", custom: "Trap" } : { value: creature } } },
    prototypeToken: { flags: (box === undefined) ? {} : { "darsh-loot": { trap: { enabled: box } } } } });
  const offers = a => [MARKS.actor.markable(a), MARKS.actor.unmarkable(a)];
  it("an ordinary NPC can be marked, a marked one unmarked", () => {
    expect(offers(actor())).toEqual([true, false]);
    expect(offers(actor({ box: true }))).toEqual([false, true]);
    expect(offers(actor({ box: false }))).toEqual([true, false]);
  });
  it("a trap by itself has nothing to mark, unless its box was unticked; a character never", () => {
    expect(offers(actor({ creature: "trap" }))).toEqual([false, false]);
    expect(offers(actor({ creature: "trap", box: false }))).toEqual([true, false]);
    expect(offers(actor({ type: "character" }))).toEqual([false, false]);
  });
});
