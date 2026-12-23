/**
 * A deposit opens the chest, by the character who really deposits (pilot's second review of fix/pointer-readers, 2026-12-23). The
 * window's character is only the one preferred: an item dragged from another owned character's sheet is deposited by that
 * character (runtime/deposit.mjs `depositorFor`), so the opening — the question about a spotted trap, the trap, the sound — is
 * decided with that one, once the drop is valid and the quantity chosen. The same for a drop on the chest on the map, which has no
 * window at all. The real runtime/open.mjs, runtime/deposit.mjs and runtime/force.mjs are played, against a GM that refuses « too
 * far » with a reason that may be forced.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const stub = vi.hoisted(() => ({ wall: false, calls: [], free: false, spring: { fired: false }, gate: true, shown: null, force: false, quantity: 1, windows: new Map(), sources: new Map() }));
const note = name => (...args) => { stub.calls.push(name); return args; };

vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: () => {} }));
/** The GM client: « too far » for the character the request names is a refusal the player may force; otherwise the gesture is done. */
vi.mock("../module/scripts/runtime/take.mjs", async () => {
  const { forceableRefusal } = await import("../module/scripts/core/force.mjs");
  return { requestTake: async (source, looter) => { stub.calls.push(`take by ${looter.name}`); },
    checkAccess: () => ({}), sourceRef: source => ({ kind: source.kind, uuid: source.doc.uuid }), combatCost: () => null, payAction: async () => {},
    askGM: async (name, handler, payload, { onRefusal }={}) => {
      const who = globalThis.fromUuidSync(payload.looter);
      if ( who?.far && !payload.force ) { onRefusal?.(forceableRefusal("Too far")); return null; }
      if ( stub.wall && !payload.force ) { onRefusal?.(forceableRefusal("A wall is in the way")); return null; }
      stub.calls.push(`${name.split(".").pop()} by ${who?.name}${payload.force ? ", forced" : ""}`);
      return true;
    } };
});
vi.mock("../module/scripts/runtime/share.mjs", () => ({ requestShareCoins: async () => {} }));
vi.mock("../module/scripts/runtime/treasure.mjs", () => ({ ensureRolled: async () => {} }));
vi.mock("../module/scripts/runtime/end-loot.mjs", () => ({ passHold: async () => true }));
vi.mock("../module/scripts/runtime/containers.mjs", () => ({ ensureContainer: async () => { stub.calls.push("contents"); }, ensureStore: async () => null, requestUnlock: async () => {} }));
vi.mock("../module/scripts/runtime/traps.mjs", () => ({
  trapGate: async (doc, looter) => { stub.calls.push(`gate for ${looter.name}`); return stub.gate; },
  requestSpring: async (doc, looter) => { stub.calls.push(`spring on ${looter.name}`); return stub.spring; } }));
vi.mock("../module/scripts/runtime/theft.mjs", () => ({ requestSteal: async () => {}, preparePocket: async () => {} }));
vi.mock("../module/scripts/runtime/shop.mjs", () => ({ SHOP_ACTIONS: {} }));
vi.mock("../module/scripts/runtime/approach.mjs", () => ({ canApproach: () => false, approachSource: async () => {} }));
vi.mock("../module/scripts/runtime/feedback.mjs", () => ({ playForAll: note("sound"), SOUNDS: {}, tellStaysClosed: note("closed"), tellGMs: () => {} }));
vi.mock("../module/scripts/runtime/trap-lid.mjs", () => ({ closeLidHere: () => {} }));
vi.mock("../module/scripts/runtime/trap-release.mjs", () => ({ gmOpensAnyway: async () => false }));
vi.mock("../module/scripts/runtime/trap-playing.mjs", () => ({ refuseWhilePlaying: () => {} }));
vi.mock("../module/scripts/runtime/free-trap.mjs", () => ({ requestFreeSpring: async () => null, freeTrapGate: async () => true }));
vi.mock("../module/scripts/apps/loot-window.mjs", () => ({ LootWindow: { open: stub.windows,
  show: (source, looter, handlers) => { stub.windows.set(source.key, { source, looter }); return (stub.shown = { source, looter, handlers }); } } }));
