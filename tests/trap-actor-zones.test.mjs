/** TRP-203 to TRP-206: an actor's zones shown, then laid with its token, both or neither; a placed trap's kept on its actor, or taken from it. */
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../module/scripts/runtime/trap-gesture.mjs", () => ({ confirmOccupied: async () => true }));
vi.mock("../module/scripts/runtime/trap-ready.mjs", () => ({ placeableActor: async () => { state.made++; return state.actor; }, actorToPlace: async () => state.actor }));
vi.mock("../module/scripts/runtime/trap-zones-preview.mjs", async original => ({ possibleZones: (await original()).possibleZones, confirmZones: (...args) => state.confirm(...args) }));
const state = vi.hoisted(() => ({ actor: null, made: 0, confirm: null }));
const { fakeScene, put, arm, square, DAS } = await import("./fake-trap-scene.mjs");
const { clearTrapGroups } = await import("../module/scripts/adapter/trap-group.mjs");
const { placeTrapToken } = await import("../module/scripts/runtime/trap-token-create.mjs");
const { actorZonesState, keepActorZones, registerActorZones, takeActorZones } = await import("../module/scripts/runtime/trap-actor-zones.mjs");
const { keptZonesContext } = await import("../module/scripts/apps/trap-editor-zones.mjs");
const { storedZones, turnPieces } = await import("../module/scripts/core/trap-definition.mjs");

const SLAB = { role: "trigger", shapes: [{ type: "rectangle", x: 2, y: 0, width: 1, height: 1, anchorX: 0, anchorY: 0, rotation: 0 }], elevation: { bottom: 0, top: 10 } };
const LINE = { role: "effect", layout: { id: "line", rotation: 0, length: 5 } };
let scene, warned, told, creation, history;
const undoHooks = [], on = Hooks.on;
Hooks.on = (hook, fn) => ((hook === "preUpdateToken") ? undoHooks.push(fn) : on?.(hook, fn));
registerActorZones();
Hooks.on = on;
/** The core's Ctrl+Z: the last line of the history, written back unless a hook refuses it. */
async function undo(token) {
  const { _id, ...changes } = history.pop();
  if ( undoHooks.some(fn => fn(token, changes, { isUndo: true }, game.user.id) === false) ) return void await new Promise(r => setTimeout(r, 20));
  throw new Error("the core wrote it alone");
}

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
  [warned, told, creation, history] = [[], [], null, []];
  canvas.tokens = { storeHistory: (type, data) => history.push(...data) };
  Object.assign(state, { made: 0, confirm: async (token, pieces) => pieces });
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

