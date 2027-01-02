import { describe, it, expect, vi } from "vitest";
import { configureDisarmTools, disarmCheckOf, disarmCheckChoices, disarmSucceeds, hasDisarmDc, disarmToolCategory } from "../module/scripts/core/trap-disarm.mjs";
import { normalizeTrap, trapChecks, TRAP_DEFAULTS } from "../module/scripts/core/traps.mjs";

import { configureHiddenSkills } from "../module/scripts/core/hidden.mjs";
import { rollDisarm } from "../module/scripts/runtime/trap-roll.mjs";

describe("lot 3e (TRP-89): a trap's disarm check", () => {
  it("thieves' tools by default or for an invalid check, Arcana when set", () => {
    expect(TRAP_DEFAULTS.disarmCheck).toBe("thief");
    expect(disarmCheckOf({})).toBe("thief");
    expect(disarmCheckOf(null)).toBe("thief");
    expect(disarmCheckOf({ disarmCheck: "arc" })).toBe("arc");
    expect(disarmCheckOf({ disarmCheck: "invalid" })).toBe("thief");
  });

  it("a door or token trap keeps its check through normalizeTrap; one made before lot 3e reads thieves' tools", () => {
    expect(normalizeTrap({ enabled: true, disarmCheck: "arc", disarmDc: 17 })).toMatchObject({ disarmCheck: "arc", disarmDc: 17 });
    expect(normalizeTrap({ enabled: true, disarmDc: 12 }).disarmCheck).toBe("thief");
  });

  it("schema choices are full i18n keys", () => {
    expect(disarmCheckChoices()).toMatchObject({ thief: "DLO.TrapZone.DisarmCheck.Thief", arc: "DND5E.SkillArc" });
  });

  it("groups configured tools by D&D5e category and keeps extension tools available under Other", () => {
    configureDisarmTools(() => ({
      smith: {}, lute: {}, dice: {}, thief: {}, custom: {}, moduleArt: { type: "art" }, moduleGame: { category: "game" }, moduleMusic: { type: "music" }
    }), () => "Tool");
    expect(["thief", "smith", "dice", "lute", "custom", "moduleArt", "moduleGame", "moduleMusic"].map(disarmToolCategory))
      .toEqual(["other", "artisan", "games", "instrument", "other", "artisan", "games", "instrument"]);
  });
});

describe("TRP-176: a trap with no DC to disarm it", () => {
  it("any roll succeeds, even below 1; a trap with a DC compares", () => {
    for ( const disarmDc of [null, 1] ) expect([-2, 0, 20].map(n => disarmSucceeds({ disarmDc }, n))).toEqual([true, true, true]);
    expect([11, 12].map(n => disarmSucceeds({ disarmDc: 12 }, n))).toEqual([false, true]);
    expect([null, 1, 2].map(disarmDc => hasDisarmDc({ disarmDc }))).toEqual([false, false, true]);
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

it("rolls the chosen skill or the default tools at the same DC", () => {
  const actor = { rollSkill: vi.fn(), rollToolCheck: vi.fn() };
  configureHiddenSkills(() => ({ slt: { label: "DND5E.SkillSlt" } }));
  configureDisarmTools(() => ({ smith: { ability: "str" } }), () => "Smith's tools");
  rollDisarm(actor, normalizeTrap({ disarmCheck: "smith", disarmDc: 16 }));
  expect(actor.rollToolCheck).toHaveBeenCalledWith({ tool: "smith", target: 16 }, { configure: false });
  rollDisarm(actor, { disarmCheck: "slt", disarmDc: 16 });
  rollDisarm(actor, { disarmDc: 16 });
  expect(actor.rollSkill).toHaveBeenCalledWith({ skill: "slt", target: 16 }, { configure: false });
  expect(actor.rollToolCheck).toHaveBeenCalledWith({ tool: "thief", target: 16 }, { configure: false });
});
