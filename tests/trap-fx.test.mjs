import { describe, it, expect } from "vitest";
import * as fx from "../module/scripts/core/trap-fx.mjs";
import { normalizeFx, lootSoundOf } from "../module/scripts/core/trap-fx.mjs";
import { toDraft, fromDraft, draftChanges, setDraftValue, fieldsFor } from "../module/scripts/core/trap-draft.mjs";

describe("lot 4c: animation and sound choices (TRP-70)", () => {
  it("normalizes a stored choice; absent or unknown is « Automatic »", () => {
    expect(normalizeFx(undefined)).toEqual({ mode: "auto", src: "" });
    expect(normalizeFx({ mode: "weird", src: 3 })).toEqual({ mode: "auto", src: "" });
    expect(normalizeFx({ mode: "pick", src: " sounds/lock.wav " })).toEqual({ mode: "pick", src: "sounds/lock.wav" });
    expect(normalizeFx({ mode: "none" })).toEqual({ mode: "none", src: "" });
  });

  it("plays a sound only when the GM chose one for that trap (owner's decision: no default sound, as before lot 4c)", () => {
    expect(lootSoundOf({ mode: "pick", src: "a.ogg" })).toBe("a.ogg");
    expect(lootSoundOf({ mode: "none" })).toBe(null);
    expect(lootSoundOf({ mode: "auto" })).toBe(null);
    expect(lootSoundOf({ mode: "pick", src: "" })).toBe(null);
    // an old trap (saved before lot 4c: no sound field), with or without DAS · Animations: silence from Loot & Trade
    expect(lootSoundOf(undefined)).toBe(null);
    expect(lootSoundOf(null)).toBe(null);
    expect(lootSoundOf.length).toBe(1);   // DAS · Animations being active or not is not even read
    expect(fx.TRAP_SOUND).toBeUndefined();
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
