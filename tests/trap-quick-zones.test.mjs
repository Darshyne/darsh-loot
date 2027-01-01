/** TRP-230, TRP-231, TRP-235: the squares of the quick zones — what a click does, what a region's shapes are, what « Confirm » writes. */
import { describe, expect, it } from "vitest";
import { clickSquare, emptyZone, freeCellAt, planZones, sameZone, shapesOf, squareGroups, zoneOf } from "../module/scripts/core/trap-quick-zones.mjs";

const SQUARE = { kind: "square", size: 100 }, HEX = { kind: "hex", size: 100 }, FREE = { kind: "gridless", size: 100 };
const rect = (x, y, width, height, more={}) => ({ type: "rectangle", x, y, width, height, anchorX: 0, anchorY: 0, rotation: 0, ...more });
const circle = { type: "circle", x: 50, y: 50, radius: 150 };
const zone = (...cells) => ({ cells: new Set(cells), solid: [] });
const cells = z => [...z.cells].sort();

describe("the squares a region's shapes are", () => {
  it("rectangles on the grid, grid shapes, and several of them", () => {
    expect(cells(zoneOf([rect(200, 100, 200, 100), { type: "grid", offsets: [{ i: 5, j: 5 }] }], SQUARE))).toEqual(["1,2", "1,3", "5,5"]);
  });
  it.each([[90, ["0,3", "1,3"]], [180, ["1,2", "1,3"]], [270, ["2,4", "3,4"]], [360, ["2,4", "2,5"]], [-90, ["2,4", "3,4"]]])("a rectangle turned %i degrees with its token", (rotation, want) => {
    const at = { 90: [400, 0], 180: [400, 200], 270: [400, 400], 360: [400, 200], [-90]: [400, 400] }[rotation];
    expect(cells(zoneOf([rect(at[0], at[1], 200, 100, { rotation })], SQUARE))).toEqual(want);
  });
  it("beside the grid, at an angle, a circle, a hole: kept as they are", () => {
    for ( const s of [rect(150, 100, 100, 100), rect(0, 0, 100, 100, { rotation: 45 }), rect(0, 0, 150, 100), circle] ) expect(zoneOf([s], SQUARE)).toEqual({ cells: new Set(), solid: [s] });
    const holed = [rect(0, 0, 300, 300), rect(100, 100, 100, 100, { hole: true })];
    expect(zoneOf(holed, SQUARE)).toEqual({ cells: new Set(), solid: holed });
  });
  it("hexes come from grid shapes alone; without a grid, squares are counted from their own corner", () => {
    expect(cells(zoneOf([{ type: "grid", offsets: [{ i: 1, j: 2 }] }], HEX))).toEqual(["1,2"]);
    expect(zoneOf([rect(0, 0, 100, 100)], HEX).solid).toHaveLength(1);
    expect(cells(zoneOf([rect(33, 47, 200, 100)], FREE))).toEqual(["133,47", "33,47"]);
  });
  it.each([["square", SQUARE, zone("0,0", "0,1", "1,0", "7,3")], ["hex", HEX, zone("0,0", "4,1")], ["gridless", FREE, zone("10,20", "333,47")]])("%s: written then read, the same squares", (name, frame, z) => {
    expect(sameZone(zoneOf(shapesOf(z, frame), frame), z)).toBe(true);
  });
  it("as few shapes as possible, the solid ones first", () => {
    expect(shapesOf({ cells: new Set(["0,0", "0,1", "1,0", "1,1"]), solid: [circle] }, SQUARE)).toEqual([circle, expect.objectContaining({ x: 0, y: 0, width: 200, height: 200 })]);
  });
});

it("a square clicked in a hole is written after it: the core takes the shapes in order, so it fills the hole", () => {
  const holed = [rect(0, 0, 300, 300), rect(100, 100, 100, 100, { hole: true })];
  expect(shapesOf({ cells: new Set(["1,1"]), solid: holed }, SQUARE)).toEqual([...holed, expect.objectContaining({ x: 100, y: 100, width: 100, height: 100 })]);
});

describe("one click", () => {
  const start = { trigger: zone("0,0"), effect: emptyZone() };
  const press = (zones, choice, k, covered) => clickSquare(zones, choice, k, covered).zones;
  it("adds, and takes away what the square has already", () => {
    const two = press(start, "trigger", "0,1");
    expect(cells(two.trigger)).toEqual(["0,0", "0,1"]);
    expect(cells(press(two, "trigger", "0,1").trigger)).toEqual(["0,0"]);
    expect(cells(start.trigger)).toEqual(["0,0"]);   // the former state is kept for Ctrl+Z
  });
  it("« Effect » on a trigger square makes it both, again leaves it trigger", () => {
    const both = press(start, "effect", "0,0");
    expect([cells(both.trigger), cells(both.effect)]).toEqual([["0,0"], ["0,0"]]);
    expect([cells(press(both, "effect", "0,0").trigger), cells(press(both, "effect", "0,0").effect)]).toEqual([["0,0"], []]);
  });
  it("« both » completes a square that has one, and empties one that has both", () => {
    const both = press(start, "both", "0,0");
    expect(cells(both.effect)).toEqual(["0,0"]);
    const none = press(both, "both", "0,0");
    expect([none.trigger.cells.size, none.effect.cells.size]).toEqual([0, 0]);
  });
  it("a square inside a solid shape is never taken away; the other part can be added to it", () => {
    const zones = { trigger: { cells: new Set(), solid: [circle] }, effect: emptyZone() };
    expect(clickSquare(zones, "trigger", "0,0", { trigger: true })).toEqual({ solid: "trigger" });
    expect(cells(press(zones, "both", "0,0", { trigger: true }).effect)).toEqual(["0,0"]);
  });
  it("without a grid: the square already there, else one centred on the click", () => {
    expect(freeCellAt({ x: 120, y: 40 }, [zone("33,20")], 100)).toBe("33,20");
    expect(freeCellAt({ x: 500, y: 400 }, [zone("33,20")], 100)).toBe("450,350");
  });
});

