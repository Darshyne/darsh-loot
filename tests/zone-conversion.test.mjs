/**
 * TRP-154, on a fake scene whose every write can fail (tests/fake-trap-scene.mjs): a zone trap converted into a trap token and back. Every
 * write of each is broken in every way, then the page loaded again. What must hold: never two traps; in the end exactly one, the scene
 * being what it was or what the conversion makes of it; nothing the players had not found is ever shown.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { documents } from "./fake-foundry.mjs";
import { server, arm, watchLive, put, square, state, working, lever, reload, settle, fakeScene, npc, DAS } from "./fake-trap-scene.mjs";

const { MECHANISM_ZONE } = await import("../module/scripts/adapter/zone-behaviors.mjs");
const { syncTrapParts } = await import("../module/scripts/runtime/concealed-regions.mjs");
const { convertZone, readZoneTrap, toTokenEntries } = await import("../module/scripts/runtime/trap-to-token.mjs");
const { restoreZone, repairZoneConversions, zoneCopyEntries } = await import("../module/scripts/runtime/trap-to-token-back.mjs");
const { zoneCopies, writeZoneBackup } = await import("../module/scripts/adapter/zone-backup.mjs");
const { trapHandle, trapMasked } = await import("../module/scripts/adapter/trapped.mjs");
const { zoneCopy } = await import("../module/scripts/adapter/zone-backup.mjs");

console.warn = () => {};   // failures asked for

const HIDDEN = { enabled: true, skill: "prc", dc: 17, passive: null, radius: 25, found: false, text: "" };
/** `named`: a trigger of its own, with a teleporter; `origin`: `made` by the module, or the GM's `own` with its own detection. */
async function world({ named=false, origin="made", masked=false, seen=false }={}) {
  documents.clear();
  Object.assign(server, { scene: null, watch: null, told: null, found: false, late: false });
  const scene = fakeScene(), hidden = { ...HIDDEN, found: seen };
  documents.set("Actor.npc", npc());
  game.actors = { get: id => ((id === "npc") ? documents.get("Actor.npc") : undefined) };
  const texture = { src: "darts.webp", anchorX: 0.5, anchorY: 0.5, fit: "contain", scaleX: 1, scaleY: 1, tint: "#ffffff", alphaThreshold: 0.75 };
  if ( named ) put(scene, "Region", { _id: "slab", name: "slab", shapes: square(100, 100), hidden: masked, behaviors: [{ _id: "gate", type: "teleportToken", name: "gate", system: {} }] });
  const at = origin === "none" ? null : (origin === "made") ? `${scene.uuid}.Region.spot` : `${scene.uuid}.Tile.pic`;
  if ( at ) put(scene, "Tile", { _id: "pic", x: 750, y: 350, width: 100, height: 100, texture, hidden: origin === "made",
    flags: (origin === "made") ? { [DAS]: { concealedTile: false, trapOrigin: true } } : {} });
  if ( origin === "made" ) put(scene, "Region", { _id: "spot", name: "spot", shapes: square(700, 300), visibility: CONST.REGION_VISIBILITY.LAYER, behaviors: [],
    flags: { [DAS]: { createdTrap: true, trapSource: true, tile: "pic" } } });
  put(scene, "Region", { _id: "hall", name: "hall", shapes: square(500, 500), hidden: masked, visibility: CONST.REGION_VISIBILITY.LAYER, flags: { [DAS]: { createdTrap: true } }, behaviors: [
    { _id: "trap", type: `${DAS}.trap`, name: "Darts", disabled: false, flags: { [DAS]: { tried: ["a1"], checksFrom: "x" } }, system: { label: "Darts", actor: "Actor.npc",
      triggerRegion: named ? `${scene.uuid}.Region.slab` : null, activation: "enter", armed: true, rearm: "time", delay: 30, disarmDc: 19, masked,
      source: { uuid: at, likeTrigger: origin === "made", hidden }, hidden } }] });
  put(scene, "Region", { _id: "lever", name: "lever", shapes: square(0, 0), behaviors: [
    { _id: "mech", type: MECHANISM_ZONE, name: "Lever", system: { tile: null, actions: [{ type: "trap", target: `${scene.uuid}.Region.hall.RegionBehavior.trap`, mode: "toggle" }] } }] });
  game.scenes = new Map([[scene.id, scene]]);
  game.scenes[Symbol.iterator] = function() { return this.values(); };
  game.users.activeGM = { isSelf: true };
  arm();
  await syncTrapParts(scene);
  arm();
  watchLive(scene);
  // Another client answers each write: the parts follow the traps as they are at that moment.
  let busy = false;
  server.watch = async () => {
    if ( busy ) return;
    busy = true;
    const n = server.n, log = [...server.log];
    try { await syncTrapParts(scene); } finally { busy = false; Object.assign(server, { n, log }); }
  };
  return scene;
}
const zone = scene => scene.regions.get("hall").behaviors.get("trap");
const WORLDS = [["with the module's picture", {}], ["trigger elsewhere", { named: true }], ["the GM's own origin", { named: true, origin: "own" }], ["no picture", { origin: "none" }],
  ["out of play", { named: true, masked: true }], ["spotted", { named: true, seen: true }]];

