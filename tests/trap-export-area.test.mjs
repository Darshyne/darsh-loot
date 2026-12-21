// Lot 4d, option A (owner, 2026-12-21: « A »): the area hit travels as its layout; a custom area does not; a file's layout is
// untrusted and applies only where the target's window offers it.
import { describe, it, expect } from "vitest";
import { exportTrap, importPlan, parseTrapFile, leftOutOf } from "../module/scripts/core/trap-export.mjs";
import { areaFits, areaEntry, importArea } from "../module/scripts/core/trap-export-area.mjs";
import { layoutsFor } from "../module/scripts/core/trap-layouts.mjs";
import { toDraft } from "../module/scripts/core/trap-draft.mjs";

const info = (carrier, extra={}) => ({ carrier, layouts: layoutsFor(carrier, 1), rotations: [0, 1, 2, 3], blocked: null, ...extra });
const CONE = { id: "cone", rotation: 2, length: 5 };
const fileWith = (area, kind="zone") => parseTrapFile(JSON.stringify(exportTrap(toDraft(kind, {}), { area }))).file;

describe("trap-export: the area hit travels as its layout (option A)", () => {
  it("a layout goes into the file as { id, rotation, length }; a layout without a length carries null", () => {
    expect(fileWith(CONE).area).toEqual(CONE);
    expect(fileWith({ id: "area3", rotation: 0, length: null }).area).toEqual({ id: "area3", rotation: 0, length: null });
  });

  it("a custom area drawn by hand does not travel, and the export says so", () => {
    const file = exportTrap(toDraft("zone", {}), { area: "custom" });
    expect(file.area).toBeNull();
    expect(leftOutOf(file.left).fields).toContain("area");
    expect(exportTrap(toDraft("zone", {}), { area: null }).area).toBeNull();
  });

  it("a cone from one zone comes back on another zone, then « Save » draws it", () => {
    const plan = importPlan(fileWith(CONE), toDraft("zone", {}), { area: info("zone") });
    expect(plan.area).toEqual(CONE);
    expect(plan.set).toContain("area");
  });

  it("the target's own rotations: a door turns across its wall only, else its first rotation", () => {
    const front = fileWith({ id: "front", rotation: 1, length: 3 }, "door");
    const got = importPlan(front, toDraft("door", {}), { area: info("door", { rotations: [0, 2] }) });
    expect(got.area).toEqual({ id: "front", rotation: 0, length: 3 });
  });

  it("a layout this window does not offer, or a region layout on a blocked window: not carried", () => {
    expect(importPlan(fileWith(CONE), toDraft("container", {}), { area: info("container") }).notCarried).toContain("area");
    expect(importPlan(fileWith(CONE), toDraft("zone", {}), { area: info("zone", { blocked: "shared" }) }).notCarried).toContain("area");
    expect(importPlan(fileWith(CONE), toDraft("token", {}), { area: null }).notCarried).toContain("area");
    expect(importPlan(fileWith(CONE), toDraft("zone", {}), { area: info("zone", { layouts: layoutsFor("zone", 2) }) }).area).toBeNull();
  });

  it("an opener layout on a container sets the effect mode, as the thumbnail does", () => {
    const plan = importPlan(fileWith({ id: "openerAround", rotation: 0, length: null }, "door"), toDraft("container", {}), { area: info("container") });
    expect(plan.area.id).toBe("openerAround");
    expect(plan.draft.effectMode).toBe("openerAround");
    const region = importArea({ id: "around3", rotation: 0, length: null }, toDraft("door", { effectMode: "openerAround" }), info("door"));
    expect(region.draft.effectMode).toBe("opener");
  });

  it("a file's layout is untrusted: unknown id, « custom », bad rotation or length are refused", () => {
    for ( const bad of [{ id: "custom", rotation: 0, length: null }, { id: "toString", rotation: 0 }, { id: "cone", rotation: 4, length: 3 },
      { id: "cone", rotation: 1.5, length: 3 }, { id: "cone", rotation: 0, length: 99 }, { id: "cone", rotation: 0, length: "3" },
      { id: "area3", rotation: 0, length: 3 }, "cone", [CONE]] ) {
      expect(areaFits(bad)).toBe(false);
      const file = { format: "darsh-loot.trap", version: 1, kind: "zone", settings: {}, area: bad };
      expect(importPlan(file, toDraft("zone", {}), { area: info("zone") }).refused).toContain("area");
    }
    expect(areaEntry({ id: "cone", rotation: 9, length: 3 }).area).toBeNull();
  });
});
