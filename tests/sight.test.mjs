/**
 * `pointSeen` (adapter/sight.mjs) without Foundry: issue darsh-loot#30. On a scene without Token Vision no vision source is ever
 * active, and the core's `testVisibility` then answers `game.user.isGM` (client/canvas/groups/visibility.mjs:843-846): false for
 * every player, so a player could not click, search or highlight anything. The native test only counts when the scene has Token
 * Vision; the roof test counts in both cases.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { pointSeen } from "../module/scripts/adapter/sight.mjs";

const point = { x: 150, y: 150 };
/** A canvas whose core visibility test answers `seen`, with Token Vision on or off, and one tile that may be a roof. */
function setup({ tokenVision, seen, roof = false, gm = false }) {
  const testVisibility = vi.fn(() => seen);
  globalThis.game = { user: { isGM: gm } };
  globalThis.canvas = {
    visibility: { tokenVision, testVisibility },
    tiles: { placeables: roof ? [{ mesh: { destroyed: false, visible: true, containsCanvasPoint: () => true }, occluded: false,
      document: { elevation: 10 } }] : [] }
  };
  return testVisibility;
}

afterEach(() => { delete globalThis.canvas; delete globalThis.game; });

describe("pointSeen on a scene without Token Vision (#30)", () => {
  it("a player sees the point although the core test says no (no vision source)", () => {
    const test = setup({ tokenVision: false, seen: false });
    expect(pointSeen(point, 0)).toBe(true);
    expect(test).not.toHaveBeenCalled();
  });
  it("a roof still hides it", () => {
    setup({ tokenVision: false, seen: false, roof: true });
    expect(pointSeen(point, 0)).toBe(false);
  });
  it("the roof does not hide what is above it", () => {
    setup({ tokenVision: false, seen: false, roof: true });
    expect(pointSeen(point, 20)).toBe(true);
  });
});

describe("pointSeen on a scene with Token Vision (unchanged)", () => {
  it("what the core test refuses stays refused (fog, wall, no sight)", () => {
    const test = setup({ tokenVision: true, seen: false });
    expect(pointSeen(point, 0)).toBe(false);
    expect(test).toHaveBeenCalledOnce();
  });
  it("what it accepts is seen, unless a roof covers it", () => {
    setup({ tokenVision: true, seen: true });
    expect(pointSeen(point, 0)).toBe(true);
    setup({ tokenVision: true, seen: true, roof: true });
    expect(pointSeen(point, 0)).toBe(false);
  });
  it("the GM sees everything in both cases", () => {
    setup({ tokenVision: true, seen: false, gm: true });
    expect(pointSeen(point, 0)).toBe(true);
    setup({ tokenVision: false, seen: false, gm: true });
    expect(pointSeen(point, 0)).toBe(true);
  });
});
