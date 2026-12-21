/**
 * Lot 3c review: a trap's origin tile has one owner (adapter/trap-origin.mjs). A tile `createTrap` made never shows while its origin is
 * unspotted, nor once it is no longer an origin; a trap out of play leaves its tile alone; a region `createTrap` made hides no tile.
 */
import { describe, it, expect } from "vitest";
import { installFakeFoundry, documents } from "./fake-foundry.mjs";

installFakeFoundry();
foundry.utils.deepClone = value => structuredClone(value);
const { originTileUpdates, regionOwnTiles } = await import("../module/scripts/adapter/trap-origin.mjs");
const { TRAP_ZONE } = await import("../module/scripts/adapter/trap-behavior.mjs");

const flagged = (doc, flags) => Object.assign(doc, { flags: { "darsh-loot": { ...flags } },
  getFlag(scope, key) { return this.flags[scope]?.[key]; } });

/** A scene with one trap zone `r1` whose origin is the tile `t1` (made by `createTrap` when `created`), and a second tile `t2`. */
function scene({ created=true, found=false, disarmed=false, masked=false, source="t1", memo=false }={}) {
  documents.clear();
  const s = { regions: [], walls: [], tokens: [], tiles: [] };
  const tile = (id, flags) => {
    const doc = flagged({ id, uuid: `Scene.s.Tile.${id}`, documentName: "Tile", parent: s, hidden: true }, flags);
    s.tiles.push(doc);
    documents.set(doc.uuid, doc);
    return doc;
  };
  tile("t1", created ? { trapOrigin: true, ...(memo === "none" ? {} : { concealedTile: memo }) } : { concealedTile: memo });
  tile("t2", {});
  const r1 = flagged({ id: "r1", uuid: "Scene.s.Region.r1", documentName: "Region", name: "r1", parent: s, behaviors: [], hidden: false,
    polygonTree: { testPoint: () => false } }, created ? { createdTrap: true } : {});
  s.regions.push(r1);
  documents.set(r1.uuid, r1);
  const settings = { disarmed, masked, triggerRegion: null, effectRegion: null, activation: "enter", hidden: { enabled: true, found: true },
    source: { uuid: source ? `Scene.s.Tile.${source}` : null, hidden: { enabled: true, found } } };
  r1.behaviors.push({ id: "b", uuid: `${r1.uuid}.RegionBehavior.b`, documentName: "RegionBehavior", type: TRAP_ZONE, disabled: false,
    region: r1, parent: r1, system: { ...settings, displayName: "", toObject: () => structuredClone(settings) } });
  return { s, r1 };
}

describe("origin tile of a trap (lot 3c review)", () => {
  it("a created origin removed from its trap stays hidden, its memo dropped", () => {
    expect(originTileUpdates(scene({ source: null }).s)).toEqual([{ _id: "t1", hidden: true, "flags.darsh-loot.-=concealedTile": null }]);
    expect(originTileUpdates(scene({ source: "t2" }).s)[0]).toEqual({ _id: "t1", hidden: true, "flags.darsh-loot.-=concealedTile": null });
  });

  it("a created origin stays hidden once its trap is disarmed, while the origin is unspotted", () => {
    expect(originTileUpdates(scene({ disarmed: true }).s)).toEqual([]);
  });

  it("a created origin shows once its origin is spotted", () => {
    expect(originTileUpdates(scene({ found: true }).s)).toEqual([{ _id: "t1", hidden: false, "flags.darsh-loot.-=concealedTile": null }]);
  });

  it("a created origin picked again is hidden again, its memo « shown once found »", () => {
    expect(originTileUpdates(scene({ memo: "none" }).s)).toEqual([{ _id: "t1", hidden: true, "flags.darsh-loot.concealedTile": false }]);
  });

  it("a tile the GM placed keeps the 0.17 behavior: shown as it was once its trap is disarmed", () => {
    expect(originTileUpdates(scene({ created: false, disarmed: true }).s))
      .toEqual([{ _id: "t1", hidden: false, "flags.darsh-loot.-=concealedTile": null }]);
  });

  it("a trap out of play leaves its origin tile to the mask, even found or disarmed meanwhile", () => {
    expect(originTileUpdates(scene({ masked: true, found: true }).s)).toEqual([]);
    expect(originTileUpdates(scene({ masked: true, disarmed: true, created: false }).s)).toEqual([]);
  });

  it("a region createTrap made hides no tile anchored on it", () => {
    expect(regionOwnTiles(scene().r1)).toEqual([]);
  });
});
