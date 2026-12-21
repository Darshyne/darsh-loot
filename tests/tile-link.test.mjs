import { describe, it, expect } from "vitest";
import { fitsTile, shiftElevation, sameLevels } from "../module/scripts/core/tile-link.mjs";

describe("lien zone ↔ tuile", () => {
  const rect = { x: 100, y: 100, width: 200, height: 200 };
  it("un contour tracé dans l'image est la zone de la tuile", () => {
    expect(fitsTile({ x: 110, y: 105, width: 180, height: 190 }, rect)).toBe(true);
    expect(fitsTile({ x: 99, y: 99, width: 202, height: 202 }, rect)).toBe(true);
  });
  it("une région dessinée autour, ou bien plus petite, ne l'est pas", () => {
    expect(fitsTile({ x: 50, y: 50, width: 300, height: 300 }, rect)).toBe(false);
    expect(fitsTile({ x: 150, y: 150, width: 40, height: 40 }, rect)).toBe(false);
  });
});

describe("the zone follows its tile (2026-11-27)", () => {
  it("an elevation range moves with the tile; a side without a limit keeps none", () => {
    expect(shiftElevation({ bottom: 0, top: 10 }, 20)).toEqual({ bottom: 20, top: 30 });
    expect(shiftElevation({ bottom: null, top: null }, 20)).toEqual({ bottom: null, top: null });
    expect(shiftElevation(undefined, 20)).toEqual({ bottom: null, top: null });
  });
  it("the same levels, whatever their order", () => {
    expect(sameLevels(["a", "b"], new Set(["b", "a"]))).toBe(true);
    expect(sameLevels(["a"], ["b"])).toBe(false);
    expect(sameLevels([], undefined)).toBe(true);
  });
});
