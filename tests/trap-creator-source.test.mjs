/** TRP-207, TRP-208: a trap copied or changed in the « Create a trap » window — what is read of it, what is kept, and that only what changed is written. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { chosenTrap, sayTrap, setCreatorValue, startCreator, stepProblem, stepsOf, withoutSource } from "../module/scripts/core/trap-creator.mjs";
import { changesOf, editedSettings, fromTrap, readSpot, readZones, rebase } from "../module/scripts/core/trap-creator-source.mjs";
import { carriedZones, storedZones } from "../module/scripts/core/trap-definition.mjs";
import { isDuplicate, MODEL_VALUES } from "../module/scripts/core/simple-trap-model.mjs";

installFakeFoundry();
const ids = { abilities: ["dex"], types: ["piercing"], conditions: [] };
const LINE = { role: "effect", layout: { id: "line", rotation: 1, length: 5 } }, TILE = { role: "trigger", layout: { id: "tile", rotation: 4, length: null } };
const DRAWN = { role: "both", shapes: [{ type: "rectangle", x: 0, y: 1, width: 2, height: 3, anchorX: 0, anchorY: 0, rotation: 0 }] };
const settings = (over={}) => ({ enabled: true, minSize: "lg", sound: { mode: "file", src: "a.ogg" }, disarmDc: 14, hidden: { enabled: true, skill: "inv", dc: 16, radius: 20 }, rearm: "time", delay: 10, zones: storedZones([TILE, LINE]), ...over });
const source = (over={}) => ({ uuid: "Actor.a", name: "Pit", img: "pit.webp", values: { ...MODEL_VALUES, dc: "15" }, sheet: [], trap: settings(), hasArea: false, text: "<p>Old</p>", ...over });
const copy = (over, into={}) => fromTrap(source(over), { state: startCreator({ img: "plain.svg" }), names: ["Pit", "Pit 2"], ...into });
const set = (state, changes) => Object.entries(changes).reduce((s, [k, v]) => setCreatorValue(s, k, v), state);

describe("what is read of a trap", () => {
  it("fills every screen, under a free name; a name typed is kept", () => {
    const s = copy();
    expect([s.name, s.img, s.values.dc]).toEqual(["Pit 3", "pit.webp", "15"]);
    expect([s.zones.trigger, s.zones.hits]).toEqual([TILE.layout, LINE.layout]);
    expect(s.spot).toMatchObject({ hidden: true, skill: "inv", spotDc: "16", disarmDc: "14", rearm: "time", delay: "10", tools: "thief" });
    expect(fromTrap(source(), { state: startCreator({ name: "Mine" }) }).name).toBe("Mine");
    expect(stepsOf(s).every(step => !stepProblem(step, s, ids))).toBe(true);
  });
  it("another one chosen afterwards takes its place, its name too", () => {
    expect(fromTrap(source({ name: "Darts" }), { state: copy(), names: ["Darts"] }).name).toBe("Darts 2");
    expect(fromTrap(source({ name: "Darts" }), { state: copy(), names: ["Pit"] }).name).toBe("Darts");   // free in this world: a compendium's
  });
  it("whom it hits without a zone is what its drop would do", () => {
    const hits = (trap, area) => readZones({ ...trap }, area).hits.id;
    expect([hits({}, false), hits({ effectOn: "cells" }, true), hits({ effectOn: "opener" }, true), hits({}, true), hits({ effectOn: "attack" }, true)]).toEqual(["opener", "single", "opener", "kept", "kept"]);
    expect(readZones({}, true).kept).toEqual({ trigger: null, hits: "attack" });
  });
  it("a zone drawn by hand is named, never lost for a card", () => {
    const z = readZones({ zones: storedZones([DRAWN]) }, false);
    expect([z.trigger.id, z.hits.id, z.kept]).toEqual(["kept", "kept", { trigger: "drawn", hits: "drawn" }]);
  });
  it("zones of a later version, or one piece it added: both parts are kept, no other can be chosen, none is ever written", () => {
    for ( const zones of [{ version: 9, pieces: [LINE] }, { version: 1, pieces: [LINE, { role: "alarm", shapes: [] }] }] ) {
      const s = copy({ trap: settings({ zones }) }, { edit: true });
      expect([s.zones.trigger.id, s.zones.hits.id, s.zones.kept]).toEqual(["kept", "kept", { trigger: "later", hits: "later" }]);
      expect(set(s, { hits: "cross", trigger: "single", hitsLength: "3" })).toEqual(s);
      expect("zones" in editedSettings(set(s, { spotDc: "18", hits: "cross" }))).toBe(false);
      expect(chosenTrap(set(s, { spotDc: "18" })).zones).toEqual(zones);
    }
  });
  it("a magical trap keeps its checks until the GM changes them", () => {
    const spot = readSpot(settings({ disarmCheck: "arc", hidden: { skill: "arc", dc: 13 } }));
    expect(spot).toMatchObject({ skill: "arc", tools: "arc" });
    const s = copy({ trap: settings({ disarmCheck: "arc", hidden: { skill: "arc", dc: 13 } }) });
    expect(setCreatorValue(setCreatorValue(s, "skill", "prc"), "skill", "arc").spot.skill).toBe("arc");
    expect(chosenTrap(setCreatorValue(s, "tools", "thief")).disarmCheck).toBe("thief");
    expect(sayTrap(s, { seen: 9, ids }).at(-1)).toMatchObject({ key: "Say.disarm", data: { check: "arc" } });
  });
  it("a trap with no DC to disarm it, or the 1 of a sheet without a check, shows none", () => {
    expect([readSpot(settings({ disarmDc: null })).disarmDc, readSpot(settings({ disarmDc: 1 })).disarmDc]).toEqual(["", ""]);
  });
});

describe("a richer sheet", () => {
  const s = copy({ values: null, sheet: ["Darts: +8", "Poison: DC 15"] });
  it("is read aloud and never blocks nor takes the form's fields", () => {
    expect(stepProblem("strike", set(s, { dc: "x" }), ids)).toBe(null);
    expect(setCreatorValue(s, "dc", "20")).toBe(s);
    expect(sayTrap(s, { seen: 9, ids })[2]).toEqual({ key: "Say.sheet", data: { what: "Darts: +8", more: 1 }, sure: true });
  });
});

describe("the copy's settings", () => {
  it("untouched, it is the same trap: its rarer settings come along", () => {
    const trap = chosenTrap(copy());
    expect(trap).toMatchObject({ minSize: "lg", sound: { src: "a.ogg" }, disarmDc: 14, hidden: { skill: "inv", dc: 16, radius: 20 }, rearm: "time", delay: 10 });
    expect(carriedZones(trap).pieces).toEqual([TILE, LINE]);
  });
  it("one zone changed leaves the other as it was, even one drawn for both", () => {
    const pieces = trap => carriedZones(trap).pieces;
    expect(pieces(chosenTrap(set(copy(), { hits: "cross" }))).map(p => [p.role, p.layout.id])).toEqual([["trigger", "tile"], ["effect", "cross"]]);
    const drawn = copy({ trap: settings({ zones: storedZones([DRAWN]) }) }), one = chosenTrap(set(drawn, { trigger: "single" }));
    expect(pieces(one)).toEqual([{ ...DRAWN, role: "effect" }]);
    expect(pieces(chosenTrap(set(drawn, { trigger: "single", hits: "line" })))).toHaveLength(1);
    expect(chosenTrap(set(drawn, { trigger: "single", hits: "line", ...{} })).effectOn).toBe("opener");
    expect(set(set(drawn, { hits: "line" }), { hits: "kept" })).toEqual(drawn);
  });
  it("« whoever sets it off » chosen over its attack's area is written, or the drop would take the area back", () => {
    const s = copy({ hasArea: true, trap: settings({ zones: null }) });
    expect([s.zones.hits.id, chosenTrap(s).effectOn, chosenTrap(set(s, { hits: "opener" })).effectOn]).toEqual(["kept", undefined, "opener"]);
    expect(setCreatorValue(copy(), "hits", "kept").zones.hits.id).toBe("line");   // nothing to keep: no such card
  });
  it("« — Choose — » again: a copy of none yet, the name typed stays", () => {
    const none = withoutSource(set(copy(), { name: "Mine" }));
    expect([none.from, none.source, none.was, none.name, stepProblem("start", none, ids).field]).toEqual(["copy", "", undefined, "Mine", "source"]);
  });
  it("back to a new trap: nothing of the copy stays, the name typed does", () => {
    const back = setCreatorValue(copy(), "from", "new");
    expect([back.name, back.img, back.source, back.was, back.zones.hits.id]).toEqual(["", "plain.svg", "", undefined, "opener"]);
    expect(setCreatorValue(set(copy(), { name: "Mine" }), "from", "new").name).toBe("Mine");
    expect(stepProblem("start", setCreatorValue(startCreator(), "from", "copy"), ids)).toEqual({ field: "source", why: "source" });
  });
});

describe("a trap changed", () => {
  const edit = over => copy(over, { edit: true });
  it("has no starting point, keeps its name, and writes nothing when nothing changed", () => {
    const s = edit();
    expect([s.name, stepsOf(s)[0], editedSettings(s)]).toEqual(["Pit", "look", {}]);
    expect(Object.values(changesOf(s)).some(Boolean)).toBe(false);
  });
  it("only the parts touched are written", () => {
    expect(Object.keys(editedSettings(set(edit(), { spotDc: "18" })))).toEqual(["disarmDc", "disarmCheck", "hidden", "rearm", "delay"]);
    const zones = editedSettings(set(edit(), { hits: "single" }));
    expect([Object.keys(zones), zones.effectOn, zones.zones.pieces]).toEqual([["zones", "effectOn"], "cells", [TILE]]);
    expect(editedSettings(set(edit(), { hits: "single", trigger: "single" })).zones).toBe(null);
  });
});

describe("the trap changed elsewhere while the window was open", () => {
  const edit = over => copy(over, { edit: true });
  const dart = { ...MODEL_VALUES, kind: "attack", bonus: "7", dc: "", formula: "2d4" };
  it("nothing touched here: it is what it is now, and nothing is to be written", () => {
    const now = source({ name: "Chasm", img: "n.webp", values: { ...MODEL_VALUES, dc: "19" }, trap: settings({ disarmDc: 20 }) }), { state, lost } = rebase(edit(), now);
    expect([state.name, state.img, state.values.dc, state.spot.disarmDc, lost, Object.values(changesOf(state)).some(Boolean)]).toEqual(["Chasm", "n.webp", "19", "20", false, false]);
  });
  it("each field keeps whoever touched it; both did: the GM's, here", () => {
    const now = source({ values: { ...MODEL_VALUES, dc: "15", formula: "4d6", half: false }, trap: settings({ disarmDc: 20, rearm: "gm", hidden: { enabled: true, skill: "inv", dc: 9, radius: 60 }, zones: storedZones([{ role: "trigger", layout: { id: "cross", rotation: 0, length: 1 } }, LINE]) }) });
    const { state } = rebase(set(edit(), { dc: "18", spotDc: "17", hits: "single" }), now), saved = editedSettings(state);
    expect(state.values).toMatchObject({ dc: "18", formula: "4d6", half: false });
    expect(saved).toMatchObject({ disarmDc: 20, rearm: "gm", hidden: { dc: 17, radius: 60 }, effectOn: "cells" });
    expect(saved.zones.pieces.map(p => [p.role, p.layout.id])).toEqual([["trigger", "cross"]]);
  });
  it("another kind of blow meanwhile: kept, unless the blow was changed here too, then it is the one read on the last screen", () => {
    expect(rebase(set(edit(), { name: "Hole" }), source({ values: dart })).state).toMatchObject({ name: "Hole", values: { kind: "attack", bonus: "7" } });
    expect(rebase(set(edit(), { dc: "18" }), source({ values: dart })).state.values).toMatchObject({ kind: "save", dc: "18", formula: "1d10" });
  });
  it("its sheet does more than the form now: lost only when the blow was changed here", () => {
    const rich = source({ values: null, sheet: ["Darts"] });
    expect([rebase(set(edit(), { dc: "18" }), rich).lost, rebase(set(edit(), { spotDc: "18" }), rich).lost]).toEqual([true, false]);
    const { state } = rebase(set(edit(), { dc: "18", spotDc: "18" }), rich);
    expect([state.sheet, changesOf(state).values, state.spot.spotDc]).toEqual([["Darts"], false, "18"]);
  });
  it("zones of a later version come meanwhile: the one chosen here is not written over them", () => {
    const { state } = rebase(set(edit(), { hits: "cross" }), source({ trap: settings({ zones: { version: 9, pieces: [] } }) }));
    expect([state.zones.hits.id, "zones" in editedSettings(state)]).toEqual(["kept", false]);
  });
  it("its text: the GM's words typed here stay, else those written on its sheet meanwhile", () => {
    const now = source({ text: "<p>New</p>" });
    expect([rebase(edit(), now).state.text, rebase(set(edit(), { text: "<p>Mine</p>" }), now).state.text]).toEqual(["<p>New</p>", "<p>Mine</p>"]);
  });
  it("a copy keeps the name it was given", () => {
    expect(rebase(copy(), source({ name: "Chasm" })).state.name).toBe("Pit 3");
  });
});

describe("the actor of a copy", () => {
  const made = [];
  beforeEach(() => {
    made.length = 0;
    CONST.DOCUMENT_OWNERSHIP_LEVELS = { ...CONST.DOCUMENT_OWNERSHIP_LEVELS, NONE: 0 };
    foundry.utils.randomID = () => "copy000000000000";
    globalThis.Actor = { implementation: { create: vi.fn(async (data, options) => { made.push({ data, options }); return data; }) } };
  });
  const original = { _id: "a", sort: 3, name: "Pit", img: "portrait.webp", folder: "old", ownership: { default: 3 }, items: [{ name: "Pit", img: "portrait.webp" }, { name: "Spikes", img: "s.webp" }],
    prototypeToken: { name: "Pit", texture: { src: "pit.webp", scaleX: 2 }, flags: { "darsh-loot": { trap: settings(), trapChecksFrom: "Actor.a" }, other: { x: 1 } } },
    flags: { "darsh-loot": { simpleTrap: true, simpleModel: true, trapCopy: true, fromItem: "Item.x" }, other: { y: 1 } } };
  const make = async state => {
    globalThis.fromUuid = async () => ({ pack: null, toObject: () => structuredClone(original) });
    const { copyTrap } = await import("../module/scripts/adapter/trap-source.mjs");
    await copyTrap(state, "mine");
    return made[0];
  };
  it("is a trap of its own: not the model, nor the one copy of a compendium; its DCs are never read again from its texts", async () => {
    const { data, options } = await make(copy());
    expect(options).toEqual({ keepId: true });
    expect(data).toMatchObject({ _id: "copy000000000000", name: "Pit 3", img: "portrait.webp", folder: "mine", ownership: { default: 0 } });
    expect(data.flags).toEqual({ "darsh-loot": { simpleTrap: true, ownTrap: true }, other: { y: 1 } });
    expect(data.items.map(i => i.name)).toEqual(["Pit 3", "Spikes"]);
    expect(data.prototypeToken).toMatchObject({ name: "Pit 3", texture: { src: "pit.webp", scaleX: 2 }, flags: { "darsh-loot": { trapChecksFrom: "Actor.copy000000000000", trap: { disarmDc: 14 } }, other: { x: 1 } } });
    expect("sort" in data).toBe(false);
    expect(isDuplicate(data)).toBe(true);
  });
  it("an image chosen is the token's, the sheet's and its attack's; another item keeps its own", async () => {
    const { data } = await make(setCreatorValue(copy(), "img", "new.webp"));
    expect([data.img, data.prototypeToken.texture, data.items.map(i => i.img)]).toEqual(["new.webp", { src: "new.webp", scaleX: 2 }, ["new.webp", "s.webp"]]);
  });
  it("a video is the token's alone: the sheet and its attack keep their image; a state's image is in its settings", async () => {
    const { data } = await make(setCreatorValue(setCreatorValue(copy(), "img", "new.webm"), "sprung", "fire.webm"));
    expect([data.img, data.prototypeToken.texture.src, data.items.map(i => i.img)]).toEqual(["portrait.webp", "new.webm", ["portrait.webp", "s.webp"]]);
    expect(data.prototypeToken.flags["darsh-loot"].trap.images).toEqual({ sprung: "fire.webm", disarmed: "", destroyed: "" });
  });
  it("the trap copied gone meanwhile: nothing is made", async () => {
    globalThis.fromUuid = async () => null;
    const { copyTrap } = await import("../module/scripts/adapter/trap-source.mjs");
    await expect(copyTrap(copy())).rejects.toThrow("no longer there");
    expect(made).toHaveLength(0);
  });
});
