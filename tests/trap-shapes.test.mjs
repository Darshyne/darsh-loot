/**
 * Lot 3c (TRP-07, TRP-11): the shapes of a new trap's effect area (core/trap-shapes.mjs), for n = 0, 1, 2 on square and hex
 * grids, and the documents `trapPlan` (runtime/trap-create.mjs) asks for: three regions and the origin's image (TRP-124), a tile hidden with its memo,
 * nothing written about the lock.
 */
import { describe, it, expect } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { TRAP_AREAS, DEFAULT_TRAP_AREA, areaReach, squareArea, squareOffsets, hexCubes, gridArea, areaCount }
  from "../module/scripts/core/trap-shapes.mjs";

installFakeFoundry();
let next = 0;
foundry.utils.randomID = () => `id${++next}`.padEnd(16, "x");
globalThis.CONST = { ...(globalThis.CONST ?? {}), REGION_VISIBILITY: { LAYER: 0 } };
const { trapPlan, hazardPlan, TRAP_ICON } = await import("../module/scripts/runtime/trap-create.mjs");
const { TRAP_ZONE } = await import("../module/scripts/adapter/trap-behavior.mjs");

const cubeDistance = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.s - b.s)) / 2;

describe("the world setting's sizes", () => {
  it("three choices, one around by default", () => {
    expect(Object.keys(TRAP_AREAS)).toEqual(["cell", "one", "two"]);
    expect(DEFAULT_TRAP_AREA).toBe("one");
  });
  it("a choice, a number 0–2, anything else the default", () => {
    expect([areaReach("cell"), areaReach("one"), areaReach("two")]).toEqual([0, 1, 2]);
    expect([areaReach(0), areaReach("2"), areaReach(1)]).toEqual([0, 2, 1]);
    for ( const bad of [undefined, null, "", "three", 3, -1, 1.5, "toString"] ) expect(areaReach(bad)).toBe(1);
  });
});

describe("square grid", () => {
  const center = { x: 550, y: 750 };   // the centre of space { i: 7, j: 5 } on a 100 px grid
  it.each([[0, 500, 700, 100], [1, 400, 600, 300], [2, 300, 500, 500]])("n = %i: a (2n + 1) square centred on the space", (n, x, y, side) => {
    expect(squareArea(center, n, 100)).toEqual({ type: "rectangle", x, y, width: side, height: side });
  });
  it.each([0, 1, 2])("n = %i: (2n + 1)² spaces, the centre first, none twice", n => {
    const cells = squareOffsets({ i: 7, j: 5 }, n);
    expect(cells).toHaveLength(areaCount(n));
    expect(cells[0]).toEqual({ i: 7, j: 5 });
    expect(new Set(cells.map(c => `${c.i}.${c.j}`)).size).toBe(cells.length);
    expect(cells.every(c => (Math.abs(c.i - 7) <= n) && (Math.abs(c.j - 5) <= n))).toBe(true);
  });
});

describe("hex grid", () => {
  it.each([[0, 1], [1, 7], [2, 19]])("n = %i: %i hexes, all within n steps, the centre first, none twice", (n, count) => {
    const center = { q: 3, r: -2 };
    const cubes = hexCubes(center, n);
    expect(cubes).toHaveLength(count);
    expect(areaCount(n, true)).toBe(count);
    expect(cubes[0]).toEqual({ q: 3, r: -2, s: -1 });
    expect(new Set(cubes.map(c => `${c.q}.${c.r}`)).size).toBe(count);
    expect(cubes.every(c => (c.q + c.r + c.s === 0) && (cubeDistance(c, cubes[0]) <= n))).toBe(true);
  });
  it("a core grid shape of offsets", () => {
    expect(gridArea([{ i: 1, j: 2, k: 9 }, { i: 1, j: 3 }])).toEqual({ type: "grid", offsets: [{ i: 1, j: 2 }, { i: 1, j: 3 }] });
  });
});

/** A scene with a square or hex grid, enough for `trapPlan`. */
function fakeScene(hexagonal=false) {
  const grid = { size: 100, sizeX: hexagonal ? 100 : 100, sizeY: hexagonal ? 116 : 100, isHexagonal: hexagonal, isGridless: false,
    getCube: ({ i, j }) => ({ q: j, r: i - j, s: -i }),
    cubeToOffset: ({ q, r }) => ({ i: r + q, j: q }) };
  return { uuid: "Scene.S", grid, levels: new Map([["L1", { elevation: { base: 20 } }]]) };
}
const place = { offset: { i: 7, j: 5 }, center: { x: 550, y: 750 } };

describe("the document of a new hazard (hazardPlan, TRP-137)", () => {
  it("one region, its area, carrying a hazard from birth: visible, any size, no trigger, no origin, no memo of a former trap", () => {
    const data = hazardPlan(fakeScene(), { place, n: 1, level: "L1", name: "Mould", actor: { uuid: "Actor.A" }, outOfPlay: true });
    expect(data).toMatchObject({ name: "Mould", levels: ["L1"], hidden: true, shapes: [{ type: "rectangle", x: 400, y: 600, width: 300, height: 300 }] });
    const [behavior] = data.behaviors;
    expect(behavior).toMatchObject({ type: TRAP_ZONE, name: "Mould", system: { label: "Mould", actor: "Actor.A", variant: "hazard", disarmable: false,
      triggerRegion: null, minSize: "tiny", hidden: { enabled: false, found: true } } });
    expect(behavior.system.source.uuid).toBeUndefined();
    expect(data.flags["darsh-loot"]).toEqual({ createdTrap: true, layout: { id: "area3", rotation: 0, length: null, anchor: { i: 7, j: 5, rows: 1, cols: 1 } } });
  });
  it("its layout follows the size asked for; the settings given are kept, never what a hazard cannot have", () => {
    const plan = (n, system) => hazardPlan(fakeScene(), { place, n, level: null, name: "Gas", actor: null, system });
    expect([0, 1, 2].map(n => plan(n).flags["darsh-loot"].layout.id)).toEqual(["single", "area3", "area5"]);
    const system = { disarmable: true, disarmDc: 17, variant: "trap", hidden: { enabled: true, dc: 12 }, triggerRegion: "Scene.S.Region.x" };
    expect(plan(0, system).behaviors[0].system).toMatchObject({ disarmable: true, disarmDc: 17, variant: "hazard", hidden: { enabled: false, dc: 12 }, triggerRegion: null });
    expect(system.variant).toBe("trap");
  });
});