describe.each(WORLDS)("a zone trap, %s", (_, options) => {
  let scene, before;
  beforeEach(async () => { scene = await world(options); before = state(scene); });
  const convert = () => convertZone(zone(scene));

  it("becomes one trap token, its lever following, nothing shown on the way", async () => {
    const token = await convert();
    const [h, ...more] = working(scene);
    expect([h?.uuid, more.length]).toEqual([token.uuid, 0]);
    expect([h.trap.disarmDc, h.trap.rearm, h.trap.delay, h.hidden.dc]).toEqual([19, "time", 30, 17]);
    expect([h.triggerRegion.id, h.effectRegion.id]).toEqual([options.named ? "slab" : "hall", "hall"]);
    expect([trapMasked(h), token.hidden]).toEqual([!!options.masked, !!options.masked || !options.seen]);
    expect(lever(scene)).toBe(token.uuid);
    expect(scene.tiles.has("pic")).toBe(options.origin === "own");
    expect(h.source.doc.id, "with no origin beside it, the token is its own").toBe((options.origin === "own") ? "pic" : token.id);
    expect(token.texture.src).toBe((options.origin ?? "made") === "made" ? "darts.webp" : "npc.webp");
    expect(token.getFlag(DAS, "trapTried")).toEqual(["a1"]);
    expect(server.shown.filter(s => !(options.seen && s.startsWith("Token")))).toEqual([]);
    expect(zoneCopies(scene).map(c => c.pending)).toEqual([null]);
    expect(zoneCopyEntries(h)).toHaveLength(2);
  });
  it("goes back exactly as it was, whatever was changed on the token", async () => {
    const token = await convert();
    await token.update({ [`flags.${DAS}.trap.disarmDc`]: 5, x: 0 });
    await restoreZone(scene, token.id);
    expect(state(scene)).toEqual(before);
    expect([zoneCopies(scene), lever(scene)]).toEqual([[], zone(scene).uuid]);
  });
  it.each([["convert"], ["back"]])("%s: broken at any write, in any way, then a load: one trap", async direction => {
    for ( const mode of ["fail", "veto", "ghost", "cut", "lost"] ) for ( let n = 1; ; n++ ) {
      scene = await world(options);
      let id = null;
      if ( direction === "back" ) { id = (await convert()).id; watchLive(scene); }
      arm(n, mode);
      const run = ((direction === "back") ? restoreZone(scene, id) : convert()).catch(() => {});
      await (["cut", "lost"].includes(mode) ? settle() : run);
      if ( server.n < n ) { expect(n).toBeGreaterThan(5); break; }
      const what = `${direction}, ${mode} at ${n} (${server.log[n - 1]})`;
      if ( working(scene).filter(h => !trapMasked(h)).length > 1 ) expect.fail(`two traps — ${what}`);
      reload(scene);
      arm();
      await repairZoneConversions();
      await syncTrapParts(scene);
      const traps = working(scene);
      if ( traps.length !== 1 ) expect.fail(`${traps.length} traps in the end — ${what}`);
      expect(trapMasked(traps[0]), what).toBe(!!options.masked);
      expect(lever(scene), what).toBe(traps[0].uuid);
      expect(zoneCopies(scene).map(c => c.pending), what).toEqual((traps[0].kind === "token") ? [null] : []);
      if ( traps[0].kind === "zone" ) expect(state(scene), what).toEqual(before);
      if ( !options.seen ) expect(server.shown, what).toEqual([]);
    }
  }, 60000);
});

describe("left alone or refused", () => {
  it("reading writes nothing; a click trap, a trap without its actor: the reason, nothing written", async () => {
    const scene = await world();
    readZoneTrap(zone(scene));
    zone(scene)._source.system.activation = "click";
    await expect(convertZone(zone(scene))).rejects.toThrow("Click");
    zone(scene)._source.system.activation = "enter";
    documents.delete("Actor.npc");
    await expect(convertZone(zone(scene))).rejects.toThrow("ActorGone");
    expect(server.n).toBe(0);
  });
  it("offered on a zone trap only, not on a hazard", async () => {
    const scene = await world(), h = trapHandle(zone(scene));
    expect(toTokenEntries(h)).toHaveLength(1);
    expect(toTokenEntries({ ...h, trap: { ...h.trap, variant: "hazard" } })).toEqual([]);
    expect(toTokenEntries({ ...h, kind: "container" })).toEqual([]);
  });
  it("a load: another connected GM's change is left alone; the copy of a token deleted goes", async () => {
    const scene = await world(), token = await convertZone(zone(scene));
    await writeZoneBackup(scene, "gone", { h: { doc: { id: "x", toObject: () => ({ type: `${DAS}.trap` }) }, region: scene.regions.get("lever") }, name: "x", gone: {}, masked: false });
    await scene.update({ [`flags.${DAS}.zoneBackups.gone.pending`]: { user: "gm2", to: "token" } });
    game.users.push({ id: "gm2", isGM: true, active: true });
    await repairZoneConversions();
    expect(zoneCopy(scene, "gone")).not.toBeNull();
    game.users.length = 0;
    await repairZoneConversions();
    expect(zoneCopies(scene).map(c => c.id)).toEqual([token.id]);
    await token.delete();
    await repairZoneConversions();
    expect(zoneCopies(scene)).toEqual([]);
  });
});