it("the drawing's groups: each square once, by what it is", () => {
  const groups = squareGroups({ trigger: { cells: new Set(["0,0", "0,1"]), solid: [circle] }, effect: { cells: new Set(["0,1", "0,2"]), solid: [circle] } });
  expect(groups.map(g => [g.parts.join("+"), [...g.cells].join(" "), g.solid.length])).toEqual([["trigger", "0,0", 0], ["effect", "0,2", 0], ["trigger+effect", "0,1", 1]]);
});

describe("what « Confirm » writes", () => {
  const own = zone("0,0"), none = { trigger: null, effect: null };
  const plan = (before, after, regions=none, mine=own) => planZones({ before, after, regions, own: mine });
  const Z = (trigger, effect=emptyZone()) => ({ trigger, effect });
  it("nothing changed: nothing", () => expect(plan(Z(own), Z(zone("0,0")))).toBeNull());
  it("no trigger square left: refused", () => expect(plan(Z(own), Z(emptyZone(), zone("1,1")))).toEqual({ refused: "trigger" }));
  it("a region for the trigger, the effect as it was", () => expect(plan(Z(own), Z(zone("0,0", "0,1")))).toEqual({ reshape: [], create: [["trigger"]], drop: null, hits: null }));
  it("the same squares for both, no region before: one region", () => {
    expect(plan(Z(own), Z(zone("0,0", "0,1"), zone("0,1", "0,0")))).toEqual({ reshape: [], create: [["trigger", "effect"]], drop: null, hits: "zone" });
  });
  it("different squares: two regions", () => expect(plan(Z(own), Z(zone("0,1"), zone("0,2"))).create).toEqual([["trigger"], ["effect"]]));
  it("an effect on the token's own squares needs no region", () => expect(plan(Z(own), Z(own, zone("0,0")))).toEqual({ reshape: [], create: [], drop: null, hits: "cells" }));
  it("the trap's regions are reshaped; one drawn on its own squares stays", () => {
    const regions = { trigger: "T", effect: "E" };
    expect(plan(Z(zone("0,1"), zone("0,2")), Z(own, zone("0,0")), regions)).toEqual({ reshape: [{ region: "T", part: "trigger" }, { region: "E", part: "effect" }], create: [], drop: null, hits: null });
  });
  it("no effect square left: its region goes, whoever sets it off is hit", () => {
    expect(plan(Z(own, zone("0,2")), Z(own), { trigger: null, effect: "E" })).toEqual({ reshape: [], create: [], drop: "E", hits: "opener" });
  });
  describe("one region that was both", () => {
    const regions = { trigger: "B", effect: "B" }, before = Z(zone("0,1"), zone("0,1"));
    it("still both: reshaped once", () => expect(plan(before, Z(zone("0,1", "0,2"), zone("0,2", "0,1")), regions)).toEqual({ reshape: [{ region: "B", part: "trigger" }], create: [], drop: null, hits: null }));
    it("the effect alone changed: it gets its own, the region is not touched", () => expect(plan(before, Z(zone("0,1"), zone("0,2")), regions)).toEqual({ reshape: [], create: [["effect"]], drop: null, hits: "zone" }));
    it("the trigger alone changed: the effect keeps its squares in its own", () => expect(plan(before, Z(zone("0,2"), zone("0,1")), regions)).toEqual({ reshape: [{ region: "B", part: "trigger" }], create: [["effect"]], drop: null, hits: "zone" }));
    it("no effect left: the region stays the trigger's", () => expect(plan(before, Z(zone("0,1")), regions)).toEqual({ reshape: [], create: [], drop: null, hits: "opener" }));
  });
  it("a chest or a door: its effect area alone, without a trigger to ask for", () => {
    expect(plan(Z(emptyZone()), Z(emptyZone(), zone("0,1")), none, null)).toEqual({ reshape: [], create: [["effect"]], drop: null, hits: "zone" });
    expect(plan(Z(emptyZone(), zone("0,1")), Z(emptyZone()), { trigger: null, effect: "E" }, null)).toEqual({ reshape: [], create: [], drop: "E", hits: "opener" });
  });
});
