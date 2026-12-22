/** TRP-116: which trap actors « Edit » opens from the trap window, and which sheet (adapter/trap-sheet.mjs). */
import { describe, it, expect } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";

installFakeFoundry();
const { lockedTrapActor, trapSheetOf } = await import("../module/scripts/adapter/trap-sheet.mjs");

const actor = ({ pack=null, source=null, copy=false, type={ value: "custom", custom: "Trap" }, activities={} }={}) => ({ pack, sheet: "actor sheet",
  _stats: { compendiumSource: source }, flags: {}, system: { details: { type } }, getFlag: (_m, key) => ((key === "trapCopy") ? copy : undefined),
  items: { contents: [{ system: {} }, { system: { activities: new Map(Object.entries(activities)) } }] } });

describe("a trap actor the window may edit", () => {
  it("the GM's own, made here, copied from the SRD or from a compendium of this world", () => {
    expect(lockedTrapActor(actor())).toBe(null);
    expect(lockedTrapActor(actor({ source: "Compendium.world.traps.Actor.a" }))).toBe(null);
    expect(lockedTrapActor(actor({ source: "Compendium.dnd5e.monsters.Actor.a" }))).toBe(null);
  });
  it("a premium creature the GM uses as a base for a trap", () => {
    expect(lockedTrapActor(actor({ source: "Compendium.some-premium.actors.Actor.a", type: { value: "undead" } }))).toBe(null);
  });
  it("not one in a compendium", () => expect(lockedTrapActor(actor({ pack: "world.traps" }))).toBe("compendium"));
  it("not the shared copy of a compendium trap, nor a premium trap imported by hand", () => {
    expect(lockedTrapActor(actor({ copy: true }))).toBe("copy");
    expect(lockedTrapActor(actor({ source: "Compendium.some-premium.actors.Actor.a" }))).toBe("copy");
  });
});

describe("the sheet opened", () => {
  const a = actor({ activities: { one: { sheet: "one" }, two: { sheet: "two" } } });
  it("the chosen activity's", () => expect(trapSheetOf(a, "two")).toBe("two"));
  it("the actor's when automatic, or when the activity is gone", () => {
    expect(trapSheetOf(a, "")).toBe("actor sheet");
    expect(trapSheetOf(a, "gone")).toBe("actor sheet");
  });
});
