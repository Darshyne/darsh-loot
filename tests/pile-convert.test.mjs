/**
 * Lot 1a (OBJ-07, OBJ-08): a pile offers neither lock nor trap; an existing locked or trapped pile keeps them read-only and can be
 * made a container, and back (core/pile-convert.mjs).
 */
import { describe, it, expect } from "vitest";
import { pileSectionMode, pileNeedsContainer, pileToContainer, containerToPile } from "../module/scripts/core/pile-convert.mjs";

const TRAP = ["Trap", "Area", "Source", "Trigger", "Arming"];

describe("pileSectionMode", () => {
  it("a container shows every section", () => {
    for ( const key of ["Contents", "Lock", "Cache", ...TRAP] ) expect(pileSectionMode(key, {})).toBe("show");
  });

  it("a plain pile shows neither lock nor trap, but its contents and « to discover »", () => {
    expect(pileSectionMode("Lock", { pile: true })).toBe("hide");
    for ( const key of TRAP ) expect(pileSectionMode(key, { pile: true })).toBe("hide");
    expect(pileSectionMode("Contents", { pile: true })).toBe("show");
    expect(pileSectionMode("Cache", { pile: true })).toBe("show");
  });

  it("an existing locked or trapped pile shows them read-only", () => {
    expect(pileSectionMode("Lock", { pile: true, locked: true })).toBe("readonly");
    expect(pileSectionMode("Trap", { pile: true, locked: true })).toBe("hide");
    for ( const key of TRAP ) expect(pileSectionMode(key, { pile: true, trapped: true })).toBe("readonly");
    expect(pileSectionMode("Lock", { pile: true, trapped: true })).toBe("hide");
  });

  it("a pile needs converting only when locked or trapped", () => {
    expect(pileNeedsContainer({})).toBe(false);
    expect(pileNeedsContainer({ locked: true })).toBe(true);
    expect(pileNeedsContainer({ trapped: true })).toBe(true);
  });
});

describe("pileToContainer / containerToPile", () => {
  const pile = { tile: "T1", encounter: "E9" };

  it("makes the region a placed container on the same tile, the pile kept to come back", () => {
    const plan = pileToContainer(pile, { region: "R1", tile: "T1" }, "darsh-loot");
    expect(plan.region).toEqual({ _id: "R1", "flags.darsh-loot.tile": "T1", "flags.darsh-loot.wasPile": pile, "flags.darsh-loot.-=pile": null });
    expect(plan.tile).toEqual({ _id: "T1", "flags.darsh-loot.objectTile": true, "flags.darsh-loot.-=pileTile": null });
  });

  it("gives back exactly the pile it was", () => {
    const plan = containerToPile(pile, { region: "R1", tile: "T1" }, "darsh-loot");
    expect(plan.region).toEqual({ _id: "R1", "flags.darsh-loot.pile": pile, "flags.darsh-loot.-=tile": null, "flags.darsh-loot.-=wasPile": null });
    expect(plan.tile).toEqual({ _id: "T1", "flags.darsh-loot.pileTile": true, "flags.darsh-loot.-=objectTile": null });
  });

  it("does nothing for what is not a pile, or was never one; a missing tile changes only the region", () => {
    expect(pileToContainer(null, { region: "R1", tile: "T1" }, "x")).toBeNull();
    expect(containerToPile(undefined, { region: "R1" }, "x")).toBeNull();
    expect(pileToContainer(pile, { region: "R1", tile: null }, "x").tile).toBeNull();
  });
});
