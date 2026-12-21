/**
 * Lot 3d — hazards (TRP-53 to TRP-56, TRP-87): the pure rules of core/hazards.mjs.
 */
import { describe, it, expect } from "vitest";
import { isHazard, disarmRefused, turnKey, hitDue, hitsAfter, hazardChanges, NO_HITS } from "../module/scripts/core/hazards.mjs";

describe("hazard variant", () => {
  it("only `variant: hazard` is a hazard; a trap without the field stays a trap", () => {
    expect(isHazard({ variant: "hazard" })).toBe(true);
    expect(isHazard({ variant: "trap" })).toBe(false);
    expect(isHazard({})).toBe(false);
    expect(isHazard(null)).toBe(false);
  });

  it("a hazard refuses disarming unless its box is ticked (off by default, TRP-56); a trap never refuses here", () => {
    expect(disarmRefused({ variant: "hazard" })).toBe(true);
    expect(disarmRefused({ variant: "hazard", disarmable: false })).toBe(true);
    expect(disarmRefused({ variant: "hazard", disarmable: true })).toBe(false);
    expect(disarmRefused({ variant: "trap", disarmable: false })).toBe(false);
    expect(disarmRefused({})).toBe(false);
  });
});

describe("once per turn", () => {
  const combat = { id: "c1", round: 2, turn: 3, started: true };

  it("the key of a turn: combat, round, turn; none out of combat", () => {
    expect(turnKey(combat)).toBe("c1:2:3");
    expect(turnKey(null)).toBe(null);
    expect(turnKey({ ...combat, started: false })).toBe(null);
  });

  it("out of combat every entry counts (TRP-87), nothing is written", () => {
    expect(hitDue({ turn: "c1:2:3", ids: ["t1"] }, "t1", null)).toBe(true);
    expect(hitsAfter(NO_HITS, "t1", null)).toBe(null);
  });

  it("in combat a token is hit once per turn: entering then starting its turn in the same turn counts once (TRP-54)", () => {
    const key = turnKey(combat);
    expect(hitDue(NO_HITS, "t1", key)).toBe(true);
    const after = hitsAfter(NO_HITS, "t1", key);
    expect(after).toEqual({ turn: key, ids: ["t1"] });
    expect(hitDue(after, "t1", key)).toBe(false);
  });

  it("another creature in the same turn is hit too; the first one is still remembered", () => {
    const key = "c1:2:3";
    const both = hitsAfter(hitsAfter(NO_HITS, "t1", key), "t2", key);
    expect(both.ids).toEqual(["t1", "t2"]);
    expect(hitDue(both, "t1", key)).toBe(false);
    expect(hitDue(both, "t2", key)).toBe(false);
  });

  it("the next turn starts a fresh list: the same creature is due again", () => {
    const old = { turn: "c1:2:3", ids: ["t1", "t2"] };
    expect(hitDue(old, "t1", "c1:2:4")).toBe(true);
    expect(hitsAfter(old, "t1", "c1:2:4")).toEqual({ turn: "c1:2:4", ids: ["t1"] });
  });

  it("no token, no hit", () => {
    expect(hitDue(NO_HITS, null, "c1:1:0")).toBe(false);
    expect(hitsAfter(NO_HITS, "", "c1:1:0")).toBe(null);
  });
});

describe("making a hazard", () => {
  it("visible from the start, any size, not disarmable by default, memory cleared (TRP-53, TRP-56)", () => {
    expect(hazardChanges()).toEqual({ variant: "hazard", disarmable: false, hazardHits: { turn: "", ids: [] },
      "hidden.enabled": false, "hidden.found": true, minSize: "tiny" });
    expect(hazardChanges({ disarmable: true }).disarmable).toBe(true);
  });

  it("back to a trap: the variant and the box only, the rest of its settings untouched", () => {
    expect(hazardChanges({ hazard: false })).toEqual({ variant: "trap", disarmable: false, hazardHits: { turn: "", ids: [] } });
  });
});
