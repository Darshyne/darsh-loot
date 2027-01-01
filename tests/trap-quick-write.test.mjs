/** TRP-231, TRP-233, TRP-234: « Confirm » of the quick zones on a scene — all or nothing at every write that breaks —, and the one Ctrl+Z that gives them back. */
import { beforeEach, describe, expect, it } from "vitest";
const { fakeScene, put, arm, server, state, square, DAS } = await import("./fake-trap-scene.mjs");
const { clearTrapGroups } = await import("../module/scripts/adapter/trap-group.mjs");
const { trapHandle } = await import("../module/scripts/adapter/trapped.mjs");
const { CONTAINER_TYPE } = await import("../module/scripts/adapter/container-behavior.mjs");
const { zoneOf } = await import("../module/scripts/core/trap-quick-zones.mjs");
const undoHooks = [], on = Hooks.on;
Hooks.on = (hook, fn) => ((hook === "preUpdateToken") ? undoHooks.push(fn) : on?.(hook, fn));
const { readZones, registerQuickWrite, writeZones } = await import("../module/scripts/runtime/trap-quick-write.mjs");
registerQuickWrite();
Hooks.on = on;

const FRAME = { kind: "square", size: 100 };
const zone = (...cells) => ({ cells: new Set(cells), solid: [] });
let scene, token, history, warned;
const trap = () => trapHandle(token), flags = () => token._source.flags[DAS].trap;
const region = (id, shapes, more={}) => put(scene, "Region", { _id: id, name: id, shapes, flags: { [DAS]: { trapZone: "tok" } }, behaviors: [], ...more });
const link = (trigger, effect) => Object.assign(flags(), { triggerRegion: trigger && `${scene.uuid}.Region.${trigger}`, effectRegion: effect && `${scene.uuid}.Region.${effect}` });
const mine = () => scene.regions.contents.filter(r => r.id !== "auto");
const squares = r => [...zoneOf(r.toObject().shapes, FRAME).cells].sort().join(" ");
const write = (trigger, effect) => { clearTrapGroups(); const h = trap(); return writeZones(h, readZones(h), { trigger, effect }); };
/** The core's Ctrl+Z: the last line of the history; the hook takes it over. */
async function undo() {
  const { _id, ...changes } = history.pop();
  clearTrapGroups();
  expect(undoHooks.some(fn => fn(token, changes, { isUndo: true }, game.user.id) === false)).toBe(true);
  await new Promise(r => setTimeout(r, 20));
}

beforeEach(() => {
  scene = fakeScene();
  Object.assign(scene.grid, { type: 1, isSquare: true });
  Object.assign(server, { scene: null, watch: null, told: null });
  [history, warned] = [[], []];
  Object.assign(globalThis.canvas, { scene, tokens: { storeHistory: (type, data) => history.push(...data) } });
  game.user.isGM = true;
  ui.notifications.warn = text => warned.push(text);
  put(scene, "Region", { _id: "auto", name: "auto", shapes: square(300, 300), flags: { [DAS]: { trapToken: "tok" } }, behaviors: [] });
  token = put(scene, "Token", { _id: "tok", name: "Darts", actorId: "npc", x: 300, y: 300, width: 1, height: 1, level: "l1",
    flags: { [DAS]: { trap: { enabled: true, effectOn: "opener", triggerRegion: null, effectRegion: null } } } });
  clearTrapGroups();
  arm();
});

describe("a trap token", () => {
  it("its own squares are read; the first squares make its regions, on its level, and the links", async () => {
    expect(readZones(trap())).toMatchObject({ hits: "opener", regions: { trigger: null, effect: null }, blocked: { trigger: null, effect: null } });
    expect([...readZones(trap()).zones.trigger.cells]).toEqual(["3,3"]);
    expect(await write(zone("3,3", "3,4"), zone("5,5"))).toEqual({ hits: "zone" });
    expect(mine().map(squares)).toEqual(["3,3 3,4", "5,5"]);
    expect(mine().every(r => r.levels.join() === "l1")).toBe(true);
    expect([flags().triggerRegion, flags().effectRegion]).toEqual(mine().map(r => r.uuid));
  });
  it("one region for both, then split: it stays the trigger's, with its heights and its name; the effect takes the same heights", async () => {
    region("B", square(500, 500), { name: "The GM's own", color: "#123456", elevation: { bottom: 0, top: 10 }, behaviors: [{ _id: "mud", type: "modifyMovementCost", name: "mud", system: {} }] });
    link("B", "B");
    expect(await write(zone("5,5", "5,6"), zone("5,5"))).toEqual({ hits: "zone" });
    const [b, effect] = mine();
    expect([b.name, b.color, squares(b), b.behaviors.size]).toEqual(["The GM's own", "#123456", "5,5 5,6", 1]);
    expect([squares(effect), effect._source.elevation, flags().effectRegion]).toEqual(["5,5", { bottom: 0, top: 10 }, effect.uuid]);
  });
  it("a template changed this way is a drawn zone, and still goes when the effect loses it", async () => {
    region("E", square(500, 500), { flags: { [DAS]: { layout: { id: "single" } } } });
    link(null, "E");
    await write(zone("3,3"), zone("5,5", "5,6"));
    expect(mine()[0].getFlag(DAS, "layout")).toBeNull();
    expect(await write(zone("3,3"), zone())).toEqual({ hits: "opener" });
    expect([mine().length, flags().effectRegion, flags().effectOn]).toEqual([0, null, "opener"]);
  });
  it("out of play: new regions are born hidden", async () => {
    flags().masked = true;
    await write(zone("3,3", "3,4"), zone());
    expect(mine()[0].hidden).toBe(true);
  });
  it("a region another trap uses, or on another level alone, is not reshaped from here", () => {
    region("S", square(500, 500));
    region("L", square(700, 500), { levels: ["l2"] });
    link("S", "L");
    put(scene, "Token", { _id: "other", name: "other", actorId: "npc", x: 900, y: 300, width: 1, height: 1, flags: { [DAS]: { trap: { enabled: true, effectOn: "opener", triggerRegion: `${scene.uuid}.Region.S` } } } });
    clearTrapGroups();
    expect(readZones(trap()).blocked).toEqual({ trigger: "shared", effect: "level" });
  });
  it("whatever changes the zones changes their sign", () => {
    region("T", square(500, 500));
    link("T", null);
    const signs = [readZones(trap()).sign];
    scene.regions.get("T")._source.shapes = square(600, 500);
    signs.push(readZones(trap()).sign);
    flags().effectOn = "attack";
    signs.push(readZones(trap()).sign);
    expect(new Set(signs).size).toBe(3);
  });
});

