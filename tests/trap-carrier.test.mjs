/**
 * Lot 3c review: a new trap on a container or door is born clean, and a trap already there is not overwritten (core/trap-carrier.mjs).
 */
import { describe, it, expect } from "vitest";
import { carriesTrap, newTrapRefusal, carrierTrapFields, CARRIER_TRAP_MARKS, doorAt } from "../module/scripts/core/trap-carrier.mjs";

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
      animation: { mode: "auto", src: "" }, sound: { mode: "auto", src: "", volume: null },   // not those of an earlier trap on this object
      hidden: { enabled: true, found: false }, source: { uuid: null, likeTrigger: true, hidden: { enabled: true, found: false } }
    });
    expect(carrierTrapFields(undefined).actor).toBeNull();
  });
  it("an earlier trap's failed searches are cleared", () => {
    expect(CARRIER_TRAP_MARKS).toEqual(["trapTried", "sourceTried", "noTrapOut"]);
  });
});

describe("a trap dropped on a door (TRP-150)", () => {
  const door = (id, ax, ay, bx, by) => ({ id, ends: [{ x: ax, y: ay }, { x: bx, y: by }] });
  const doors = [door("near", 100, 0, 100, 100), door("far", 160, 0, 160, 100)];
  it("the nearest door within reach", () => {
    expect(doorAt({ x: 110, y: 50 }, doors, 35)?.id).toBe("near");
    expect(doorAt({ x: 131, y: 50 }, doors, 35)?.id).toBe("far");
  });
  it("the middle of the next square is not the door; nor is what lies past its end", () => {
    expect(doorAt({ x: 50, y: 50 }, doors, 35)).toBe(null);
    expect(doorAt({ x: 100, y: 140 }, doors, 35)).toBe(null);
    expect(doorAt({ x: 100, y: 50 }, [], 35)).toBe(null);
  });
});

describe("the DCs of its kind (TRP-150, TRP-168)", () => {
  it("an object takes the DCs of its trap's prototype token, never its state or its zones", () => {
    const kind = { enabled: true, disarmDc: 12, failure: "nothing", hidden: { enabled: false, found: true, skill: "inv", dc: 13 }, armed: false, effectRegion: "R" };
    const fields = carrierTrapFields("Actor.a", kind);
    expect(fields).toMatchObject({ actor: "Actor.a", disarmDc: 12, failure: "nothing", armed: true, effectRegion: null,
      hidden: { enabled: true, found: false, skill: "inv", dc: 13 } });
  });
  it("the effects of its zone come with it, once, its sound as loud; without an actor, the object keeps its own (TRP-212)", () => {
    const pick = (src, more) => ({ mode: "pick", src, ...more }), kind = { animation: pick("a.webm", { loop: true }), sound: pick("a.ogg", { loop: true, volume: 0.3, pause: 5 }), onTrap: { sound: pick("b.ogg") } };
    const fields = carrierTrapFields("Actor.a", kind);
    expect([fields.animation, fields.sound, "onTrap" in fields]).toEqual([pick("a.webm"), pick("a.ogg", { volume: 0.3 }), false]);
    expect(Object.keys(carrierTrapFields(null))).not.toEqual(expect.arrayContaining(["sound"]));
  });
  it("a kind that says nothing leaves the object's own", () => {
    expect(Object.keys(carrierTrapFields("Actor.a"))).not.toContain("disarmDc");
    expect(carrierTrapFields("Actor.a", null).hidden).toEqual({ enabled: true, found: false });
  });
});
