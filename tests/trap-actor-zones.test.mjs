/** TRP-203, TRP-206 (2): an actor's zones laid with its token, both or neither; those of a placed trap kept on its actor. */
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../module/scripts/runtime/trap-gesture.mjs", () => ({ confirmOccupied: async () => true }));
vi.mock("../module/scripts/runtime/trap-ready.mjs", () => ({ placeableActor: async () => state.actor }));
const state = vi.hoisted(() => ({ actor: null }));
const { fakeScene, put, arm, square, DAS } = await import("./fake-trap-scene.mjs");
const { clearTrapGroups } = await import("../module/scripts/adapter/trap-group.mjs");
const { placeTrapToken } = await import("../module/scripts/runtime/trap-token-create.mjs");
const { actorZonesState, keepActorZones } = await import("../module/scripts/runtime/trap-actor-zones.mjs");
const { keptZonesContext } = await import("../module/scripts/apps/trap-editor-zones.mjs");
const { storedZones } = await import("../module/scripts/core/trap-definition.mjs");

const SLAB = { role: "trigger", shapes: [{ type: "rectangle", x: 2, y: 0, width: 1, height: 1, anchorX: 0, anchorY: 0, rotation: 0 }], elevation: { bottom: 0, top: 10 } };
const LINE = { role: "effect", layout: { id: "line", rotation: 0, length: 5 } };
let scene, warned, told, creation;

/** A token not created yet, as `getTokenDocument` gives it. */
function newToken(data, parent) {
  const source = { name: "Darts", actorId: "npc", width: 1, height: 1, level: "l1", elevation: 20, ...structuredClone(data), flags: {} };
  const doc = { documentName: "Token", parent, _source: source, get id() { return source._id ?? null; },
    updateSource: changes => { for ( const [path, value] of Object.entries(changes) ) foundry.utils.setProperty(source, path, structuredClone(value)); } };
  doc.constructor = { create: async (token, options) => { creation = options; return create(source); } };
  return doc;
}
let create;
const actorWith = zones => {
  const actor = { documentName: "Actor", uuid: "Actor.npc", id: "npc", name: "Darts", type: "npc", items: [], prototypeToken: { flags: { [DAS]: { trap: { enabled: true, disarmDc: 19, zones } } } },
    getTokenDocument: async (data, { parent }) => newToken(data, parent), updates: [],
    update: async changes => { actor.updates.push(changes); for ( const [path, value] of Object.entries(changes) ) foundry.utils.setProperty(actor, path, value); } };
  return actor;
};
const drop = () => placeTrapToken({ actor: "Actor.npc", point: { x: 350, y: 350 } });

beforeEach(() => {
  scene = fakeScene();
  Object.assign(scene.grid, { type: 1, isSquare: true });
  Object.assign(globalThis.canvas, { scene, dimensions: { rect: { contains: () => true } } });
  Object.assign(game.user, { isGM: true, can: () => true });
  CONST.TOKEN_DISPLAY_MODES ??= { OWNER_HOVER: 40, NONE: 0 };
  CONFIG.Token = { objectClass: { _getDropActorPosition: () => ({ x: 300, y: 300 }) } };
  [warned, told, creation] = [[], [], null];
  ui.notifications.warn = text => warned.push(text);
  ui.notifications.info = text => told.push(text);
  create = source => put(scene, "Token", source);
  arm();
  clearTrapGroups();
});

