/**
 * The window gives a trap token its zones (TRP-156, TRP-169): « Goes off » and « Hits », then the layouts of each.
 */
import { describe, it, expect, vi } from "vitest";
import { partChoice } from "../module/scripts/core/trap-token.mjs";
import { layoutsFor } from "../module/scripts/core/trap-layouts.mjs";
import { ATTACK_LAYOUT } from "../module/scripts/core/trap-attack-area.mjs";
import { toDraft, draftChanges, setDraftValue } from "../module/scripts/core/trap-draft.mjs";
import { importArea } from "../module/scripts/core/trap-export-area.mjs";

vi.mock("../module/scripts/shared.mjs", () => ({ loc: k => k, MODULE_ID: "darsh-loot" }));
const { initArea, areaChanged, areaContext, chooseLayout, drawPart, layChosen, rotateLayout, zonesMissing } = await import("../module/scripts/apps/trap-editor-area.mjs");

const FLAG = "flags.darsh-loot.trap.";

describe("what each part is", () => {
  it("say what each part is now", () => {
    expect([partChoice("trigger", "opener", false), partChoice("trigger", "cells", true)]).toEqual(["cells", "zone"]);
    expect([partChoice("effect", "opener", false), partChoice("effect", "cells", false), partChoice("effect", "opener", true)])
      .toEqual(["opener", "cells", "zone"]);

  });
});

describe("the layouts offered for a trap token", () => {
  it("every zone layout for both parts, « a single tile » for the trigger alone (TRP-192); « its squares » and « whoever sets it off » write no region", () => {
    const zone = layoutsFor("zone", 1).map(l => l.id);
    expect(layoutsFor("trapToken", 1, "trigger").map(l => l.id)).toEqual(["single", "tile", ...zone.slice(1)]);
    const effect = layoutsFor("trapToken", 1);
    expect(effect.map(l => l.id)).toEqual(["opener", ...zone]);
    expect(effect.filter(l => l.rule !== "region").map(l => [l.id, l.rule])).toEqual([["opener", "opener"], ["single", "cells"], ["custom", "custom"]]);
  });
  it("a gridless scene keeps the choices without a layout", () => {
    expect(layoutsFor("trapToken", 0).map(l => l.id)).toEqual(["opener", "single", "custom"]);
    expect(layoutsFor("trapToken", 0, "trigger").map(l => l.id)).toEqual(["single", "custom"]);
  });
  it("a trap token of 0.17 keeps the former block", () => {
    expect(layoutsFor("token", 1)).toEqual(layoutsFor("zone", 1));
  });
});

/** A window on a trap token whose regions are `regions` (part → uuid). */
function windowOn(regions={}) {
  const shown = [], drawn = [], laid = [];
  const start = toDraft("token", { enabled: true, effectOn: "opener", triggerRegion: regions.trigger ?? null, effectRegion: regions.effect ?? null });
  const app = { draft: start, initial: start, render: () => {}, changeTab: tab => shown.push(tab), rendered: true, minimize: async () => {}, maximize: async () => {},
    drawnParts: new Set(), sceneSnapshots: new Map(), element: { querySelector: () => null }, actions: {
      areaInfo: (part="effect") => ({ carrier: "trapToken", layouts: layoutsFor("trapToken", 1, part), rotations: [0, 1, 2, 3], footprint: { i: 4, j: 4, rows: 1, cols: 1 }, blocked: null,
        current: regions[part] ? null : { id: (part === "effect") ? "opener" : "single", rotation: 0, length: null }, region: regions[part] ?? null }),
      preview: (draft, area, trigger) => shown.push([area?.id ?? null, trigger?.id ?? null]),
      drawZone: async part => { drawn.push(part); regions[part] = "R.drawn"; return "R.drawn"; },
      layZone: async (draft, area, part) => { laid.push([part, area.id]); regions[part] ??= "R.laid"; return regions[part]; }
    } };
  initArea(app);
  return { app, start, shown, drawn, laid, writes: () => draftChanges("token", start, app.draft) };
}

