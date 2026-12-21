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
const { toHazard, toTrap } = await import("../module/scripts/core/hazards.mjs");

/** Writes `{ "a.b": value }` changes onto a settings object, as `doc.update` would. */
const apply = (target, changes) => {
  for ( const [path, value] of Object.entries(changes) ) {
    const keys = path.split(".");
    const last = keys.pop();
    keys.reduce((o, k) => (o[k] ??= {}), target)[last] = value;
  }
};
/** The tile writes of the sync, applied to the tile (hidden, and its memo set or dropped). */
const sync = (s, tile) => {
  for ( const u of originTileUpdates(s) ) {
    if ( u._id !== tile.id ) continue;
    tile.hidden = u.hidden;
    if ( "flags.darsh-loot.-=concealedTile" in u ) delete tile.flags["darsh-loot"].concealedTile;
    if ( "flags.darsh-loot.concealedTile" in u ) tile.flags["darsh-loot"].concealedTile = u["flags.darsh-loot.concealedTile"];
  }
};

const flagged = (doc, flags) => Object.assign(doc, { flags: { "darsh-loot": { ...flags } },
  getFlag(scope, key) { return this.flags[scope]?.[key]; } });

/** A scene with one trap zone `r1` whose origin is the tile `t1` (made by `createTrap` when `created`), and a second tile `t2`. */
function scene({ created=true, found=false, disarmed=false, masked=false, source="t1", memo=false }={}) {
  documents.clear();
  const s = { regions: [], walls: [], tokens: [], tiles: [] };
  s.tiles.get = id => s.tiles.find(t => t.id === id);
  const tile = (id, flags) => {
    const doc = flagged({ id, uuid: `Scene.s.Tile.${id}`, documentName: "Tile", parent: s, hidden: true }, flags);
    s.tiles.push(doc);
    documents.set(doc.uuid, doc);
    return doc;
  };
  tile("t1", { ...(created ? { trapOrigin: true } : {}), ...(memo === "none" ? {} : { concealedTile: memo }) });
  tile("t2", {});
  const r1 = flagged({ id: "r1", uuid: "Scene.s.Region.r1", documentName: "Region", name: "r1", parent: s, behaviors: [], hidden: false,
    polygonTree: { testPoint: () => false } }, created ? { createdTrap: true } : {});
  s.regions.push(r1);
  documents.set(r1.uuid, r1);
  const settings = { disarmed, masked, triggerRegion: null, effectRegion: null, activation: "enter", hidden: { enabled: true, found: true },
    source: { uuid: source ? `Scene.s.Tile.${source}` : null, hidden: { enabled: true, found } } };
  r1.behaviors.push({ id: "b", uuid: `${r1.uuid}.RegionBehavior.b`, documentName: "RegionBehavior", type: TRAP_ZONE, disabled: false,
    region: r1, parent: r1, // toObject reads the system as it is now, so a test may write onto it.
    system: { ...structuredClone(settings), displayName: "", toObject() { const { toObject, ...rest } = this; return structuredClone(rest); } } });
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

  it("a trap out of play hides its origin tile, found or disarmed meanwhile; back in play, the tile takes its trap's state", () => {
    // Spotted and shown, then out of play: hidden, its memo « shown ».
    expect(originTileUpdates(scene({ masked: true, found: true, memo: "none" }).s))
      .toEqual([{ _id: "t1", hidden: true, "flags.darsh-loot.concealedTile": false }]);
    // Already hidden with its memo: nothing more to write while out of play.
    expect(originTileUpdates(scene({ masked: true, disarmed: true, created: false }).s)).toEqual([]);
    // Back in play, found meanwhile: shown; a GM-placed tile disarmed meanwhile: shown as it was.
    expect(originTileUpdates(scene({ found: true }).s)).toEqual([{ _id: "t1", hidden: false, "flags.darsh-loot.-=concealedTile": null }]);
    expect(originTileUpdates(scene({ disarmed: true, created: false }).s)).toEqual([{ _id: "t1", hidden: false, "flags.darsh-loot.-=concealedTile": null }]);
  });

  it("trap → hazard → trap: trigger, size and origin spotting given back; the origin tile shown as a hazard, hidden again after", () => {
    const { s, r1 } = scene();
    const tile = s.tiles[0];
    const settings = r1.behaviors[0].system;
    Object.assign(settings, { variant: "trap", minSize: "med", triggerRegion: "Scene.s.Region.t", hidden: { enabled: true, found: false } });
    const before = structuredClone({ minSize: settings.minSize, triggerRegion: settings.triggerRegion, hidden: settings.hidden, source: settings.source });
    const { changes, memo } = toHazard(settings);
    apply(settings, changes);
    sync(s, tile);
    expect(tile.hidden).toBe(false);
    apply(settings, toTrap(memo));
    sync(s, tile);
    expect({ minSize: settings.minSize, triggerRegion: settings.triggerRegion, hidden: settings.hidden, source: settings.source }).toEqual(before);
    expect(tile.hidden).toBe(true);
    expect(tile.getFlag("darsh-loot", "concealedTile")).toBe(false);
  });

  it("a chest masked from players hides its image even as another, spotted trap's origin; shown again with it", () => {
    const { s: sc } = scene({ found: true, memo: "none", created: false });
    const tile = sc.tiles[0];
    tile.hidden = false;
    const chest = flagged({ id: "c", uuid: "Scene.s.Region.c", documentName: "Region", name: "chest", parent: sc, hidden: true,
      polygonTree: { testPoint: () => false }, behaviors: [{ type: "darsh-loot.container", disabled: false, system: { trap: { enabled: false } } }] },
    { tile: "t1" });
    sc.regions.push(chest);
    documents.set(chest.uuid, chest);
    expect(originTileUpdates(sc)).toEqual([{ _id: "t1", hidden: true, "flags.darsh-loot.concealedTile": false }]);
    tile.hidden = true; tile.flags["darsh-loot"].concealedTile = false;
    chest.hidden = false;
    expect(originTileUpdates(sc)).toEqual([{ _id: "t1", hidden: false, "flags.darsh-loot.-=concealedTile": null }]);
  });

  it("a region createTrap made hides no tile anchored on it", () => {
    expect(regionOwnTiles(scene().r1)).toEqual([]);
  });

  it("a tile made as an origin is never a region's own, even while no trap names it (lot 5d)", () => {
    const { s, r1 } = scene({ created: false, source: null });
    r1.polygonTree.testPoint = () => true;
    s.tiles.get("t1").flags["darsh-loot"].trapOrigin = true;
    expect(regionOwnTiles(r1).map(t => t.id)).toEqual(["t2"]);
  });
});
