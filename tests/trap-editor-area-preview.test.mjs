/**
 * TRP-140 (owner, 2026-12-26): the layout preview on the scene exists only for a layout chosen in the window and not saved yet, and a
 * hand edit of the trap's regions ends the layout the effect area was made with (apps/trap-editor-area.mjs).
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("../module/scripts/shared.mjs", () => ({ loc: k => k, MODULE_ID: "darsh-loot" }));

const { initArea, areaChanged, chooseLayout, importedArea, resyncArea } = await import("../module/scripts/apps/trap-editor-area.mjs");

const AREA3 = { id: "area3", rotation: 0, length: null };

/** A window as these functions read it: the scene side answers `areaInfo` from `scene.current`, `preview` records what is asked. */
function windowOn(current) {
  const scene = { current };
  const shown = [];
  const app = { draft: {}, render: () => {}, changeTab: () => {},
    actions: { areaInfo: () => ({ carrier: "zone", layouts: [], rotations: [0, 1, 2, 3], blocked: null, current: scene.current }),
      preview: (draft, area) => shown.push(area?.id ?? null) } };
  initArea(app);
  return { app, scene, shown, last: () => shown.at(-1) };
}

describe("the preview is asked only for a layout chosen in the window", () => {
  it("choosing another layout shows it; back on the trap's own layout, nothing", () => {
    const w = windowOn(AREA3);
    chooseLayout(w.app, "area5");
    expect(w.last()).toBe("area5");
    chooseLayout(w.app, "area3");
    expect(w.last()).toBe(null);
    expect(areaChanged(w.app)).toBe(null);
  });
  it("a layout taken from a file is shown like a clicked one", () => {
    const w = windowOn(AREA3);
    importedArea(w.app, { id: "area5", rotation: 0, length: null });
    expect(w.last()).toBe("area5");
  });
});

describe("a hand edit of the regions ends the layout the area was made with", () => {
  it("the trigger reshaped by hand: the area no longer has its layout — nothing shown, nothing for « Save »", () => {
    const w = windowOn(AREA3);
    w.scene.current = null;               // the scene side: the area's shape is no longer « one square around » the trigger
    resyncArea(w.app);
    expect(w.app.area).toBe(null);
    expect(w.last()).toBe(null);
    expect(areaChanged(w.app)).toBe(null);
  });
  it("a layout chosen and not saved stays while the trigger is edited: its preview follows", () => {
    const w = windowOn(AREA3);
    chooseLayout(w.app, "area5");
    w.scene.current = null;
    resyncArea(w.app);
    expect(areaChanged(w.app)?.id).toBe("area5");
    expect(w.last()).toBe("area5");
  });
  it("the effect area itself edited by hand: the hand edit wins over the layout chosen", () => {
    const w = windowOn(AREA3);
    chooseLayout(w.app, "area5");
    w.scene.current = null;
    resyncArea(w.app, { areaEdited: true });
    expect(w.app.area).toBe(null);
    expect(w.last()).toBe(null);
    expect(areaChanged(w.app)).toBe(null);
  });
  it("a window without the block (a model): nothing happens", () => {
    const app = { draft: {}, actions: { areaInfo: () => null, preview: () => { throw new Error("asked"); } } };
    initArea(app);
    expect(() => resyncArea(app)).not.toThrow();
  });
});