vi.mock("../module/scripts/apps/steal-window.mjs", () => ({ StealWindow: { open: new Map() } }));
vi.mock("../module/scripts/apps/npc-steal-window.mjs", () => ({ NpcStealWindow: { open: new Map() } }));
vi.mock("../module/scripts/apps/shop-window.mjs", () => ({ ShopWindow: { open: new Map() } }));
vi.mock("../module/scripts/apps/quantity-dialog.mjs", () => ({ askQuantity: async () => { stub.calls.push("how many"); return stub.quantity; } }));
vi.mock("../module/scripts/apps/coins-dialog.mjs", () => ({ askCoins: async () => { stub.calls.push("which coins"); return stub.quantity ? { gp: 1 } : null; } }));
vi.mock("../module/scripts/adapter/dnd5e.mjs", () => ({ actingToken: () => null }));
vi.mock("../module/scripts/adapter/ledger.mjs", () => ({ inTurn: async (docs, run) => run(), operation: async run => run({ did: () => {} }) }));
vi.mock("../module/scripts/adapter/drop.mjs", () => ({ moveItemNow: async () => {}, moveCoinsNow: async () => {}, canHandOver: () => true, isPileRegion: () => false,
  pileTile: () => null, pileImage: () => null, COIN_PILE_IMG: "" }));
vi.mock("../module/scripts/adapter/container-behavior.mjs", () => ({ CONTAINER_TYPE: "darsh-loot.container", sceneContainers: () => [], containerSounds: () => ({ open: "lid.ogg" }) }));
vi.mock("../module/scripts/adapter/sources.mjs", () => ({ containerSource: behavior => stub.sources.get(behavior.uuid) ?? null,
  resolveSource: ref => stub.sources.get(ref?.uuid) ?? null }));
vi.mock("../module/scripts/adapter/free-mode.mjs", () => ({ freeSource: () => stub.free, freeLooter: () => null, looterActor: looter => looter?.actor ?? null, speakerOf: () => ({}) }));
vi.mock("../module/scripts/adapter/party.mjs", () => ({ sceneOfSource: () => null, coinsLabel: () => "" }));
vi.mock("../module/scripts/shared.mjs", () => ({ MODULE_ID: "darsh-loot", sceneSetting: () => 5, loc: key => key,
  setting: key => ({ playerDeposit: "all", dropMode: "on" })[key] }));

globalThis.Actor = class Actor {};
const { openSource, registerWindows } = await import("../module/scripts/runtime/open.mjs");
const { depositItem, depositCoins } = await import("../module/scripts/runtime/deposit.mjs");
registerWindows();

let serial = 0;
const scene = { tokens: [] };
scene.tokens.find = Array.prototype.find.bind(scene.tokens);
/** A character with one rope and a purse, and its token: `far` from the chest, or beside it. */
const character = (name, far) => {
  const actor = Object.assign(new Actor(), { name, isOwner: true, system: { currency: { gp: 3 } } });
  const token = { uuid: `Scene.s.Token.${name}`, name, parent: scene, actor, far };
  actor.rope = { id: `rope-${name}`, uuid: `Actor.${name}.Item.rope`, name: "Rope", type: "loot", system: { quantity: 1 }, parent: actor };
  return token;
};
let far, near, things;
/** An unlocked chest that takes deposits: 45 ft from a `far` character, 5 ft from the others. */
const chest = () => {
  const uuid = `Scene.s.Region.r.RegionBehavior.b${++serial}`;
  const source = { kind: "container", key: `container-b${serial}`, name: "Chest", state: { locked: false },
    doc: { uuid, type: "darsh-loot.container", system: { deposit: true }, parent: { parent: scene } },
    exists: () => true, locked: () => source.state.locked, distance: looter => (looter.far ? 45 : 5) };
  stub.sources.set(uuid, source);
  return source;
};
const done = () => stub.calls.splice(0);
const OPENED = who => [`gate for ${who}`, `spring on ${who}`, "contents", "sound"];
/** The drag of this character's rope, as dropped on the chest's window. */
const rope = token => ({ type: "Item", uuid: token.actor.rope.uuid });

beforeEach(() => {
  far = character("Far", true);
  near = character("Near", false);
  scene.tokens.splice(0, scene.tokens.length, far, near);
  things = new Map([far, near].flatMap(t => [[t.uuid, t], [t.actor.rope.uuid, t.actor.rope]]));
  globalThis.game = { user: { isGM: false, character: null }, users: { activeGM: {} } };
  globalThis.ui = { notifications: { warn: note("warned"), info: () => {} } };
  globalThis.canvas = { scene, tokens: { controlled: [] } };
  globalThis.fromUuidSync = uuid => things.get(uuid) ?? null;
  globalThis.fromUuid = async uuid => things.get(uuid) ?? null;
  globalThis.foundry = { utils: { escapeHTML: s => s },
    applications: { api: { DialogV2: { confirm: async () => { stub.calls.push("warning"); return stub.force; } } } } };
  stub.windows.clear();
  Object.assign(stub, { wall: false, free: false, spring: { fired: false }, gate: true, shown: null, force: false, quantity: 1 });
  done();
});

