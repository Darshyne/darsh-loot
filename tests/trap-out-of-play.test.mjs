/** Third review of lot 5d: a trap out of play, by its own mark or by its region, does nothing at all — not even stop who walks in. */
import { describe, it, expect } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { put, square, world, DAS } from "./fake-trap-scene.mjs";

installFakeFoundry();
const { registerTrapsInit, trapArmed } = await import("../module/scripts/runtime/traps.mjs");
const { TrapZoneType } = await import("../module/scripts/adapter/trap-behavior.mjs");
const { trapHandle } = await import("../module/scripts/adapter/trapped.mjs");

describe("a creature walks into a zone trap", () => {
  it.each([["in play", {}, false, 1], ["out of play by its own mark", { masked: true }, false, 0], ["out of play by its region", {}, true, 0]])("%s", async (_, system, hidden, stops) => {
    CONFIG.RegionBehavior = { dataModels: {}, typeIcons: {}, typeLabels: {} };
    game.settings.register = () => {};
    foundry.applications.apps = { DocumentSheetConfig: { registerSheet() {} } };
    registerTrapsInit();
    const scene = await world();
    const region = put(scene, "Region", { _id: "pit", name: "pit", shapes: square(100, 100), hidden,
      behaviors: [{ _id: "trap", type: `${DAS}.trap`, name: "Pit", system: { armed: true, minSize: "tiny", activation: "enter", ...system } }] });
    const behavior = region.behaviors.get("trap");
    let stopped = 0;
    const token = { documentName: "Token", actor: { type: "character", system: { traits: { size: "med" } } }, elevation: 0, _source: { elevation: 0, width: 1, height: 1 }, width: 1, height: 1, flags: {}, getFlag: () => undefined, stopMovement: () => stopped++ };
    game.users.activeGM = { isSelf: false };
    TrapZoneType.onEnter(behavior, { data: { token }, user: { isSelf: true } });
    expect([stopped, trapArmed(trapHandle(behavior))]).toEqual([stops, stops === 1]);
  });
});
