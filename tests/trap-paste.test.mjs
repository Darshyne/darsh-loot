/** TRP-195: a pasted trap token is a fresh trap, with zones of its own at the same place around it. */
import { beforeEach, describe, expect, it, vi } from "vitest";
const routes = vi.hoisted(() => ({}));
vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...(await original()),
  route: (hook, name, run) => { routes[`${hook} ${name}`] = run; }, routeClaim: (hook, name, run) => { routes[`${hook} ${name}`] = run; } }));
vi.mock("../module/scripts/runtime/follow.mjs", async original => ({ ...(await original()),
  movedShapes: (region, dx, dy) => region._source.shapes.map(s => ({ ...s, x: s.x + dx, y: s.y + dy })) }));
const { fakeScene, put, square, DAS } = await import("./fake-trap-scene.mjs");
const { clearTrapGroups } = await import("../module/scripts/adapter/trap-group.mjs");
const { copiedTrap, isTrapCopy } = await import("../module/scripts/core/trap-token.mjs");
const { registerTrapPaste } = await import("../module/scripts/runtime/trap-paste.mjs");
registerTrapPaste();
const before = routes["preCreateToken trap token: a pasted one is a fresh trap"], after = routes["createToken trap token: the zones of a pasted one"],
  gone = routes["deleteToken trap token: undone with its zones"];

let scene, warned;
const SPENT = { armed: false, disarmed: true, destroyed: true, triggeredAt: 12, masked: true, hidden: { enabled: true, dc: 17, found: true },
  source: { uuid: null, likeTrigger: true, hidden: { found: true } } };
const zone = (id, x, extra={}) => put(scene, "Region", { _id: id, name: id, color: "#f00", shapes: square(x, 100), elevation: { bottom: 0, top: 10 }, levels: ["l1"],
  behaviors: [], flags: { [DAS]: { trapZone: "tok", ...extra } } });
const original = trap => put(scene, "Token", { _id: "tok", name: "Darts", actorId: "npc", x: 300, y: 300, width: 1, height: 1, level: "l1", elevation: 0,
  flags: { [DAS]: { trapObject: true, trapTried: ["a"], trapMaskWas: false, trap: { enabled: true, effectOn: "opener", disarmDc: 19, ...trap } } } });

/** What Foundry does with a paste: the original's data at another place, the hooks around the write. */
async function paste(token, at, { options={}, into=scene }={}) {
  const data = { ...token.toObject(), _id: undefined, ...at }, draft = put(into, "Token", { ...data, _id: "copy" });
  draft.updateSource = changes => { for ( const [path, value] of Object.entries(changes) ) foundry.utils.setProperty(draft._source, path, value); };
  before(draft, data, options);
  const born = structuredClone(draft._source.flags[DAS].trap);
  clearTrapGroups();
  await after(draft, options, game.user.id);
  return { token: draft, born, trap: draft._source.flags[DAS].trap };
}

beforeEach(() => {
  vi.useFakeTimers();
  scene = fakeScene();
  game.scenes = { get: () => scene, has: () => true };
  Object.assign(game.user, { isGM: true });
  game.users.activeGM = { isSelf: true };
  warned = [];
  ui.notifications.warn = text => warned.push(text);
  clearTrapGroups();
});