describe("the window's two blocks", () => {
  it("each part has its own choice: nothing to save before one is clicked", () => {
    const { app, shown, writes } = windowOn();
    expect([areaChanged(app), areaChanged(app, "trigger")]).toEqual([null, null]);
    chooseLayout(app, "line", "trigger");
    rotateLayout(app, "trigger");
    expect(areaChanged(app)).toBeNull();
    expect(areaChanged(app, "trigger")).toMatchObject({ id: "line", rotation: 1 });
    expect(shown.at(-1)).toEqual([null, "line"]);
    chooseLayout(app, "single", "trigger");
    expect(areaChanged(app, "trigger")).toBeNull();
    expect(writes()).toEqual({});
  });
  it("« Goes off » and « Hits »: their answers in order, the one it has marked; only drawn shapes under them (TRP-169)", () => {
    const { app } = windowOn({ effect: "R.hall" });
    app.carrier = {};
    const read = part => areaContext(app, part).choices.map(c => (c.chosen ? `[${c.id}]` : c.id)).join(" ");
    expect([read("trigger"), read("effect")]).toEqual(["[single] custom", "opener single [custom]"]);
    expect(areaContext(app).layouts.some(l => ["opener", "single", "custom", "attack"].includes(l.id))).toBe(false);
    app.areaInfo.layouts.unshift(ATTACK_LAYOUT);
    chooseLayout(app, "opener");
    chooseLayout(app, "area3", "trigger");
    expect([read("trigger"), read("effect")]).toEqual(["single [custom]", "[opener] single custom attack"]);
  });
  it("« its squares »: the effect is written, its region unlinked; another layout takes that back", () => {
    const { app, writes } = windowOn({ effect: "R.hall" });
    chooseLayout(app, "single");
    expect(writes()).toEqual({ [`${FLAG}effectOn`]: "cells", [`${FLAG}effectRegion`]: null });
    chooseLayout(app, "area3");
    expect(writes()).toEqual({ [`${FLAG}effectOn`]: "cells" });
    expect(areaChanged(app)).toMatchObject({ id: "area3" });
  });
  it("« the attack's own area »: written with no region; a preset takes the region back (TRP-157)", () => {
    const { app, writes } = windowOn({ effect: "R.hall" });
    app.carrier = {};
    app.areaInfo.layouts.unshift(ATTACK_LAYOUT);
    chooseLayout(app, "attack");
    expect(writes()).toEqual({ [`${FLAG}effectOn`]: "attack", [`${FLAG}effectRegion`]: null });
    expect(areaChanged(app)).toMatchObject({ id: "attack" });
    expect([areaContext(app).attack?.aim, areaContext(app, "trigger").attack]).toEqual(["triggerer", null]);
    chooseLayout(app, "area3");
    expect(writes()).toEqual({ [`${FLAG}effectOn`]: "attack" });
    expect(areaContext(app).attack).toBeNull();
  });
  it("« in the drawn zone », no region yet: only an answer — no tab, no drawing, nothing to save; the button draws (TRP-189)", async () => {
    const { app, shown, drawn, writes } = windowOn();
    app.carrier = {};
    chooseLayout(app, "custom", "trigger");
    expect([drawn, shown.includes("advanced"), writes(), areaChanged(app, "trigger"), zonesMissing(app)]).toEqual([[], false, {}, null, ["trigger"]]);
    expect(areaContext(app, "trigger").choices.filter(c => c.chosen).map(c => c.id)).toEqual(["custom"]);
    const hand = part => areaContext(app, part).byHand;
    expect([hand("trigger"), hand("effect")]).toMatchObject([{ off: false, missing: true, label: "TrapToken.Zone.Draw" }, { off: true, label: "TrapToken.Zone.Edit", tip: "TrapToken.Zone.OffTip" }]);
    await drawPart(app, "trigger");
    expect([drawn, [...app.drawnParts], zonesMissing(app)]).toEqual([["trigger"], ["trigger"], []]);
    expect(writes()).toEqual({ [`${FLAG}triggerRegion`]: "R.drawn" });
    expect(hand("trigger")).toMatchObject({ off: false, missing: false, label: "TrapToken.Zone.Edit" });
  });
  it("a template edited by hand is laid first, and « Cancel » can take it back (TRP-193)", async () => {
    const fresh = windowOn();
    chooseLayout(fresh.app, "area3", "trigger");
    expect(await layChosen(fresh.app, "trigger")).toBe(true);
    expect([fresh.laid, [...fresh.app.drawnParts], fresh.writes()]).toEqual([[["trigger", "area3"]], ["trigger"], { [`${FLAG}triggerRegion`]: "R.laid" }]);
    vi.stubGlobal("fromUuidSync", uuid => ({ toObject: () => ({ was: uuid }) }));
    const had = windowOn({ effect: "R.hall" });
    expect([await layChosen(had.app, "effect"), had.laid]).toEqual([true, []]);   // no template chosen: its region as it is
    chooseLayout(had.app, "cross");
    await layChosen(had.app, "effect");
    expect([had.laid, [...had.app.drawnParts], [...had.app.sceneSnapshots]]).toEqual([[["effect", "cross"]], [], [["R.hall", { was: "R.hall" }]]]);
    vi.unstubAllGlobals();
  });
  it("« a single tile »: « Rotate » goes around the token, eight squares, then back (TRP-192)", () => {
    const { app } = windowOn();
    app.carrier = {};
    chooseLayout(app, "tile", "trigger");
    const seen = Array.from({ length: 9 }, () => { const r = areaChanged(app, "trigger").rotation; rotateLayout(app, "trigger"); return r; });
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0]);
    expect([areaContext(app, "trigger").canRotate, areaContext(app).layouts.some(l => l.id === "tile")]).toEqual([true, false]);
  });
  it("a template or another answer takes « no zone yet » back; the answer clicked again keeps the template", () => {
    const { app } = windowOn();
    chooseLayout(app, "custom");
    chooseLayout(app, "area3");
    chooseLayout(app, "custom");
    expect([zonesMissing(app), areaChanged(app)?.id]).toEqual([[], "area3"]);
    chooseLayout(app, "opener");
    chooseLayout(app, "custom");
    chooseLayout(app, "opener");
    expect([zonesMissing(app), areaChanged(app)]).toEqual([[], null]);
  });
  it("with a region: another answer, then this one again, and it is as before — nothing to save, nothing opened", () => {
    const { app, shown, drawn, writes } = windowOn({ effect: "R.hall" });
    chooseLayout(app, "single");
    expect(writes()).not.toEqual({});
    chooseLayout(app, "custom");
    expect([writes(), areaChanged(app), zonesMissing(app), drawn, shown.includes("advanced")]).toEqual([{}, null, [], [], false]);
  });
});

describe("the draft and the trap file", () => {
  it("the effect without a region is a setting of a trap token alone, only ever one of its choices", () => {
    const draft = toDraft("token", { effectOn: "opener" });
    expect(setDraftValue(draft, "effectOn", "cells").effectOn).toBe("cells");
    expect(setDraftValue(draft, "effectOn", "nowhere").effectOn).toBeNull();
    expect(toDraft("token", {}).effectOn).toBeNull();
    expect(draftChanges("zone", toDraft("zone", {}), { ...toDraft("zone", {}), effectOn: "cells" })).toEqual({});
  });
  it("a file's « the square alone » is the token's own squares", () => {
    const info = { carrier: "trapToken", layouts: layoutsFor("trapToken", 1), rotations: [0, 1, 2, 3], blocked: null };
    const draft = { ...toDraft("token", { effectOn: "opener" }), effectRegion: "R.hall" };
    expect(importArea({ id: "single", rotation: 0, length: null }, draft, info)).toMatchObject({ status: "set", draft: { effectOn: "cells", effectRegion: null } });
    expect(importArea({ id: "area3", rotation: 0, length: null }, draft, info)).toMatchObject({ status: "set", draft: { effectOn: "opener", effectRegion: "R.hall" } });
  });
});
