import { describe, it, expect } from "vitest";
import { mergedCooldownMinutes, judgesAfterSearch } from "../module/scripts/core/search-merged.mjs";

describe("Core#327 One Search: delay as a forceable refusal", () => {
  const base = { enabled: true, basicAction: "search", inCombat: false, wait: 90 };
  it("refuses the engine's Search out of combat while the delay runs, in whole minutes", () => {
    expect(mergedCooldownMinutes(base)).toBe(2);
    expect(mergedCooldownMinutes({ ...base, wait: 60 })).toBe(1);
  });
  it("says nothing when off, in combat, for another action, or once the delay is over", () => {
    expect(mergedCooldownMinutes({ ...base, enabled: false })).toBeNull();
    expect(mergedCooldownMinutes({ ...base, inCombat: true })).toBeNull();
    expect(mergedCooldownMinutes({ ...base, basicAction: "dash" })).toBeNull();
    expect(mergedCooldownMinutes({ ...base, basicAction: null })).toBeNull();
    expect(mergedCooldownMinutes({ ...base, wait: 0 })).toBeNull();
  });
});

describe("Core#327 One Search: who judges after the engine's roll", () => {
  const base = { enabled: true, total: 14, hasToken: true, isOwner: true };
  it("the owner's client, setting on, with a finite total", () => {
    expect(judgesAfterSearch(base)).toBe(true);
  });
  it("nobody when off, without a total, without a token or on another client", () => {
    expect(judgesAfterSearch({ ...base, enabled: false })).toBe(false);
    expect(judgesAfterSearch({ ...base, total: NaN })).toBe(false);
    expect(judgesAfterSearch({ ...base, total: undefined })).toBe(false);
    expect(judgesAfterSearch({ ...base, hasToken: false })).toBe(false);
    expect(judgesAfterSearch({ ...base, isOwner: false })).toBe(false);
  });
});
