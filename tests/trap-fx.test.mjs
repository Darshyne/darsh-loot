import { describe, it, expect } from "vitest";
import { normalizeFx, lootSoundOf, TRAP_SOUND } from "../module/scripts/core/trap-fx.mjs";
import { toDraft, fromDraft, draftChanges, setDraftValue, fieldsFor } from "../module/scripts/core/trap-draft.mjs";

describe("lot 4c: animation and sound choices (TRP-70)", () => {
  it("normalizes a stored choice; absent or unknown is « Automatic »", () => {
    expect(normalizeFx(undefined)).toEqual({ mode: "auto", src: "" });
    expect(normalizeFx({ mode: "weird", src: 3 })).toEqual({ mode: "auto", src: "" });
    expect(normalizeFx({ mode: "pick", src: " sounds/lock.wav " })).toEqual({ mode: "pick", src: "sounds/lock.wav" });
    expect(normalizeFx({ mode: "none" })).toEqual({ mode: "none", src: "" });
  });

  it("decides the sound Loot & Trade plays itself", () => {
    expect(lootSoundOf({ mode: "none" }, false)).toBe(null);
    expect(lootSoundOf({ mode: "none" }, true)).toBe(null);
    expect(lootSoundOf({ mode: "pick", src: "a.ogg" }, true)).toBe("a.ogg");
    expect(lootSoundOf({ mode: "auto" }, true)).toBe(null);
    expect(lootSoundOf({ mode: "auto" }, false)).toBe(TRAP_SOUND);
    expect(lootSoundOf({ mode: "pick", src: "" }, false)).toBe(TRAP_SOUND);
    expect(lootSoundOf(null, false)).toBe(TRAP_SOUND);
  });

  it("is read, edited and written back on every carrier, hazards included", () => {
    for ( const kind of ["zone", "container", "door", "token", "prototype"] ) {
      expect(fieldsFor(kind).has("sound") && fieldsFor(kind).has("animation")).toBe(true);
      const before = toDraft(kind, {});
      expect(before.sound).toEqual({ mode: "auto", src: "" });
      let after = setDraftValue(before, "sound.mode", "none");
      after = setDraftValue(after, "animation.mode", "pick");
      after = setDraftValue(after, "animation.src", "x.webm");
      const key = Object.keys(fromDraft(kind, before)).find(k => k.endsWith("sound.mode"));
      const prefix = key.slice(0, -"sound.mode".length);
      expect(draftChanges(kind, before, after)).toEqual({ [`${prefix}sound.mode`]: "none", [`${prefix}animation.mode`]: "pick",
        [`${prefix}animation.src`]: "x.webm" });
    }
    expect(fieldsFor("zone", "hazard").has("sound")).toBe(true);
    expect(setDraftValue(toDraft("zone", {}), "sound.mode", "loud").sound.mode).toBe("auto");
  });
});
