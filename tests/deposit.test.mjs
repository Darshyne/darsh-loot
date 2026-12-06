import { describe, it, expect } from "vitest";
import { canDeposit, DEPOSIT_MODES } from "../module/scripts/core/deposit.mjs";

describe("players' deposit (core/deposit.mjs)", () => {
  it("is off by default: no container takes a player's deposit", () => {
    expect(canDeposit({ mode: "off", marked: true })).toBe(false);
    expect(canDeposit({ mode: "off" })).toBe(false);
  });

  it("« marked » opens only the containers whose box is ticked", () => {
    expect(canDeposit({ mode: "marked", marked: true })).toBe(true);
    expect(canDeposit({ mode: "marked", marked: false })).toBe(false);
  });

  it("« all » opens every container", () => {
    expect(canDeposit({ mode: "all", marked: false })).toBe(true);
  });

  it("a ground pile follows the drop gesture, not the deposit setting", () => {
    expect(canDeposit({ mode: "off", pile: true, dropOn: true })).toBe(true);
    expect(canDeposit({ mode: "all", pile: true, dropOn: false })).toBe(false);
  });

  it("the GM's own gesture is never held back", () => {
    expect(canDeposit({ mode: "off", byGM: true })).toBe(true);
  });

  it("an unknown mode counts as off", () => {
    expect(canDeposit({ mode: "whatever", marked: true })).toBe(false);
    expect(DEPOSIT_MODES).toEqual(["off", "marked", "all"]);
  });
});
