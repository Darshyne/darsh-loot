import { describe, it, expect } from "vitest";
import { shouldEndTrapCombat } from "../module/scripts/core/trap-combat.mjs";

const pc = { player: true, hostile: false, defeated: false };
const orc = { player: false, hostile: true, defeated: false };

describe("TRP-59 — a combat started by a trap ends by itself", () => {
  it("ends when only characters are in it", () => {
    expect(shouldEndTrapCombat({ startedByTrap: true, combatants: [pc, pc] })).toBe(true);
  });
  it("ends when the creature that triggered it is not hostile", () => {
    expect(shouldEndTrapCombat({ startedByTrap: true, combatants: [pc, { player: false, hostile: false, defeated: false }] })).toBe(true);
  });
  it("stays when a living hostile creature is in it", () => {
    expect(shouldEndTrapCombat({ startedByTrap: true, combatants: [pc, orc] })).toBe(false);
  });
  it("ends when the hostile creature is defeated", () => {
    expect(shouldEndTrapCombat({ startedByTrap: true, combatants: [pc, { ...orc, defeated: true }] })).toBe(true);
  });
  it("never ends a combat the trap did not start", () => {
    expect(shouldEndTrapCombat({ startedByTrap: false, combatants: [pc] })).toBe(false);
  });
  it("a hostile player-owned token is not an enemy of the characters", () => {
    expect(shouldEndTrapCombat({ startedByTrap: true, combatants: [{ player: true, hostile: true, defeated: false }] })).toBe(true);
  });
});
