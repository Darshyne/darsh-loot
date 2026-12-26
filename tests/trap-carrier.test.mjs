/**
 * Lot 3c review: a new trap on a container or door is born clean, and a trap already there is not overwritten (core/trap-carrier.mjs).
 */
import { describe, it, expect } from "vitest";
import { carriesTrap, newTrapRefusal, carrierTrapFields, CARRIER_TRAP_MARKS } from "../module/scripts/core/trap-carrier.mjs";

describe("does the object already carry a trap? (TRP-110)", () => {
  it.each([
    ["none", undefined, false],
    ["switched off, or deleted", { enabled: false, armed: true }, false],
    ["armed", { enabled: true, armed: true }, true],
    ["disarmed", { enabled: true, armed: false, disarmed: true }, true],
    ["gone off, never rearmed", { enabled: true, armed: false, rearm: "never" }, true],
    ["out of play", { enabled: true, armed: true, masked: true }, true],
    ["a door's flag with only its state written", { armed: true }, false]
  ])("%s", (_, trap, carries) => {
    expect(carriesTrap(trap)).toBe(carries);
  });
});

describe("may the object take a new trap? (TRP-110, OBJ-50)", () => {
  it.each([
    ["a chest or a door without a trap", { trap: { enabled: false } }, null],
    ["nothing given", undefined, null],
    ["one that carries a trap", { trap: { enabled: true, disarmed: true } }, "trapped"],
    ["a ground pile", { trap: { enabled: false }, pile: true }, "pile"],
    ["a pile trapped in an older world: its own trap is the reason", { trap: { enabled: true }, pile: true }, "trapped"]
  ])("%s", (_, object, refusal) => {
    expect(newTrapRefusal(object)).toBe(refusal);
  });
});

describe("the new trap's fields", () => {
  it("armed, hidden, locked, clean state, no effect area, the object as origin", () => {
    expect(carrierTrapFields("Actor.A")).toEqual({
      enabled: true, actor: "Actor.A", effectRegion: null, armed: true, disarmed: false, triggeredAt: null, linked: true,
      hidden: { enabled: true, found: false }, source: { uuid: null, likeTrigger: true, hidden: { enabled: true, found: false } }
    });
    expect(carrierTrapFields(undefined).actor).toBeNull();
  });
  it("an earlier trap's failed searches are cleared", () => {
    expect(CARRIER_TRAP_MARKS).toEqual(["trapTried", "sourceTried", "noTrapOut"]);
  });
});
