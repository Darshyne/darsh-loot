/**
 * Lot 3c review: a new trap on a container or door is born clean, and a live trap there is not overwritten (core/trap-carrier.mjs).
 */
import { describe, it, expect } from "vitest";
import { carrierTrapLive, carrierTrapFields, CARRIER_TRAP_MARKS } from "../module/scripts/core/trap-carrier.mjs";

describe("is the object's trap still live?", () => {
  it.each([
    ["none", undefined, false],
    ["switched off", { enabled: false }, false],
    ["armed", { enabled: true, armed: true }, true],
    ["disarmed", { enabled: true, armed: true, disarmed: true }, false],
    ["gone off, never rearmed", { enabled: true, armed: false, rearm: "never" }, false],
    ["gone off, the GM rearms it", { enabled: true, armed: false, rearm: "gm" }, true],
    ["gone off, rearms with time", { enabled: true, armed: false, rearm: "time" }, true],
    ["a door's flag with no rearm written", { enabled: true, armed: false }, false]
  ])("%s", (_, trap, live) => {
    expect(carrierTrapLive(trap)).toBe(live);
  });
});

describe("the new trap's fields", () => {
  it("armed, hidden, locked, clean state, no effect area, the object as origin", () => {
    expect(carrierTrapFields("Actor.A")).toEqual({
      enabled: true, actor: "Actor.A", effectRegion: null, armed: true, disarmed: false, triggeredAt: null, linked: true,
      hidden: { enabled: true, found: false }, source: { uuid: null, hidden: { enabled: true, found: false } }
    });
    expect(carrierTrapFields(undefined).actor).toBeNull();
  });
  it("an earlier trap's failed searches are cleared", () => {
    expect(CARRIER_TRAP_MARKS).toEqual(["trapTried", "sourceTried"]);
  });
});
