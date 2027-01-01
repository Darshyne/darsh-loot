/**
 * TRP-124 to TRP-131: a trap's source region and its image, on a fake scene whose writes can fail (tests/fake-trap-scene.mjs) — the
 * elements of the trap, what hides the image, what follows what, and the conversion of an older trap at « Save » with its undo.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { world, put, square, state, arm, DAS } from "./fake-trap-scene.mjs";
import { operation } from "../module/scripts/adapter/ledger.mjs";

const { trapHandle, trapMasked, maskingRegions, concealedTraps, sourceKnown } = await import("../module/scripts/adapter/trapped.mjs");
const { describeTrap, clearTrapGroups, outsideUsers, sceneTrapGroups } = await import("../module/scripts/adapter/trap-group.mjs");
const { deletionPlan } = await import("../module/scripts/core/trap-group.mjs");
const { sourceTile, trapSourceTiles, originTileUpdates, carriesObject } = await import("../module/scripts/adapter/trap-origin.mjs");
const { TRAP_ZONE } = await import("../module/scripts/adapter/trap-behavior.mjs");
const { sourceToConvert, convertSource } = await import("../module/scripts/runtime/trap-source-region.mjs");
const { saveDraft } = await import("../module/scripts/runtime/trap-export.mjs");
const { noteTileChange, noteRegionChange } = await import("../module/scripts/runtime/follow.mjs");

let scene;
/** A zone trap as the creation tool made it: before (`old`: its origin is the tile, linked to the trigger) or since TRP-124. */
function trap({ old=false, hidden=false, found=false }={}) {
  const uuid = (kind, id) => `${scene.uuid}.${kind}.${id}`;
  const region = (id, x, flags={}, behaviors=[]) => put(scene, "Region", { _id: id, name: id, shapes: square(x, 2000), hidden, levels: ["l1"],
    visibility: 0, elevation: { bottom: null, top: null }, flags: { [DAS]: { createdTrap: true, ...flags } }, behaviors });
  put(scene, "Tile", { _id: "img", x: 2050, y: 2050, width: 100, height: 100, elevation: 20, rotation: 0, levels: ["l1"], hidden: true,
    texture: { src: "darts.webp", anchorX: 0.5, anchorY: 0.5 }, flags: { [DAS]: { trapOrigin: true, concealedTile: false } } });
  region("plate2", 2000, old ? { tile: "img" } : {});
  region("zone", 2000, {}, [{ _id: "trap", type: TRAP_ZONE, name: "Darts", system: { label: "Darts", triggerRegion: uuid("Region", "plate2"),
    hidden: { enabled: true, found: false }, source: { uuid: old ? uuid("Tile", "img") : uuid("Region", "src"), hidden: { enabled: true, found } } } }]);
  if ( !old ) region("src", 2000, { trapSource: true, tile: "img" });
  clearTrapGroups();
  const doc = scene.regions.get("zone").behaviors.get("trap");
  return { doc, target: doc, kind: "zone", scene, h: () => trapHandle(doc) };
}
const draftOf = (carrier, uuid=carrier.doc._source.system.source.uuid) => ({ label: "Darts", triggerRegion: carrier.doc._source.system.triggerRegion, source: { uuid } });
const kinds = h => Object.fromEntries(describeTrap(h).elements.map(e => [e.uuid.split(".").pop(), e.roles.join("+")]));

beforeEach(async () => {
  scene = await world();
  Object.assign(scene.grid, { getOffset: p => ({ i: Math.floor(p.y / 100), j: Math.floor(p.x / 100) }),
    getCenterPoint: ({ i, j }) => ({ x: (j * 100) + 50, y: (i * 100) + 50 }) });
});