describe("dropped", () => {
  it("an actor without zones: one token and nothing else, as before", async () => {
    state.actor = actorWith(undefined);
    const token = await drop();
    expect([scene.regions.size, token.getFlag(DAS, "trap").triggerRegion, creation]).toEqual([0, null, { parent: scene }]);
  });
  it("its zones are laid around it, on its level and height, linked and named for it", async () => {
    state.actor = actorWith(storedZones([SLAB, LINE]));
    const token = await drop(), trap = token.getFlag(DAS, "trap");
    const [trigger, effect] = scene.regions.contents;
    expect([trap.triggerRegion, trap.effectRegion]).toEqual([trigger.uuid, effect.uuid]);
    expect(creation.keepId).toBe(true);
    expect(trap.zones).toBeNull();
    expect(trigger._source).toMatchObject({ shapes: [{ x: 500, y: 300, width: 100, height: 100 }], levels: ["l1"], elevation: { bottom: 20, top: 30 } });
    expect(effect._source).toMatchObject({ shapes: [{ x: 300, y: 300, width: 500, height: 100 }], levels: ["l1"] });
    for ( const region of [trigger, effect] ) expect(region.getFlag(DAS, "trapZone")).toBe(token.id);
    expect(effect.getFlag(DAS, "layout")).toEqual(LINE.layout);
    expect(warned).toEqual([]);
  });
  it("one zone for both parts", async () => {
    state.actor = actorWith(storedZones([{ ...SLAB, role: "both" }]));
    const trap = (await drop()).getFlag(DAS, "trap");
    expect(scene.regions.size).toBe(1);
    expect(trap.triggerRegion).toBe(trap.effectRegion);
  });
  it("a scene that cannot have them: the trap alone, said once", async () => {
    scene.grid.type = 0;
    scene.grid.isSquare = false;
    scene.grid.getOffset = () => ({ i: 300, j: 300 });
    state.actor = actorWith(storedZones([SLAB, LINE]));
    expect((await drop()).getFlag(DAS, "trap")).toMatchObject({ triggerRegion: null, effectRegion: null });
    expect([scene.regions.size, warned]).toEqual([0, ["DLO.TrapToken.Kept.LeftBoth"]]);
  });
  it.each([["the zones refused", 1, null], ["the token vetoed", 0, () => undefined], ["the token refused", 0, () => { throw new Error("no"); }]])("%s: neither", async (what, at, made) => {
    state.actor = actorWith(storedZones([SLAB, LINE]));
    arm(at, "fail");
    if ( made ) create = made;
    expect(await drop()).toBeNull();
    expect([scene.tokens.size, scene.regions.size]).toEqual([0, 0]);
  });
});

/** A placed trap of this actor, with these regions. */
function placed(actor, { trigger, effect }={}) {
  const region = (id, shapes, extra={}) => put(scene, "Region", { _id: id, name: id, shapes, levels: ["l1"], elevation: { bottom: null, top: null }, flags: { [DAS]: { trapZone: "tok", ...extra } } });
  if ( trigger ) region("slab", ...trigger);
  if ( effect && (effect !== trigger) ) region("hall", ...effect);
  const uuid = id => `${scene.uuid}.Region.${id}`;
  const token = put(scene, "Token", { _id: "tok", name: "Darts", actorId: "npc", x: 300, y: 300, width: 1, height: 1, level: "l1", elevation: 0, flags: { [DAS]: { trap: { enabled: true,
    effectOn: "opener", triggerRegion: trigger ? uuid("slab") : null, effectRegion: effect ? uuid((effect === trigger) ? "slab" : "hall") : null } } } });
  token.baseActor = actor;
  return token;
}
const line = [{ type: "rectangle", x: 300, y: 300, width: 500, height: 100, rotation: 0, hole: false }];
const carriedBy = actor => actor.prototypeToken.flags[DAS].trap.zones;