describe("one Ctrl+Z on the tokens", () => {
  it.each([
    ["regions made", () => {}, [zone("3,3", "3,4"), zone("5,5")]],
    ["regions reshaped", () => { region("T", square(500, 500)); region("E", square(700, 500)); link("T", "E"); }, [zone("5,5", "5,6"), zone("8,8")]],
    ["a region split", () => { region("B", square(500, 500)); link("B", "B"); }, [zone("5,6"), zone("5,5")]],
    ["an effect removed", () => { region("E", square(700, 500)); link(null, "E"); }, [zone("3,3"), zone()]]
  ])("%s: everything as it was", async (name, prepare, after) => {
    prepare();
    const before = state(scene);
    await write(...after);
    expect(state(scene)).not.toEqual(before);
    expect(history).toHaveLength(1);
    await undo();
    expect(state(scene)).toEqual(before);
    expect(warned).toEqual([]);
  });
  it("two in a row, two Ctrl+Z", async () => {
    const before = state(scene);
    await write(zone("3,3", "3,4"), zone());
    const between = state(scene);
    await write(zone("3,3", "3,4"), zone("5,5"));
    await undo();
    expect(state(scene)).toEqual(between);
    await undo();
    expect(state(scene)).toEqual(before);
  });
  it("edited by hand since: refused, with its reason, and nothing changes", async () => {
    await write(zone("3,3", "3,4"), zone());
    mine()[0]._source.shapes = square(900, 900);
    const now = state(scene);
    await undo();
    expect(state(scene)).toEqual(now);
    expect(warned).toHaveLength(1);
  });
});

it.each([
  ["a circle", { type: "circle", hole: false, x: 850, y: 850, radius: 140, gridBased: false }, { radius: 300 }],
  ["a polygon", { type: "polygon", hole: false, points: [800, 800, 950, 800, 900, 950] }, { points: [800, 800, 950, 800, 900, 1200] }]
])("%s beside the squares changed by hand since: Ctrl+Z is refused too", async (name, solid, edit) => {
  region("T", [solid]);
  link("T", null);
  await write({ cells: new Set(["5,5"]), solid: [solid] }, zone());
  const shapes = scene.regions.get("T")._source.shapes;
  scene.regions.get("T")._source.shapes = shapes.map(s => (s.type === solid.type) ? { ...s, ...edit } : s);
  const now = state(scene);
  await undo();
  expect(state(scene)).toEqual(now);
  expect(warned).toHaveLength(1);
});

describe("a write that breaks", () => {
  // Split of a « both » region: one creation, one reshape, the links.
  const prepare = () => { region("B", square(500, 500)); link("B", "B"); };
  for ( const at of [1, 2, 3] ) for ( const mode of ["fail", "veto", "ghost"] ) it(`write ${at}, ${mode}: everything put back, no line of history`, async () => {
    prepare();
    const before = state(scene);
    arm(at, mode);
    await expect(write(zone("5,6"), zone("5,5"))).rejects.toThrow();
    expect(state(scene)).toEqual(before);
    expect(history).toHaveLength(0);
  });
});

it("a trapped chest: its effect area alone, no history, and « whoever opens it » without a square", async () => {
  put(scene, "Region", { _id: "chest", name: "Chest", shapes: square(900, 900), levels: ["l1"], behaviors: [{ _id: "box", type: CONTAINER_TYPE, name: "box",
    system: { trap: { enabled: true, effectMode: "openerAround", effectRegion: null } } }] });
  const chest = scene.regions.get("chest").behaviors.get("box");
  const now = () => { clearTrapGroups(); const h = trapHandle(chest); return [h, readZones(h)]; };
  expect(now()[1]).toMatchObject({ hits: "openerAround", blocked: { trigger: "container", effect: null }, own: null });
  expect(await writeZones(...now(), { trigger: zone(), effect: zone("9,8") })).toEqual({ hits: "zone" });
  expect([squares(mine().at(-1)), chest._source.system.trap.effectRegion, chest._source.system.trap.effectMode]).toEqual(["9,8", mine().at(-1).uuid, "opener"]);
  expect(await writeZones(...now(), { trigger: zone(), effect: zone() })).toEqual({ hits: "opener" });
  expect([mine().length, chest._source.system.trap.effectRegion, history.length]).toEqual([1, null, 0]);
});
