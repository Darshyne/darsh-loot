/** What the trap window shows for each carrier (apps/trap-editor-context.mjs), from the window's real context. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { toDraft } from "../module/scripts/core/trap-draft.mjs";

installFakeFoundry();
const { editorContext } = await import("../module/scripts/apps/trap-editor-context.mjs");
const { strikeChoice } = await import("../module/scripts/adapter/trap-carrier.mjs");
const { lockTrapEntries } = await import("../module/scripts/runtime/trap-menu.mjs");
const editorScene = await import("../module/scripts/apps/trap-editor-scene.mjs");

const context = (kind, raw={}) => {
  const scene = { regions: [], tiles: [], tokens: [], walls: [], getFlag: () => undefined, grid: { size: 100, distance: 5 } };
  const doc = { uuid: `Scene.s.${kind}`, id: "x", parent: scene, name: "Test", system: {}, getFlag: () => undefined, flags: {} };
  return editorContext({ carrier: { kind, doc, scene }, draft: toDraft(kind, { enabled: true, minSize: "lg", ...raw }), dmgList: [], which: "own" });
};

it("reads skills added after init, in localized order, for each check", async () => {
  const { registerSkills } = await import("../module/scripts/adapter/hidden.mjs");
  registerSkills();
  CONFIG.DND5E.skills = { cus_z: { label: "Z" }, cus_a: { label: "A" }, slt: { label: "Sleight of Hand" } };
  CONFIG.DND5E.tools = { smith: { label: "Smith" }, alchemist: { label: "Alchemist" } };
  const { lists } = await context("zone", { hidden: { skill: "cus_z" }, disarmCheck: "cus_a" });
  expect([...lists.skills.matchAll(/value="([^"]+)"/g)].map(m => m[1])).toEqual(["prc", "arc", "inv", "cus_a", "slt", "cus_z"]);
  expect([...lists.disarmCheck.matchAll(/value="([^"]+)"/g)].map(m => m[1])).toEqual(["thief", "slt", "arc", "cus_a", "inv", "prc", "cus_z", "alchemist", "smith"]);
  expect(lists.disarmCheck).toContain('<hr><optgroup label="DLO.TrapZone.DisarmCheck.artisan">');
  expect(lists.skills).not.toContain("smith");
  expect((await context("door", { disarmCheck: "smith" })).lists.disarmCheck).toContain('value="smith" selected>Smith');
  expect(lists.skills).toContain('<hr><optgroup label="DLO.Hidden.Skills">');
  expect(lists.skills).toContain('value="cus_z" selected>Z');
  expect(lists.disarmCheck).toContain('value="cus_a" selected>A');
  CONFIG.DND5E.skills = {};
  CONFIG.DND5E.tools = {};
  expect((await context("zone")).lists.skills).not.toContain("cus_z");
});

describe("the row of buttons (TRP-133)", () => {
  const { sceneElements, sceneToolsContext } = editorScene;
  const scene = {}, at = (documentName, id, flags={}) => ({ documentName, id, uuid: `Scene.s.${documentName}.${id}`, parent: { ...scene, tiles }, object: {},
    getFlag: (_, key) => flags[key] });
  const tiles = new Map();
  const docs = { trigger: at("Region", "t"), origin: at("Region", "o", { trapSource: true, tile: "i" }), area: at("Region", "a"), image: at("Tile", "i") };
  tiles.set("i", docs.image);
  const byUuid = new Map(Object.values(docs).map(d => [d.uuid, d]));
  const with_ = (kind, draft, run) => {
    const before = [globalThis.fromUuidSync, globalThis.canvas];
    globalThis.fromUuidSync = uuid => byUuid.get(uuid) ?? null;
    globalThis.canvas = { ...before[1], scene: docs.trigger.parent };
    for ( const d of Object.values(docs) ) d.parent = globalThis.canvas.scene;
    try { return run({ carrier: { kind, doc: { region: docs.area } }, draft: { source: { uuid: null }, triggerRegion: null, effectRegion: null, ...draft } }); }
    finally { [globalThis.fromUuidSync, globalThis.canvas] = before; }
  };
  const FULL = { triggerRegion: docs.trigger.uuid, source: { uuid: docs.origin.uuid } };
  it("a trap zone: its three regions in the order of events, its origin's image", () => with_("zone", FULL, app => {
    const { regions, image } = sceneElements(app);
    expect(regions.map(r => [r.doc.id, r.roles.join()])).toEqual([["t", "trigger"], ["o", "origin"], ["a", "area"]]);
    expect(image).toBe(docs.image);
    expect(sceneToolsContext(app)).toMatchObject({ regions: { locked: false }, image: { locked: false } });
  }));
  it("one region with two parts is listed once; a hazard has its area alone", () => {
    with_("zone", {}, app => expect(sceneElements(app).regions).toMatchObject([{ roles: ["trigger", "area"] }]));
    with_("zone", { ...FULL, source: { uuid: null }, variant: "hazard" }, app => expect(sceneElements(app).regions).toMatchObject([{ roles: ["area"] }]));
  });
  it("a chest, a door: nothing to edit, both greyed with the reason, until the trap has an effect area", () => {
    for ( const kind of ["container", "door"] ) {
      with_(kind, {}, app => expect(sceneToolsContext(app)).toEqual({ regions: { locked: true, tip: expect.stringContaining("NoRegion") }, image: { locked: true, tip: expect.stringContaining("NoImage") } }));
      with_(kind, { effectRegion: docs.area.uuid }, app => expect(sceneToolsContext(app)).toMatchObject({ regions: { locked: false }, image: { locked: true } }));
    }
  });
  it("another scene shown: greyed, that reason; a prototype has no row", () => {
    with_("zone", FULL, app => { globalThis.canvas = { ...globalThis.canvas, scene: {} };
      expect(sceneToolsContext(app)).toMatchObject({ regions: { locked: true, tip: expect.stringContaining("OtherScene") }, image: { locked: true } }); });
    with_("prototype", {}, app => expect(sceneToolsContext(app)).toBeNull());
  });
});

describe("a hazard's window (TRP-138)", () => {
  it("its own pill, pictogram and words, one part and no image button; a trap's says « trap »", async () => {
    const hazard = await context("zone", { variant: "hazard" }), trap = await context("zone");
    expect(hazard.is).toMatchObject({ hazard: true, origin: false });
    expect(trap.is).toMatchObject({ hazard: false, origin: true });
    expect([hazard.header.carrierIcon, trap.header.carrierIcon]).toEqual(["fa-solid fa-biohazard", "fa-solid fa-draw-polygon"]);
    expect(hazard.header.carrierLabel).toContain("HazardEditor.Pill");
    expect([hazard.words.arming, trap.words.arming]).toEqual([expect.stringContaining("HazardEditor.Arming"), expect.stringContaining("TrapEditor.Arming.Legend")]);
    expect(hazard.lists.failure.trigger).toContain("HazardEditor.Failure");
    expect(hazard.tools.image).toBeNull();
    expect(hazard.has.hidden ?? hazard.has.rearm ?? hazard.has.minSize).toBeUndefined();
  });
  it("one converted by an older version keeps its origin's part", async () => {
    expect((await context("zone", { variant: "hazard", source: { uuid: "Scene.s.Tile.gone" } })).is.origin).toBe(true);
  });
});

describe("nothing pointless (TRP-175)", () => {
  const list = (...names) => names.map((name, i) => ({ id: `a${i}`, name }));
  it("one activity: nothing to choose; several: a list, « Power » only with level bands", () => {
    expect([list(), list("Bolt"), list("Bolt (levels 1–4)")].map(l => strikeChoice(l, l[0]?.id ?? ""))).toEqual([null, null, null]);
    expect(strikeChoice(list("Bolt", "Blast"))).toBe("list");
    expect(strikeChoice(list("Bolt (levels 1–4)", "Bolt (levels 5–10)"))).toBe("tiers");
    expect(strikeChoice(list("Bolt"), "gone")).toBe("list");
  });
  it("a chest's or a door's menu never ungroups; one ungrouped before can be grouped; a zone has both", () => {
    const entries = (kind, linked) => lockTrapEntries({ kind, trap: { linked } }).map(e => e.label.includes("Unlock") ? "ungroup" : "group").join();
    expect(["container", "door", "zone"].map(k => [entries(k, true), entries(k, false)])).toEqual([["", "group"], ["", "group"], ["ungroup", "group"]]);
  });
});

describe("the public API (TRP-138)", () => {
  it("nothing in it turns a trap into a hazard or back; the conversion is a test function only", () => {
    const read = name => readFileSync(new URL(`../module/scripts/${name}`, import.meta.url), "utf8");
    expect(read("darsh-loot.mjs")).not.toMatch(/setHazard|hazardSet/);
    expect(read("runtime/testing.mjs")).toMatch(/hazardSet/);
  });
});

describe("the trap window's context", () => {
  it.each([["door", undefined], ["container", undefined], ["zone", true]])("%s: smallest creature shown: %s (TRP-22)", async (kind, shown) => {
    const { has, draft } = await context(kind);
    expect([has.minSize, has.failure]).toEqual([shown, true]);
    expect(draft.minSize).toBe("lg");
  });
});
