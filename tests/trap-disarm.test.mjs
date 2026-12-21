import { describe, it, expect } from "vitest";
import { DISARM_CHECKS, disarmCheckOf, disarmCheckChoices } from "../module/scripts/core/trap-disarm.mjs";
import { normalizeTrap, trapChecks, TRAP_DEFAULTS } from "../module/scripts/core/traps.mjs";

describe("lot 3e (TRP-89): a trap's disarm check", () => {
  it("thieves' tools by default, Arcana when set, anything else is thieves' tools", () => {
    expect(TRAP_DEFAULTS.disarmCheck).toBe("thief");
    expect(disarmCheckOf({})).toBe("thief");
    expect(disarmCheckOf(null)).toBe("thief");
    expect(disarmCheckOf({ disarmCheck: "arc" })).toBe("arc");
    expect(disarmCheckOf({ disarmCheck: "slt" })).toBe("thief");
  });

  it("a door or token trap keeps its check through normalizeTrap; one made before lot 3e reads thieves' tools", () => {
    expect(normalizeTrap({ enabled: true, disarmCheck: "arc", disarmDc: 17 })).toMatchObject({ disarmCheck: "arc", disarmDc: 17 });
    expect(normalizeTrap({ enabled: true, disarmDc: 12 }).disarmCheck).toBe("thief");
  });

  it("schema choices are full i18n keys", () => {
    expect(Object.keys(DISARM_CHECKS)).toEqual(["thief", "arc"]);
    expect(disarmCheckChoices()).toEqual({ thief: "DLO.TrapZone.DisarmCheck.Thief", arc: "DND5E.SkillArc" });
  });
});

describe("lot 3e: the DMG's Arcana check is not read as spotting or disarming", () => {
  // The Fire Casting Statue (installed dnd-dungeon-masters-guide, read 2026-12-21): Perception DC 10 finds the glyph, Arcana DC 15
  // (a Study action, once the glyph is found) tells what it means, Perception DC 15 finds the plate; defacing the glyph disarms it,
  // with no check. The Arcana check neither spots nor disarms the trap.
  it("the statue keeps Perception 10, and disarms with no check (DC 1, a failure does nothing)", () => {
    const text = "[[/check DC prc 10]] … [[/check arc 15]] … [[/check prc 15]]";
    expect(trapChecks([text])).toEqual({ hidden: { skill: "prc", dc: 10 }, disarmDc: 1, failure: "nothing" });
  });

  it("an Arcana check alone is not a spotting check", () => {
    expect(trapChecks(["[[/check arc 12]]"])).toBeNull();
  });
});