describe("kept on the actor", () => {
  it("a zone drawn by hand as its squares, a template as itself; then nothing left to keep", async () => {
    const actor = actorWith(undefined), token = placed(actor, { trigger: [square(500, 300)], effect: [line, { layout: LINE.layout }] });
    expect(actorZonesState(token)).toMatchObject({ carried: [], placed: true, same: false, reason: null });
    expect(await keepActorZones(token)).toBe(true);
    expect(carriedBy(actor)).toMatchObject({ version: 1, pieces: [{ role: "trigger", shapes: [{ x: 2, y: 0, width: 1, height: 1 }] }, LINE] });
    expect(actor.updates).toHaveLength(1);
    expect(actor.updates[0]).toEqual({ [`prototypeToken.flags.${DAS}.trap.zones`]: carriedBy(actor) });   // its other settings are not written
    expect(actorZonesState(token)).toMatchObject({ carried: ["trigger", "effect"], same: true });
  });
  it("a template reshaped by hand is no longer one", async () => {
    const actor = actorWith(undefined);
    await keepActorZones(placed(actor, { effect: [[{ ...line[0], width: 300 }], { layout: LINE.layout }] }));
    expect(carriedBy(actor).pieces).toMatchObject([{ role: "effect", shapes: [{ x: 0, width: 3 }] }]);
  });
  it("one region for both parts: one zone", async () => {
    const actor = actorWith(undefined), one = [square(500, 300)];
    await keepActorZones(placed(actor, { trigger: one, effect: one }));
    expect(carriedBy(actor).pieces.map(p => p.role)).toEqual(["both"]);
  });
  it("one region for both parts, laid from a template made for the trigger alone: kept as its squares, never lost", async () => {
    const actor = actorWith(undefined), one = [square(300, 300), { layout: { id: "tile", rotation: 0 } }], token = placed(actor, { trigger: one, effect: one });
    expect(await keepActorZones(token)).toBe(true);
    expect(carriedBy(actor).pieces).toMatchObject([{ role: "both", shapes: [{ x: 0, y: 0, width: 1, height: 1 }] }]);
    expect(actorZonesState(token)).toMatchObject({ carried: ["trigger", "effect"], same: true });
  });
  it.each([[undefined, "layout"], [0.5, "shapes"]])("a template with %s for its rotation: kept as its %s", async (rotation, kept) => {
    const actor = actorWith(undefined), token = placed(actor, { effect: [line, { layout: { id: "line", rotation, length: 5 } }] });
    await keepActorZones(token);
    expect(carriedBy(actor).pieces[0]).toHaveProperty(kept);
    expect(actorZonesState(token)).toMatchObject({ carried: ["effect"], same: true });
  });
  it("zones written by a later version are not overwritten", async () => {
    const actor = actorWith({ version: 2, pieces: [LINE] }), token = placed(actor, { trigger: [square(500, 300)] });
    expect(actorZonesState(token)).toMatchObject({ reason: "later", carried: [] });
    expect(await keepActorZones(token)).toBe(false);
    expect(actor.updates).toEqual([]);
  });
  it("a shape that cannot be carried: nothing is written, the reason is given", async () => {
    const actor = actorWith(undefined), token = placed(actor, { trigger: [square(500, 300)], effect: [[{ ...line[0], hole: true }]] });
    expect(actorZonesState(token).reason).toBe("hole");
    expect(await keepActorZones(token)).toBe(false);
    expect(actor.updates).toEqual([]);
  });
  it("a trap with no zone: said, or the actor's can be removed", async () => {
    expect(actorZonesState(placed(actorWith(undefined)))).toMatchObject({ carried: [], placed: false, reason: null });
    const actor = actorWith(storedZones([LINE])), token = placed(actor);
    expect(actorZonesState(token)).toMatchObject({ carried: ["effect"], placed: false, same: false });
    await keepActorZones(token);
    expect(carriedBy(actor)).toBeNull();
  });
  it("not at a player's", async () => {
    game.user.isGM = false;
    const actor = actorWith(storedZones([LINE]));
    expect(await keepActorZones(placed(actor))).toBe(false);
    expect(actor.updates).toEqual([]);
  });
});

describe("in the trap window", () => {
  const app = (zones, extra={}) => ({ actions: { actorZones: () => zones }, areaInfo: null, area: null, triggerZone: {}, drawnParts: new Set(), sceneSnapshots: new Map(),
    draft: { triggerRegion: null, effectRegion: null }, initial: { triggerRegion: null, effectRegion: null }, ...extra });
  const zones = { carried: [], placed: true, same: false, reason: null, name: "Darts" };
  it("no block for another carrier", () => expect(keptZonesContext(app(null))).toBeNull());
  it("ready, or greyed with its reason", () => {
    expect(keptZonesContext(app(zones))).toMatchObject({ off: false, tip: "", label: "DLO.TrapToken.Kept.Save" });
    expect(keptZonesContext(app({ ...zones, placed: false, same: true }))).toMatchObject({ off: true, hint: "DLO.TrapToken.Kept.NoZone", label: "DLO.TrapToken.Kept.Save" });
    expect(keptZonesContext(app({ ...zones, same: true }))).toMatchObject({ off: true, tip: "DLO.TrapToken.Kept.Same" });
    expect(keptZonesContext(app({ ...zones, reason: "hole" }))).toMatchObject({ off: true, tip: "DLO.TrapToken.Kept.ReasonHole" });
    expect(keptZonesContext(app({ ...zones, placed: false, carried: ["effect"] }))).toMatchObject({ off: false, label: "DLO.TrapToken.Kept.Remove" });
  });
  it("greyed while a zone of the window is not saved", () => {
    for ( const extra of [{ drawnParts: new Set(["trigger"]) }, { draft: { triggerRegion: "R.a", effectRegion: null } }, { zoneWanted: true }, { area: { id: "line" }, areaStart: "null" }] ) {
      expect(keptZonesContext(app(zones, extra)).tip).toBe("DLO.TrapToken.Kept.Unsaved");
    }
  });
});
