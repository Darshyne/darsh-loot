/** What the trap window shows for each carrier (apps/trap-editor-context.mjs), from the window's real context. */
import { describe, it, expect } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { toDraft } from "../module/scripts/core/trap-draft.mjs";

installFakeFoundry();
const { editorContext } = await import("../module/scripts/apps/trap-editor-context.mjs");

const context = kind => {
  const scene = { regions: [], tiles: [], tokens: [], walls: [], getFlag: () => undefined, grid: { size: 100, distance: 5 } };
  const doc = { uuid: `Scene.s.${kind}`, id: "x", parent: scene, name: "Test", system: {}, getFlag: () => undefined, flags: {} };
  return editorContext({ carrier: { kind, doc, scene }, draft: toDraft(kind, { enabled: true, minSize: "lg" }), dmgList: [], which: "own" });
};

describe("the trap window's context", () => {
  it.each([["door", undefined], ["container", undefined], ["zone", true]])("%s: smallest creature shown: %s (TRP-22)", async (kind, shown) => {
    const { has, draft } = await context(kind);
    expect([has.minSize, has.failure]).toEqual([shown, true]);
    expect(draft.minSize).toBe("lg");
  });
});