describe("the source region and its image are elements of the trap (TRP-131)", () => {
  it("roles origin and image; both deleted with the trap", () => {
    const t = trap();
    expect(kinds(t.h())).toEqual({ trap: "carrier", plate2: "trigger", zone: "effect", src: "origin", img: "image" });
    const plan = deletionPlan({ starts: [scene.tiles.get("img").uuid], traps: sceneTrapGroups(scene).traps, others: outsideUsers(scene) });
    expect(plan.remove.map(e => e.uuid.split(".").pop()).sort()).toEqual(["img", "plate2", "src", "zone"]);
    expect(plan.kept).toEqual([]);
  });
  it("a region the GM named as origin does not bring its picture along", async () => {
    const t = trap();
    put(scene, "Region", { _id: "statue2", name: "statue", shapes: square(0, 0), flags: { [DAS]: { tile: "vase2" } }, behaviors: [] });
    put(scene, "Tile", { _id: "vase2", x: 50, y: 50, texture: { src: "vase.webp" } });
    await t.doc.update({ "system.source.uuid": scene.regions.get("statue2").uuid });
    clearTrapGroups();
    expect(kinds(t.h())).not.toHaveProperty("vase2");
    expect(sourceTile(scene.regions.get("statue2"))).toBeNull();
    expect(maskingRegions(t.h()).map(r => r.id)).not.toContain("statue2");
  });
  it("its « Hidden » box takes the trap out of play; it is no object of its own", async () => {
    const t = trap({ found: true });
    expect(trapMasked(t.h())).toBe(false);
    expect(carriesObject(scene.regions.get("src"))).toBe(false);
    await scene.regions.get("src").update({ hidden: true });
    expect(trapMasked(t.h())).toBe(true);
  });
});

describe("the image shows with the source region's own detection (TRP-127)", () => {
  it("hidden while unspotted, shown once spotted, hidden again out of play", async () => {
    const t = trap();
    expect([...trapSourceTiles(scene)].map(x => x.id)).toContain("img");
    const mine = () => originTileUpdates(scene).filter(u => u._id === "img");
    expect(mine()).toEqual([]);   // hidden already, its memo set
    await t.doc.update({ "system.source.hidden.found": true });
    expect(mine()).toEqual([{ _id: "img", hidden: false, [`flags.${DAS}.-=concealedTile`]: null }]);
    await scene.tiles.get("img").update({ hidden: false, [`flags.${DAS}.-=concealedTile`]: null });
    await scene.regions.get("plate2").update({ hidden: true });
    expect(mine()).toEqual([{ _id: "img", hidden: true, [`flags.${DAS}.concealedTile`]: false }]);
  });
});

describe("the origin found with its trigger (TRP-136)", () => {
  const toFind = t => concealedTraps(scene).filter(x => x.doc === t.doc).map(x => x.kind);
  it("ticked: one thing to find, the image hidden while the trigger is, shown with it", async () => {
    const t = trap();
    await t.doc.update({ "system.source.likeTrigger": true, "system.source.hidden": { enabled: true, found: true } });
    expect(toFind(t)).toEqual(["trap"]);
    expect([sourceKnown(t.h()), t.h().source.hidden.found]).toEqual([false, false]);
    await t.doc.update({ "system.hidden.found": true });
    expect([toFind(t), sourceKnown(t.h())]).toEqual([[], true]);
  });
  it("unticked, or never written: found on its own", async () => {
    const t = trap();
    await t.doc.update({ "system.hidden.found": true, "system.source.hidden": { enabled: true, found: false } });
    for ( const like of [null, false] ) {
      await t.doc.update({ "system.source.likeTrigger": like });
      expect([toFind(t), sourceKnown(t.h())]).toEqual([["trapSource"], false]);
    }
  });
});

describe("the image goes with its region, never the other way (TRP-125)", () => {
  const FOLLOW = { tile: `${DAS}FollowTile`, region: `${DAS}FollowRegion`, group: `${DAS}FollowGroup`, batch: `${DAS}FollowBatch` };
  it("the image moved: nothing is asked to follow", () => {
    trap();
    const options = {};
    noteTileChange(scene.tiles.get("img"), { x: 2500, elevation: 40, levels: ["l2"] }, options);
    expect([options[FOLLOW.tile], options[FOLLOW.batch]]).toEqual([undefined, undefined]);
    expect(options[FOLLOW.group].img).toMatchObject({ dx: 0, dy: 0, dz: 0, levels: null });
  });
  it("an older trap's tile still takes its trap along until it is converted", () => {
    trap({ old: true });
    const options = {};
    noteTileChange(scene.tiles.get("img"), { x: 2500 }, options);
    expect(options[FOLLOW.tile].img).toMatchObject({ x: 2050 });
    expect(options[FOLLOW.group].img).toMatchObject({ dx: 450 });
  });
  it("the region raised by its floor alone: the image is raised as much", () => {
    trap();
    const options = {};
    noteRegionChange(scene.regions.get("src"), { elevation: { bottom: 35 } }, options);
    expect(options[FOLLOW.region].src).toEqual({ dx: 0, dy: 0, dz: 15 });   // from the image's own height, 20
  });
});

