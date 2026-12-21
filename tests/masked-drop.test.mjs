import { describe, it, expect } from "vitest";
import { choosePile, takesDeposit } from "../module/scripts/core/drop.mjs";

// OBJ-48 (owner, 2026-12-21): a drop on the square of a disabled (out of play) pile or container never joins it.
describe("which pile a drop joins (OBJ-48)", () => {
  const masked = { id: "m", masked: true };
  const shown = { id: "s", masked: false };

  it("no pile: a new one", () => {
    expect(choosePile([])).toBeNull();
    expect(choosePile([], { gmOwnDrop: true })).toBeNull();
  });
  it("a visible pile is joined by anyone", () => {
    expect(choosePile([shown])).toBe("s");
    expect(choosePile([shown], { gmOwnDrop: true })).toBe("s");
  });
  it("a disabled pile alone: a player's drop makes its own pile", () => {
    expect(choosePile([masked])).toBeNull();
  });
  it("a disabled pile alone: the GM's own drop joins it, as before", () => {
    expect(choosePile([masked], { gmOwnDrop: true })).toBe("m");
  });
  it("both on one square: the visible one first, whatever the order", () => {
    expect(choosePile([masked, shown])).toBe("s");
    expect(choosePile([masked, shown], { gmOwnDrop: true })).toBe("s");
  });
});

describe("deposit into a disabled container (OBJ-48)", () => {
  it("a player does not see it", () => {
    expect(takesDeposit({ masked: true })).toBe(false);
  });
  it("the GM still may", () => {
    expect(takesDeposit({ masked: true, byGM: true })).toBe(true);
  });
  it("a container in play takes it", () => {
    expect(takesDeposit({ masked: false })).toBe(true);
  });
});