describe("the documents of a new trap (trapPlan)", () => {
  it("one around: trigger square, 3 × 3 effect area carrying the trap, source region on the trigger with its hidden image", () => {
    const { tile, regions, ids } = trapPlan(fakeScene(), { place, n: 1, level: "L1", name: "Darts", img: "a.webp", actor: { uuid: "Actor.A" } });
    expect(regions).toHaveLength(3);
    const [trigger, effect, source] = regions;
    expect(trigger._id).toBe(ids.trigger);
    expect(trigger.shapes).toEqual([{ type: "rectangle", x: 500, y: 700, width: 100, height: 100 }]);
    expect(trigger.behaviors).toEqual([]);
    expect(effect.shapes).toEqual([{ type: "rectangle", x: 400, y: 600, width: 300, height: 300 }]);
    const [behavior] = effect.behaviors;
    expect(behavior.type).toBe(TRAP_ZONE);
    expect(behavior.system).toEqual({ label: "Darts", actor: "Actor.A", triggerRegion: `Scene.S.Region.${ids.trigger}`,
      source: { uuid: `Scene.S.Region.${ids.source}`, likeTrigger: true } });   // TRP-136: found with its trigger
    // TRP-124: the image is the source region's, the trigger has none.
    expect(source).toMatchObject({ _id: ids.source, color: "#8e6fc8", shapes: trigger.shapes, behaviors: [],
      flags: { "darsh-loot": { createdTrap: true, trapSource: true, tile: ids.tile } } });
    expect([trigger, effect].some(r => r.flags["darsh-loot"].tile)).toBe(false);
    // Born locked: nothing written about the lock (absent reads as locked, lot 3b). Born hidden: the schema's own default.
    expect(JSON.stringify(behavior)).not.toMatch(/linked|hidden/);
    expect(tile).toMatchObject({ _id: ids.tile, x: 550, y: 750, width: 100, height: 100, hidden: true, elevation: 20, levels: ["L1"],
      texture: { src: "a.webp", anchorX: 0.5, anchorY: 0.5 }, flags: { "darsh-loot": { concealedTile: false } } });
    expect(regions.every(r => (r.levels[0] === "L1") && (r.visibility === 0))).toBe(true);
  });
  it("lot 5: added settings (a prototype's) go on the behavior; the trap's own links win", () => {
    const system = { disarmDc: 17, actor: "Actor.X", hidden: { dc: 14 }, source: { uuid: "Scene.S.Tile.other", hidden: { dc: 11 } } };
    const { regions, ids } = trapPlan(fakeScene(), { place, n: 1, level: null, name: "Net", img: TRAP_ICON, actor: { uuid: "Actor.A" }, system });
    const b = regions[1].behaviors[0];
    expect(b.system).toMatchObject({ disarmDc: 17, actor: "Actor.A", hidden: { dc: 14 },
      source: { uuid: `Scene.S.Region.${ids.source}`, hidden: { dc: 11 } } });
    expect(system.source.uuid).toBe("Scene.S.Tile.other");   // the given object is not written into
  });
  it("lot 5 (TRP-42): a gesture's trap is born out of play — its regions hidden; otherwise shown", () => {
    const out = trapPlan(fakeScene(), { place, n: 1, level: null, name: "Net", img: TRAP_ICON, actor: null, outOfPlay: true });
    expect(out.regions.map(r => r.hidden)).toEqual([true, true, true]);
    const live = trapPlan(fakeScene(), { place, n: 1, level: null, name: "Net", img: TRAP_ICON, actor: null });
    expect(live.regions.map(r => r.hidden)).toEqual([false, false, false]);
  });

  it("the square alone: one region for trigger and effect area, no relay needed, and a source region of its own", () => {
    const { regions, ids } = trapPlan(fakeScene(), { place, n: 0, level: null, name: "Pit", img: TRAP_ICON, actor: null });
    expect(regions).toHaveLength(2);
    expect([regions[1]._id, regions[1].shapes]).toEqual([ids.source, regions[0].shapes]);
    expect(ids.effect).toBe(ids.trigger);
    expect(regions[0].behaviors[0].system.triggerRegion).toBeNull();
    expect(regions[0].levels).toEqual([]);
  });
  it("two around on a hex grid: the trigger one hex, the effect area 19 hexes, the tile the hex's size", () => {
    const { tile, regions } = trapPlan(fakeScene(true), { place, n: 2, level: null, name: "Gas", img: "g.webp", actor: null });
    expect(regions[0].shapes[0]).toEqual({ type: "grid", offsets: [{ i: 7, j: 5 }] });
    expect(regions[1].shapes[0].type).toBe("grid");
    expect(regions[1].shapes[0].offsets).toHaveLength(19);
    expect(regions[1].shapes[0].offsets[0]).toEqual({ i: 7, j: 5 });
    expect([tile.width, tile.height, tile.elevation]).toEqual([100, 116, 0]);
  });
});
