/**
 * A door or a token trap put out of play (lot 3a-4: `flags.darsh-loot.trap.masked`) reads as out of play through its handle. Its
 * settings go through core/traps.mjs `normalizeTrap`, which used to drop the flag: `trapMasked` was always false for them.
 */
import { describe, it, expect } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";

installFakeFoundry();
foundry.utils.deepClone = value => structuredClone(value);
const { trapHandle, trapMasked } = await import("../module/scripts/adapter/trapped.mjs");

const door = trap => ({ documentName: "Wall", id: "w", uuid: "Scene.s.Wall.w", door: 1, parent: { regions: [], tiles: [] },
  flags: { "darsh-loot": { trap } }, getFlag(scope, key) { return this.flags[scope]?.[key]; } });

describe("a door trap out of play", () => {
  it("normalizeTrap keeps the flag, false when absent", () => {
    expect(normalizeTrap({ masked: true }).masked).toBe(true);
    expect(normalizeTrap({}).masked).toBe(false);
  });

  it("its handle reads as out of play, and back in play when the flag goes", () => {
    expect(trapMasked(trapHandle(door({ enabled: true, masked: true })))).toBe(true);
    expect(trapMasked(trapHandle(door({ enabled: true, masked: false })))).toBe(false);
    expect(trapMasked(trapHandle(door({ enabled: true })))).toBe(false);
  });
});
