/** TRP-174: what belongs to a kind of trap, what the kind and the other traps take, and a form's changes carried to another trap. */
import { describe, it, expect } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { toDraft, setDraftValue, setSpotDc, draftChanges } from "../module/scripts/core/trap-draft.mjs";
import { kindChanges, changesFor, prototypeWrites } from "../module/scripts/core/trap-kind.mjs";
import { emptySimple, mergeSimple } from "../module/scripts/core/simple-trap.mjs";

installFakeFoundry();
const { updateWithin } = await import("../module/scripts/adapter/ledger.mjs");

const before = toDraft("token", { enabled: true, effectOn: "opener", disarmDc: 12, hidden: { enabled: true, dc: 12 } });
const changed = pairs => draftChanges("token", before, pairs.reduce((d, [path, v]) => setDraftValue(d, path, v), before));

describe("what belongs to the kind of trap", () => {
  it("DCs, rearming, size, « no image », sound: yes", () => {
    expect(kindChanges(changed([["disarmDc", ""], ["rearm", "gm"], ["minSize", "lg"], ["noImage", true], ["sound.mode", "none"]])))
      .toEqual({ disarmDc: null, rearm: "gm", minSize: "lg", noImage: true, "sound.mode": "none" });
    expect(kindChanges(draftChanges("token", before, setSpotDc(before, "17")))).toEqual({ "hidden.dc": 17 });
  });
  it("state, zones, direction, « hits », ambience image: this trap's alone", () => {
    expect(kindChanges(changed([["armed", false], ["disarmed", true], ["hidden.found", true], ["hidden.enabled", false], ["effectOn", "cells"],
      ["effectRegion", "Scene.a.Region.b"], ["triggerRegion", "Scene.a.Region.c"], ["direction", 90], ["handout.src", "a.webp"]]))).toEqual({});
  });
  it("a chest or a door takes only what it has", () => {
    const all = { disarmDc: 14, minSize: "lg", noImage: true, "hidden.dc": 15, "source.likeTrigger": true };
    expect(changesFor("container", all)).toEqual({ disarmDc: 14, "hidden.dc": 15, "source.likeTrigger": true });
    expect(changesFor("token", all)).toEqual(all);
  });
  it("the prototype: a DC brings the five checks and the mark that they are set; anything else goes alone", () => {
    const P = "prototypeToken.flags.darsh-loot.";
    expect(prototypeWrites({ rearm: "gm" }, before, "Actor.a")).toEqual({ [`${P}trap.rearm`]: "gm" });
    expect(prototypeWrites({ disarmDc: null }, { ...before, disarmDc: null }, "Actor.a")).toEqual({ [`${P}trap.disarmDc`]: null, [`${P}trap.hidden.skill`]: "prc",
      [`${P}trap.hidden.dc`]: 12, [`${P}trap.disarmCheck`]: "thief", [`${P}trap.failure`]: "trigger", [`${P}trapChecksFrom`]: "Actor.a" });
  });
});

describe("a form's changes carried to another trap of the kind", () => {
  const form = over => ({ ...emptySimple(), name: "Pit", kind: "save", ability: "dex", dc: "12", half: true, formula: "1d10", type: "piercing", ...over });
  it("only the changed fields: the rest of a trap set apart stays", () => {
    expect(mergeSimple(form({ name: "Deep pit", dc: "18" }), form(), form({ formula: "2d6", type: "fire" }))).toEqual(form({ name: "Deep pit", dc: "18", formula: "2d6", type: "fire" }));
    expect(mergeSimple(form({ kind: "attack", bonus: "5" }), form(), form({ dc: "15", formula: "3d6" }))).toMatchObject({ kind: "attack", bonus: "5", formula: "3d6" });
  });
  it("another kind of effect: the whole form, never the name", () => {
    expect(mergeSimple(form({ name: "Deep pit" }), form(), form({ kind: "damage" }))).toEqual(form({ name: "Deep pit", kind: "damage" }));
  });
  it("never a trap with nothing to do", () => {
    const poison = form({ condition: "poisoned" });
    expect(mergeSimple(form({ kind: "damage" }), poison, form({ condition: "poisoned", formula: "", type: "" })).formula).toBe("1d10");
    expect(mergeSimple(form({ formula: "", type: "", condition: "prone" }), poison, form({ condition: "" })).condition).toBe("prone");
  });
});

it("an update undone puts each field back, and takes out one that was not there — never null, which is a value (TRP-176)", async () => {
  const calls = [], undos = [];
  const doc = { _source: { flags: { a: 1, z: null } }, update: async c => { calls.push(c); } };
  foundry.data = { ...foundry.data, operators: { ForcedDeletion: class ForcedDeletion {} } };
  await updateWithin({ did: (_, undo) => undos.push(undo) }, "x", doc, { "flags.a": 2, "flags.b": 3, "flags.z": 4 });
  await undos[0]();
  expect(calls[1]["flags.a"]).toBe(1);
  expect(calls[1]["flags.z"]).toBeNull();
  expect(calls[1]["flags.b"].constructor.name).toBe("ForcedDeletion");
  await updateWithin({ did: () => undos.push(1) }, "x", doc, {});
  expect(calls.length).toBe(2);
});
