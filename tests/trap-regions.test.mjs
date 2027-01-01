/**
 * The regions a scene's traps still hide (adapter/trapped.mjs) and their follow-up on the GM side (runtime/hidden.mjs
 * `syncTrapParts`), on the fake Foundry of tests/fake-foundry.mjs: the same result, without rereading all the scene's traps
 * for each region.
 */
import { describe, it, expect } from "vitest";
import { installFakeFoundry, documents } from "./fake-foundry.mjs";

installFakeFoundry();
foundry.utils.deepClone = value => structuredClone(value);
const { regionHiddenByTraps } = await import("../module/scripts/adapter/trapped.mjs");
const { originTileUpdates } = await import("../module/scripts/adapter/trap-origin.mjs");
const { TRAP_ZONE } = await import("../module/scripts/adapter/trap-behavior.mjs");
const { CONTAINER_TYPE } = await import("../module/scripts/adapter/container-behavior.mjs");
const { syncTrapParts } = await import("../module/scripts/runtime/concealed-regions.mjs");

const hiddenTrap = { enabled: true, found: false };
const foundTrap = { enabled: true, found: true };

/**
 * A scene of seven regions:
 * - r1 carries a hidden trap whose trigger is r2 → r2 hidden;
 * - r3 carries a spotted trap whose source, not yet spotted, is r4 → r4 hidden;
 * - r5 carries a trap hidden but disarmed; r6, a booby-trapped lever (on click); r7, a trapped chest: all three visible.
 * `reads` counts the reads of an area trap's settings (one per handle built).
 */
function trappedScene() {
  documents.clear();
  const reads = { count: 0 };
  const scene = { regions: [], walls: [], tokens: [], tiles: [], updates: [], getFlag: () => undefined,
    async updateEmbeddedDocuments(type, updates) { this.updates.push([type, updates]); } };
  const region = id => {
    const doc = { id, uuid: `Scene.s.Region.${id}`, documentName: "Region", name: id, parent: scene, behaviors: [], flags: {},
      polygonTree: { testPoint: () => false },
      getFlag(scope, key) { return this.flags[scope]?.[key]; },
      async setFlag(scope, key, value) { (this.flags[scope] ??= {})[key] = value; },
      async updateEmbeddedDocuments() {} };
    scene.regions.push(doc);
    documents.set(doc.uuid, doc);
    return doc;
  };
  const [r1, r2, r3, r4, r5, r6, r7] = ["r1", "r2", "r3", "r4", "r5", "r6", "r7"].map(region);
  const trap = (on, data) => {
    const settings = { disarmed: false, triggerRegion: null, effectRegion: null, source: { uuid: null, hidden: foundTrap },
      hidden: hiddenTrap, activation: "enter", ...data };
    on.behaviors.push({ id: `piege-${on.id}`, uuid: `${on.uuid}.RegionBehavior.piege`, documentName: "RegionBehavior",
      type: TRAP_ZONE, disabled: false, region: on, parent: on,
      system: { ...settings, displayName: "", toObject: () => { reads.count++; return structuredClone(settings); } } });
  };
  trap(r1, { triggerRegion: r2.uuid });
  trap(r3, { hidden: foundTrap, source: { uuid: r4.uuid, hidden: hiddenTrap } });
  trap(r5, { disarmed: true });
  trap(r6, { activation: "click" });
  r7.behaviors.push({ id: "coffre", uuid: `${r7.uuid}.RegionBehavior.coffre`, documentName: "RegionBehavior", type: CONTAINER_TYPE,
    disabled: false, region: r7, parent: r7, system: { displayName: "", trap: { enabled: true, hidden: hiddenTrap } } });
  return { scene, reads, regions: { r1, r2, r3, r4, r5, r6, r7 } };
}

describe("régions cachées par les pièges", () => {
  it("le déclencheur d'un piège caché et la source pas encore repérée ; ni désamorcé, ni levier, ni coffre", () => {
    const { scene } = trappedScene();
    expect(scene.regions.filter(regionHiddenByTraps).map(r => r.id)).toEqual(["r2", "r4"]);
    expect(originTileUpdates(scene)).toEqual([]);
  });

  it("syncTrapParts cache ces régions-là, et elles seules", async () => {
    const { scene } = trappedScene();
    await syncTrapParts(scene);
    expect(scene.regions.filter(r => r.getFlag("darsh-loot", "concealed")).map(r => r.id)).toEqual(["r2", "r4"]);
    expect(scene.updates).toEqual([]);
  });

  it("syncTrapParts ne relit pas tous les pièges pour chaque région de la scène", async () => {
    const { scene, reads } = trappedScene();
    await syncTrapParts(scene);
    // Four area traps, read: once for the whole scene, once per hidden region (two), once for the tiles.
    expect(reads.count).toBe(4 * 4);
  });
});
