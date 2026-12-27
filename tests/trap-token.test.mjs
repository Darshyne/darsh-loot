/**
 * The trap token (spec section 12, core/trap-token.mjs): what a dropped trap is born with (TRP-142, TRP-143).
 */
import { describe, it, expect } from "vitest";
import { bornTrap, effectOnOf } from "../module/scripts/core/trap-token.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";

describe("a trap dropped on the scene (TRP-143)", () => {
  it("hits whoever sets it off, with no region and no source of its own, armed and undiscovered", () => {
    expect(bornTrap(null)).toMatchObject({ enabled: true, effectOn: "opener", triggerRegion: null, effectRegion: null, linked: true, masked: false,
      armed: true, disarmed: false, destroyed: false, triggeredAt: null, hidden: { found: false }, source: { uuid: null, likeTrigger: true } });
  });
  it("keeps the settings of its actor's prototype token, never its state nor another trap's regions", () => {
    const prototype = { disarmDc: 19, rearm: "time", delay: 3, armed: false, disarmed: true, triggeredAt: 50, masked: true, triggerRegion: "Scene.a.Region.b",
      effectRegion: "Scene.a.Region.c", hidden: { dc: 17, found: true }, source: { uuid: "Scene.a.Tile.d", hidden: { found: true } } };
    const before = structuredClone(prototype);
    const born = bornTrap(prototype);
    expect(born).toMatchObject({ disarmDc: 19, rearm: "time", delay: 3, armed: true, disarmed: false, triggeredAt: null, masked: false,
      triggerRegion: null, effectRegion: null, hidden: { dc: 17, found: false }, source: { uuid: null, hidden: { found: false } } });
    expect(prototype).toEqual(before);
  });
  it("a prototype in plain sight stays so; its « own squares » choice too", () => {
    expect(bornTrap({ hidden: { enabled: false }, effectOn: "cells" })).toMatchObject({ hidden: { enabled: false, found: false }, effectOn: "cells" });
  });
  it("the choice is read back by the trap's settings; a trap token of 0.17, a wrong value: none", () => {
    expect(normalizeTrap(bornTrap(null)).effectOn).toBe("opener");
    expect(normalizeTrap({ enabled: true }).effectOn).toBeNull();
    expect(effectOnOf({ effectOn: "somewhere" })).toBeNull();
    expect(effectOnOf(null)).toBeNull();
  });
});
