/**
 * The trap token (spec section 12, core/trap-token.mjs): what a dropped trap is born with (TRP-142, TRP-143).
 */
import { describe, it, expect } from "vitest";
import { bornTrap, effectOnOf, partField, partChoice, partChoices, turnBy } from "../module/scripts/core/trap-token.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";
import { trapEdges } from "../module/scripts/core/trap-group.mjs";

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
  it("the attack's own area is one of the choices, offered first when the attack has one (TRP-157)", () => {
    expect(effectOnOf({ effectOn: "attack" })).toBe("attack");
    expect([partChoice("effect", "attack", false), partChoice("effect", "attack", true), partChoice("trigger", "attack", false)]).toEqual(["attack", "zone", "cells"]);
    expect([partChoices("effect", true), partChoices("effect"), partChoices("trigger", true)])
      .toEqual([["attack", "opener", "cells", "draw"], ["opener", "cells", "draw"], ["cells", "draw"]]);
  });
  it("a model's direction is not carried to a new scene (TRP-165)", () => {
    expect(normalizeTrap(bornTrap({ effectOn: "attack", direction: 90 }))).toMatchObject({ effectOn: "attack", direction: null });
  });
});

describe("grouped or free (TRP-145)", () => {
  const trap = over => ({ kind: "token", elements: [{ uuid: "T", documentName: "Token" }, { uuid: "R", documentName: "Region" }], ...over });
  it("grouped: moves and changes level with its token; ungrouped: neither", () => {
    for ( const onlyLinked of [true, false] ) {
      expect(trapEdges([trap({ linked: true, free: true })], { onlyLinked }).get("T")).toEqual(new Set(["R"]));
      expect(trapEdges([trap({ linked: false, free: true })], { onlyLinked }).size).toBe(0);
    }
  });
  it("another ungrouped trap still changes level as a whole (TRP-12)", () => {
    expect(trapEdges([trap({ linked: false })], { onlyLinked: false }).size).toBe(2);
  });
  it("how far the token turned, by the shorter way", () => {
    expect([turnBy(0, 90), turnBy(350, 10), turnBy(10, 350), turnBy(90, 90), turnBy(undefined, 180)]).toEqual([90, 20, -20, 0, 180]);
  });
  it("the setting of each part", () => {
    expect([partField("trigger"), partField("effect")]).toEqual(["triggerRegion", "effectRegion"]);
  });
});