describe("its state", () => {
  it("its DCs are not read again from its actor, even with the mark of an earlier version", async () => {
    const source = original({});
    Object.assign(source._source.flags[DAS], { trapChecksFrom: "Scene.old.Token.tok.Actor.npc" });
    Object.assign(source._source, { baseActor: { uuid: "Actor.npc" } });
    expect((await paste(source, { x: 800, y: 300 })).token.getFlag(DAS, "trapChecksFrom")).toBe("Actor.npc");
  });
  it("armed, never found, in play, nobody has searched for it; the settings stay", async () => {
    const { token, trap, born } = await paste(original({ ...SPENT, direction: 90, linked: false, rearm: "gm" }), { x: 800, y: 300 });
    expect(born).toMatchObject({ armed: true, disarmed: false, destroyed: false, triggeredAt: null, masked: false, hidden: { dc: 17, found: false }, source: { hidden: { found: false } } });
    expect(trap).toMatchObject({ disarmDc: 19, rearm: "gm", direction: 90, linked: false, effectOn: "opener" });
    for ( const mark of ["trapTried", "trapMaskWas", "trapPasted"] ) expect(token.getFlag(DAS, mark), mark).toBeUndefined();
  });
  it("one in plain sight stays so, one of 0.17 too", () => {
    expect(copiedTrap({ hidden: { enabled: false, found: true } })).toMatchObject({ effectOn: null, hidden: { enabled: false, found: false } });
  });
  it("the same trap put back, a trap dropped: no copy", () => {
    const own = { trapObject: true };
    expect(isTrapCopy(own, {})).toBe(true);
    for ( const options of [{ keepId: true }, { isUndo: true }, { dloTrapDelete: true }] ) expect(isTrapCopy(own, options)).toBe(false);
    expect(isTrapCopy({ trap: {} }, {})).toBe(false);
  });
});

describe("its zones", () => {
  const uuid = id => `${scene.uuid}.Region.${id}`;
  it("each is laid again at the same place around the copy; the original keeps its own", async () => {
    zone("slab", 500);
    zone("hall", 700, { layout: { id: "cone", rotation: 1, length: 3, anchor: { i: 3, j: 3 } } });
    const source = original({ triggerRegion: uuid("slab"), effectRegion: uuid("hall") });
    const { trap, born } = await paste(source, { x: 800, y: 500 });
    expect([born.triggerRegion, born.effectRegion]).toEqual([null, null]);   // never shared, not even for a moment
    const made = scene.regions.filter(r => r.getFlag(DAS, "trapZone") === "copy");
    expect(made.map(r => r._source.shapes[0])).toMatchObject([{ x: 1000, y: 300 }, { x: 1200, y: 300 }]);
    expect([trap.triggerRegion, trap.effectRegion]).toEqual(made.map(r => r.uuid));
    expect(made[1].getFlag(DAS, "layout")).toEqual({ id: "cone", rotation: 1, length: 3 });
    expect(source._source.flags[DAS].trap).toMatchObject({ triggerRegion: uuid("slab"), effectRegion: uuid("hall") });
    vi.runAllTimers();
    expect(warned).toEqual([]);
  });
  it("one region for both parts: one copy", async () => {
    zone("slab", 500);
    const { trap } = await paste(original({ triggerRegion: uuid("slab"), effectRegion: uuid("slab") }), { x: 800, y: 300 });
    expect(trap.triggerRegion).toBe(trap.effectRegion);
    expect(scene.regions.size).toBe(2);
  });
  it("another level and height: the copy's", async () => {
    zone("slab", 500);
    await paste(original({ triggerRegion: uuid("slab") }), { x: 800, y: 300, level: "l2", elevation: 20 });
    expect(scene.regions.find(r => r.getFlag(DAS, "trapZone") === "copy")._source).toMatchObject({ levels: ["l2"], elevation: { bottom: 20, top: 30 } });
  });
  it("on another scene, or refused by the server: none, and the GM is told once for the whole paste", async () => {
    zone("slab", 500);
    const source = original({ triggerRegion: uuid("slab") });
    const { trap } = await paste(source, { x: 800, y: 300 }, { into: fakeScene() });
    expect(trap.triggerRegion).toBeNull();
    scene.createEmbeddedDocuments = async () => { throw new Error("refused"); };
    expect((await paste(source, { x: 800, y: 300 })).trap.triggerRegion).toBeNull();
    vi.runAllTimers();
    expect(warned).toEqual(["DLO.TrapToken.ZonesNotCopied"]);
  });
  it("the paste undone: its zones go, the original's stay", async () => {
    zone("slab", 500);
    const { token } = await paste(original({ triggerRegion: uuid("slab") }), { x: 800, y: 300 });
    scene.tokens.delete("copy");
    clearTrapGroups();
    gone(token, {});
    expect(scene.regions.size).toBe(2);
    gone(token, { isUndo: true });
    await vi.waitFor(() => expect(scene.regions.map(r => r.id)).toEqual(["slab"]));
  });
});
