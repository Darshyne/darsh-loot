/** Third review of lot 5d: a trap out of play, by its own mark or by its region, does nothing at all — not even stop who walks in. */
import { describe, it, expect } from "vitest";
import { installFakeFoundry, documents } from "./fake-foundry.mjs";
import { put, square, world, DAS } from "./fake-trap-scene.mjs";

installFakeFoundry();
const { registerTrapsInit, trapArmed } = await import("../module/scripts/runtime/traps.mjs");
const { TrapZoneType } = await import("../module/scripts/adapter/trap-behavior.mjs");
const { trapHandle, clickTrapsOn, publicTrapName } = await import("../module/scripts/adapter/trapped.mjs");
const { registerMechanismsInit, actuatedName } = await import("../module/scripts/runtime/mechanisms.mjs");

CONFIG.RegionBehavior = { dataModels: {}, typeIcons: {}, typeLabels: {} };
foundry.applications.apps = { DocumentSheetConfig: { registerSheet() {} } };

describe("a player clicks a zone trap set to « click »", () => {
  it.each([["in play", {}, 1], ["out of play by its own mark", { masked: true }, 0]])("%s", async (_, system, there) => {
    const scene = await world();
    const region = put(scene, "Region", { _id: "pit", name: "pit", shapes: square(100, 100),
      behaviors: [{ _id: "trap", type: `${DAS}.trap`, name: "Pit", system: { armed: true, activation: "click", ...system } }] });
    expect([clickTrapsOn(region, false).length, clickTrapsOn(region, true).length]).toEqual([there, 1]);
    expect(actuatedName(region)).toBe(there ? "Pit" : "pit");
    // The active GM's side of the click: nothing there for the player, no card nor name.
    registerMechanismsInit();
    documents.set("Looter", { documentName: "Token", uuid: "Looter", actor: { testUserPermission: () => true } });
    const answer = CONFIG.queries[`${DAS}.actuate`]({ region: region.uuid, looter: "Looter" }, { user: { isGM: false } });
    if ( there ) await answer.catch(() => {});
    else await expect(answer).rejects.toThrow("Introuvable");
  });
});

describe("a trap's name is the GM's (TRP-119)", () => {
  const trap = (id, found) => ({ _id: id, type: `${DAS}.trap`, name: `SECRET ${id}`, system: { armed: true, activation: "click", hidden: { enabled: true, found } } });
  // The fake scene reads a behavior's shown name from its `name`.
  const lever = (label, enabled=false) => ({ _id: "m", type: `${DAS}.mechanism`, name: label || "SECRET region",
    system: { label, activation: "click", hidden: { enabled, found: false }, actions: [] } });
  const names = region => {
    game.user.isGM = false;
    try { return [actuatedName(region), actuatedName(region, { gm: true }), actuatedName(region, { gm: false })]; }
    finally { game.user.isGM = true; }
  };
  const NEUTRAL = "DLO.Mechanism.ThisLever";
  it.each([
    ["spotted", [trap("one", true)], NEUTRAL, "SECRET one"],
    ["two on one lever, only the second spotted", [trap("one", false), trap("two", true)], NEUTRAL, "SECRET one"],
    ["beside a lever still to be found", [trap("one", true), lever("SECRET lever", true)], NEUTRAL, "SECRET lever"],
    ["beside a lever without a name, called by its region", [trap("one", true), lever("")], NEUTRAL, "SECRET region"],
    ["beside a lever with a name", [trap("one", true), lever("Old lever")], "Old lever", "Old lever"]
  ])("%s", async (_, behaviors, player, master) => {
    const region = put(await world(), "Region", { _id: "pit", name: "SECRET region", shapes: square(100, 100), behaviors });
    expect(names(region)).toEqual([player, master, player]);
  });

  it.each(["a chest", "a door", "a token"])("an unnamed lever on the area hit by the trap of %s: never the region's name", async kind => {
    const scene = await world();
    const region = put(scene, "Region", { _id: "area", name: "SECRET region", shapes: square(100, 100), behaviors: [lever("")] });
    expect(names(region), "no trap yet: the region's name").toEqual(["SECRET region", "SECRET region", "SECRET region"]);
    const trap = { enabled: true, effectRegion: region.uuid };
    if ( kind === "a chest" ) put(scene, "Region", { _id: "chest", name: "Chest", shapes: square(900, 900),
      behaviors: [{ _id: "c", type: `${DAS}.container`, name: "Chest", system: { trap } }] });
    else if ( kind === "a door" ) scene.walls = [{ documentName: "Wall", door: 1, uuid: "W", parent: scene, getFlag: (_scope, key) => (key === "trap") ? trap : undefined }];
    else await scene.tokens.get("tok").update({ [`flags.${DAS}.trap.effectRegion`]: region.uuid });
    expect(names(region)).toEqual([NEUTRAL, "SECRET region", NEUTRAL]);
  });

  it("the region the module lays under a trap token is not called by it either", async () => {
    const scene = await world();
    const region = scene.regions.get("auto-tok");
    await region.createEmbeddedDocuments("RegionBehavior", [lever("")]);
    expect(names(region)[0]).toBe(NEUTRAL);
  });

  it("whoever disarms it, the table reads « this trap »; a chest keeps the chest's name", () => {
    expect(publicTrapName({ kind: "zone", name: "SECRET" })).toBe("DLO.TrapZone.ThisTrap");
    expect(publicTrapName({ kind: "token", name: "SECRET" })).toBe("DLO.TrapZone.ThisTrap");
    expect(publicTrapName({ kind: "door", name: "" })).toBe("DLO.TrapZone.ThisTrap");
    expect(publicTrapName({ kind: "container", name: "Old chest" })).toBe("Old chest");
  });

  it("a hazard, seen by all, keeps its name", () => {
    expect(publicTrapName({ kind: "zone", name: "Brown mould", trap: { variant: "hazard" } })).toBe("Brown mould");
    expect(publicTrapName({ kind: "zone", name: "Brown mould", trap: { variant: "hazard", masked: true } }), "out of play: nobody sees it").toBe("DLO.TrapZone.ThisTrap");
    expect(publicTrapName({ kind: "zone", name: "", trap: { variant: "hazard" } })).toBe("DLO.TrapZone.ThisTrap");
  });
});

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
    TrapZoneType.onEnter(behavior, { data: { token, movement: { id: "in" } }, user: { isSelf: true } });
    expect([stopped, trapArmed(trapHandle(behavior))]).toEqual([stops, stops === 1]);
  });
});
