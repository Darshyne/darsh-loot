import { describe, it, expect } from "vitest";
import { spottedMark, spottedFor } from "../module/scripts/core/discovery-ping.mjs";

// Taken from darsh-loot#23 (JRII972), OBJ-47.
describe("discovery ping (OBJ-47)", () => {
  it("« finder »: the character's owners; « table »: everyone", () => {
    const finder = spottedMark("finder", ["a", "a", "b"]);
    expect(finder).toEqual({ all: false, users: ["a", "b"] });
    expect(spottedFor(finder, "a")).toBe(true);
    expect(spottedFor(finder, "c")).toBe(false);
    expect(spottedFor(spottedMark("table", ["a"]), "c")).toBe(true);
  });
  it("the GM always sees it; without a mark, nobody", () => {
    expect(spottedFor(spottedMark("finder", []), "gm", true)).toBe(true);
    expect(spottedFor(undefined, "gm", true)).toBe(false);
  });
  it("an unknown setting value falls back to the finder's players", () => {
    expect(spottedMark("???", ["a"])).toEqual({ all: false, users: ["a"] });
  });
});