describe("a deposit on the chest's window: the one who deposits opens the chest", () => {
  it("second review B-1: looked at from afar by one character, an item dragged from the sheet of another who stands beside the chest — that one opens it first, its trap is asked about and set off on them", async () => {
    const source = chest();
    await openSource(source, far);
    expect(done()).toEqual(["contents"]);
    await stub.shown.handlers.onDeposit(source, far, rope(near));
    expect(done()).toEqual(["how many", ...OPENED("Near"), "deposit by Near"]);
  });

  it("second review B-1, variant: no character in hand, the item dragged from the sheet of an owned character beside the chest", async () => {
    const source = chest();
    await openSource(source, null);
    done();
    await stub.shown.handlers.onDeposit(source, null, rope(near));
    expect(done()).toEqual(["how many", ...OPENED("Near"), "deposit by Near"]);
  });

  it("the trap goes off on the one who deposits: nothing goes in, the chest is still to open", async () => {
    const source = chest();
    await openSource(source, far);
    done();
    stub.spring = { fired: true };
    await stub.shown.handlers.onDeposit(source, far, rope(near));
    expect(done()).toEqual(["how many", "gate for Near", "spring on Near", "closed"]);
    stub.spring = { fired: false };
    await stub.shown.handlers.onDeposit(source, far, rope(near));
    expect(done()).toEqual(["how many", ...OPENED("Near"), "deposit by Near"]);
  });

  it("a drop that is not a deposit, or a quantity given up, opens nothing: no trap before the drop is valid", async () => {
    const source = chest();
    await openSource(source, far);
    done();
    far.far = false;   // the window's character has walked to the chest
    await stub.shown.handlers.onDeposit(source, far, { type: "Actor", uuid: "Actor.x" });
    await stub.shown.handlers.onDeposit(source, far, { type: "Item", uuid: "Item.unknown" });
    expect(done()).toEqual([]);
    stub.quantity = null;
    await stub.shown.handlers.onDeposit(source, far, rope(far));
    expect(done()).toEqual(["how many"]);
    stub.quantity = 1;
    await stub.shown.handlers.onDeposit(source, far, rope(far));
    expect(done()).toEqual(["how many", ...OPENED("Far"), "deposit by Far"]);
  });

  it("opposite: a chest opened within reach beforehand — a deposit, by its character or by another, opens nothing twice", async () => {
    const source = chest();
    await openSource(source, near);
    expect(done()).toEqual(OPENED("Near"));
    await stub.shown.handlers.onDeposit(source, near, rope(near));
    far.far = false;
    await stub.shown.handlers.onDeposit(source, near, rope(far));
    expect(done()).toEqual(["how many", "deposit by Near", "how many", "deposit by Far"]);
  });
});

describe("a deposit dropped on the chest on the map: it opens the chest too", () => {
  it("within reach, no window: the chest is opened by the one who deposits, then the item goes in; the same for coins", async () => {
    const source = chest();
    await depositItem(source, near, near.actor.rope);
    expect(done()).toEqual(["how many", ...OPENED("Near"), "deposit by Near"]);
    await depositCoins(source, near, "gp");
    expect(done()).toEqual(["which coins", ...OPENED("Near"), "deposit by Near"]);
  });

  it("its trap goes off: nothing goes in; a spotted trap the player gives up on: nothing either", async () => {
    const source = chest();
    stub.spring = { fired: true };
    await depositItem(source, near, near.actor.rope);
    expect(done()).toEqual(["how many", "gate for Near", "spring on Near", "closed"]);
    Object.assign(stub, { spring: { fired: false }, gate: false });
    await depositItem(source, near, near.actor.rope);
    expect(done()).toEqual(["how many", "gate for Near"]);
  });

  it("from afar: refused as too far, nothing opens; forced, the chest is opened first, then the item goes in", async () => {
    const source = chest();
    await depositItem(source, far, far.actor.rope);
    expect(done()).toEqual(["how many", "warning"]);
    stub.force = true;
    await depositItem(source, far, far.actor.rope);
    expect(done()).toEqual(["how many", "warning", ...OPENED("Far"), "deposit by Far, forced"]);
  });

  it("third review: within reach, refused for another reason than the distance (a wall), then forced — the chest was opened by the drop already, it is not opened twice", async () => {
    const source = chest();
    Object.assign(stub, { wall: true, force: true });
    await depositItem(source, near, near.actor.rope);
    expect(done()).toEqual(["how many", ...OPENED("Near"), "warning", "deposit by Near, forced"]);
  });

  it("the chest open in front of the player (its window, opened within reach): a drop on the map opens nothing twice", async () => {
    const source = chest();
    await openSource(source, near);
    done();
    await depositItem(source, near, near.actor.rope);
    expect(done()).toEqual(["how many", "deposit by Near"]);
  });

  it("opposite: the GM stocks a chest from a sheet as before — nothing is opened, no trap", async () => {
    game.user.isGM = true;
    const source = chest();
    await depositItem(source, near, near.actor.rope);
    expect(done()).toEqual(["how many", "deposit by Near"]);
  });
});