describe("shown before it is laid (TRP-204)", () => {
  it("given up: nothing is written, not even the actor", async () => {
    state.actor = actorWith(storedZones([SLAB, LINE]));
    state.confirm = async () => null;
    expect(await drop()).toBeNull();
    expect([scene.tokens.size, scene.regions.size, state.made, warned, told]).toEqual([0, 0, 0, [], []]);
  });
  it("shown at the token's place; what is laid is what was turned", async () => {
    let at = null;
    state.actor = actorWith(storedZones([LINE]));
    state.confirm = async (token, pieces) => { at = [token._source.x, token._source.y, scene.tokens.size]; return turnPieces(pieces, 1, { width: 1, height: 1 }); };
    await drop();
    expect(at).toEqual([300, 300, 0]);
    expect(scene.regions.contents[0]._source.shapes).toMatchObject([{ x: 300, y: 300, width: 100, height: 500 }]);
    expect(carriedBy(state.actor).pieces).toEqual([LINE]);   // the actor is not turned
  });
  it("an actor without zones is asked nothing", async () => {
    state.actor = actorWith(undefined);
    state.confirm = () => { throw new Error("asked"); };
    expect(await drop()).not.toBeNull();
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

describe("taken from the actor (TRP-206)", () => {
  const trapOf = token => token.getFlag(DAS, "trap");
  it("its former zones go, the actor's come, linked; the actor is not written", async () => {
    const actor = actorWith(storedZones([LINE])), token = placed(actor, { trigger: [square(500, 300)], effect: [[square(600, 600)[0]]] });
    expect(await takeActorZones(token)).toBe(true);
    const [region] = scene.regions.contents;
    expect([scene.regions.size, trapOf(token).triggerRegion, trapOf(token).effectRegion]).toEqual([1, null, region.uuid]);
    expect(region._source.shapes).toMatchObject([{ x: 300, y: 300, width: 500 }]);
    expect([actor.updates, told]).toEqual([[], ["DLO.TrapToken.Kept.Taken"]]);
  });
  it("one zone for both parts goes too", async () => {
    const one = [square(500, 300)], token = placed(actorWith(storedZones([LINE])), { trigger: one, effect: one });
    await takeActorZones(token);
    expect([scene.regions.has("slab"), scene.regions.size]).toEqual([false, 1]);
  });
  it("a zone another trap uses stays as it is (TRP-83)", async () => {
    const token = placed(actorWith(storedZones([LINE])), { trigger: [square(500, 300)] });
    put(scene, "Token", { _id: "other", name: "Other", actorId: "npc", x: 900, y: 900, width: 1, height: 1, level: "l1", elevation: 0,
      flags: { [DAS]: { trap: { enabled: true, effectOn: "opener", triggerRegion: `${scene.uuid}.Region.slab`, effectRegion: null } } } });
    clearTrapGroups();
    const before = structuredClone(scene.regions.get("slab")._source);
    expect(await takeActorZones(token)).toBe(true);
    expect(scene.regions.get("slab")._source).toEqual(before);
    expect(trapOf(token).triggerRegion).toBeNull();
  });
  it("given up, or refused on the way: it keeps what it had", async () => {
    for ( const at of [0, 1, 2] ) {
      scene.regions.clear(); scene.tokens.clear(); clearTrapGroups();
      const token = placed(actorWith(storedZones([LINE])), { trigger: [square(500, 300)] }), before = structuredClone(trapOf(token));
      if ( !at ) state.confirm = async () => null; else { state.confirm = async (t, pieces) => pieces; arm(at, "fail"); }
      expect(await takeActorZones(token)).toBe(false);
      expect([trapOf(token), [...scene.regions.keys()]]).toEqual([before, ["slab"]]);
    }
  });
  it("one Ctrl+Z gives all back: the links, the zones as they were, a part the actor has none for included", async () => {
    const token = placed(actorWith(storedZones([LINE])), { trigger: [square(500, 300)], effect: [[square(600, 600)[0]]] }), links = structuredClone(trapOf(token));
    const shapes = () => [...scene.regions.values()].map(r => [r.id, r._source.shapes]).sort(), before = structuredClone(shapes());
    await takeActorZones(token);
    expect([scene.regions.size, history.length]).toEqual([1, 1]);
    await undo(token);
    expect([trapOf(token), shapes(), warned]).toEqual([links, before, []]);
  });
  it("undone, refused on the way: it keeps the zones it had taken", async () => {
    for ( const at of [1, 2] ) {
      scene.regions.clear(); scene.tokens.clear(); clearTrapGroups(); warned.length = 0;
      const token = placed(actorWith(storedZones([LINE])), { trigger: [square(500, 300)] });
      await takeActorZones(token);
      const taken = structuredClone([trapOf(token), [...scene.regions.keys()]]);
      arm(at, "fail");
      await undo(token);
      expect([[trapOf(token), [...scene.regions.keys()]], warned.length]).toEqual([taken, 1]);
      arm();
    }
  });
  it("a trap out of play: its new zones are hidden as its former ones were", async () => {
    const token = placed(actorWith(storedZones([LINE])), { trigger: [square(500, 300)] });
    token._source.flags[DAS].trap.masked = true;
    await takeActorZones(token);
    expect(scene.regions.contents.map(r => r._source.hidden)).toEqual([true]);
  });
  it("nothing to take: not asked", async () => {
    state.confirm = () => { throw new Error("asked"); };
    expect(await takeActorZones(placed(actorWith(undefined)))).toBe(false);
    game.user.isGM = false;
    expect(await takeActorZones(placed(actorWith(storedZones([LINE]))))).toBe(false);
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
  it("the actor's zones can be taken, or why not", () => {
    const take = extra => keptZonesContext(app({ ...zones, carried: ["effect"], possible: true, elsewhere: false, ...extra })).take;
    expect(take({})).toMatchObject({ off: false, hint: "DLO.TrapToken.Kept.TakeHint" });
    expect(take({ reason: "hole" }).off).toBe(false);   // what this trap has does not matter: it is replaced
    for ( const [extra, key] of [[{ carried: [] }, "TrapToken.Kept.TakeNone"], [{ same: true }, "TrapToken.Kept.TakeSame"], [{ reason: "later" }, "TrapToken.Kept.ReasonLater"],
      [{ elsewhere: true }, "TrapEditor.Element.OtherScene"], [{ possible: false }, "TrapToken.Kept.TakeGrid"]] ) expect(take(extra)).toMatchObject({ off: true, tip: `DLO.${key}` });
  });
  it("greyed while a zone of the window is not saved", () => {
    for ( const extra of [{ drawnParts: new Set(["trigger"]) }, { draft: { triggerRegion: "R.a", effectRegion: null } }, { zoneWanted: true }, { area: { id: "line" }, areaStart: "null" }] ) {
      expect(keptZonesContext(app(zones, extra)).tip).toBe("DLO.TrapToken.Kept.Unsaved");
    }
  });
});