describe("an older trap is converted at « Save » (TRP-130)", () => {
  const convert = (carrier, then=async () => {}) => operation({ label: "save", journal: false }, async op => {
    const { changes } = await convertSource(carrier, draftOf(carrier), op);
    await carrier.doc.update(changes);
    op.did("save", () => carrier.doc.update({ "system.source.uuid": scene.tiles.get("img").uuid }));
    await then();
  });
  it("a purple region on the tile's square, the tile its image, the trigger untied", async () => {
    const t = trap({ old: true });
    await convert(t);
    clearTrapGroups();
    const src = t.h().source.doc;
    expect(src.toObject()).toMatchObject({ name: "DLO.TrapCreate.SourceName", color: "#8e6fc8", levels: ["l1"], hidden: false,
      shapes: [{ type: "rectangle", x: 2000, y: 2000, width: 100, height: 100 }], elevation: { bottom: 20, top: null },
      flags: { [DAS]: { createdTrap: true, trapSource: true, tile: "img" } } });
    expect(sourceTile(src)?.id).toBe("img");
    expect(scene.regions.get("plate2").getFlag(DAS, "tile")).toBeUndefined();
    expect(Object.values(kinds(t.h())).sort()).toEqual(["carrier", "effect", "image", "origin", "trigger"]);
    expect(sourceToConvert(t, draftOf(t))).toBeNull();   // once
  });
  it("out of play, its new region is hidden like the others", async () => {
    const t = trap({ old: true, hidden: true });
    await convert(t);
    expect(t.h().source.doc.hidden).toBe(true);
  });
  it("a « Save » that fails afterwards puts everything back", async () => {
    const t = trap({ old: true });
    const before = state(scene);
    await expect(convert(t, () => { throw new Error("refused"); })).rejects.toThrow();
    expect(state(scene)).toEqual(before);
  });
  it.each([1, 2, 3])("write %i of the conversion fails: everything is as before", async n => {
    const t = trap({ old: true });
    const before = state(scene);
    arm(n, "fail");
    await expect(convert(t)).rejects.toThrow();
    arm();
    expect(state(scene)).toEqual(before);
  });
  it("a tile the GM placed is never converted, nor a trap whose trap token's copy is kept", async () => {
    const t = trap({ old: true });
    expect(sourceToConvert(t, draftOf(t, scene.tiles.get("img").uuid))?.id).toBe("img");
    scene.flags[DAS] = { trapBackups: { trap: { name: "token" } } };
    expect(sourceToConvert(t, draftOf(t))).toBeNull();
    delete scene.flags[DAS];
    await scene.tiles.get("img").update({ [`flags.${DAS}.-=trapOrigin`]: null });
    expect(sourceToConvert(t, draftOf(t))).toBeNull();
  });
  it("the image of a source region picked by hand: that region is named, no second one", async () => {
    const t = trap();
    const count = scene.regions.size;
    const { changes } = await convertSource(t, draftOf(t, scene.tiles.get("img").uuid), { did: () => {} });
    expect(changes).toEqual({ "system.source.uuid": scene.regions.get("src").uuid });
    expect(scene.regions.size).toBe(count);
  });
  it("« Save » with nothing changed still writes a trap to convert, and only that one", async () => {
    const old = trap({ old: true });
    const draft = { ...draftOf(old), hidden: {}, variant: "trap" };
    let calls = 0;
    const save = async changes => { calls++; expect(changes).toEqual({}); return true; };
    expect(await saveDraft(old, draft, structuredClone(draft), {}, save)).toBe(true);
    expect(calls).toBe(1);
    await scene.tiles.get("img").update({ [`flags.${DAS}.-=trapOrigin`]: null });
    expect(await saveDraft(old, draft, structuredClone(draft), {}, save)).toBe(true);
    expect(calls).toBe(1);
  });
});
