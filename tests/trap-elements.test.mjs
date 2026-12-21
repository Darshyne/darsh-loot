import { describe, it, expect } from "vitest";
import { describeElement, ELEMENT_TYPES } from "../module/scripts/core/trap-elements.mjs";

describe("trap elements in words (TRP-63)", () => {
  it("a region's box in squares, its name trimmed, its levels", () => {
    expect(describeElement({ type: "Region", name: " Slab ", width: 200, height: 100, gridSize: 100, levels: ["Crypt", "", "Hall"] }))
      .toEqual({ type: "Region", name: "Slab", cells: { w: 2, h: 1 }, level: "Crypt, Hall" });
  });
  it("never less than one square; rounded to the nearest", () => {
    expect(describeElement({ type: "Tile", width: 30, height: 140, gridSize: 100 }).cells).toEqual({ w: 1, h: 1 });
    expect(describeElement({ type: "Tile", width: 260, height: 340, gridSize: 100 }).cells).toEqual({ w: 3, h: 3 });
  });
  it("no size for a wall, without a grid or without a box", () => {
    expect(describeElement({ type: "Wall", width: 100, height: 100, gridSize: 100 }).cells).toBeNull();
    expect(describeElement({ type: "Region", width: 100, height: 100, gridSize: 0 }).cells).toBeNull();
    expect(describeElement({ type: "Region", gridSize: 100 }).cells).toBeNull();
    expect(describeElement().name).toBe("");
  });
  it("what each part may be picked on", () => {
    expect(ELEMENT_TYPES.trigger).toEqual(["Region"]);
    expect(ELEMENT_TYPES.origin).toEqual(["Region", "Tile"]);
    expect(ELEMENT_TYPES.area).toEqual(["Region"]);
  });
});
