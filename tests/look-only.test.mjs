/**
 * A chest looked at from afar is not opened (2026-12-23). A player's character out of reach gets the window to look only: that look
 * neither sets off the chest's trap « on opening », nor asks about a spotted one, nor plays the opening sound. The chest is opened by
 * the first thing the character does with it once within reach.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const stub = vi.hoisted(() => ({ calls: [], distance: 45, free: false, spring: null, gate: true, shown: null }));
const note = name => (...args) => { stub.calls.push(name); return args; };

vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: () => {} }));
vi.mock("../module/scripts/runtime/take.mjs", () => ({ requestTake: async () => { stub.calls.push("take"); } }));
vi.mock("../module/scripts/runtime/share.mjs", () => ({ requestShareCoins: async () => { stub.calls.push("share"); } }));
vi.mock("../module/scripts/runtime/deposit.mjs", () => ({ acceptsDeposit: () => true, depositDropped: async () => { stub.calls.push("deposit"); } }));
vi.mock("../module/scripts/runtime/treasure.mjs", () => ({ ensureRolled: async () => {} }));
vi.mock("../module/scripts/runtime/end-loot.mjs", () => ({ passHold: async () => true }));
vi.mock("../module/scripts/runtime/containers.mjs", () => ({ ensureContainer: async () => { stub.calls.push("contents"); }, requestUnlock: async () => {} }));
vi.mock("../module/scripts/runtime/traps.mjs", () => ({
  trapGate: async () => { stub.calls.push("gate"); return stub.gate; },
  requestSpring: async () => { stub.calls.push("spring"); return stub.spring; } }));
vi.mock("../module/scripts/runtime/theft.mjs", () => ({ requestSteal: async () => {}, preparePocket: async () => {} }));
vi.mock("../module/scripts/runtime/shop.mjs", () => ({ SHOP_ACTIONS: {} }));
vi.mock("../module/scripts/runtime/approach.mjs", () => ({ canApproach: () => false, approachSource: async () => {} }));
vi.mock("../module/scripts/runtime/feedback.mjs", () => ({ playForAll: note("sound"), SOUNDS: {}, tellStaysClosed: note("closed") }));
vi.mock("../module/scripts/runtime/trap-lid.mjs", () => ({ closeLidHere: () => {} }));
vi.mock("../module/scripts/runtime/trap-release.mjs", () => ({ gmOpensAnyway: async () => false }));
vi.mock("../module/scripts/runtime/free-trap.mjs", () => ({ requestFreeSpring: async () => null, freeTrapGate: async () => true }));
vi.mock("../module/scripts/apps/loot-window.mjs", () => ({ LootWindow: { open: new Map(), show: (source, looter, handlers) => (stub.shown = { source, looter, handlers }) } }));
vi.mock("../module/scripts/apps/steal-window.mjs", () => ({ StealWindow: { open: new Map() } }));
vi.mock("../module/scripts/apps/npc-steal-window.mjs", () => ({ NpcStealWindow: { open: new Map() } }));
vi.mock("../module/scripts/apps/shop-window.mjs", () => ({ ShopWindow: { open: new Map() } }));
vi.mock("../module/scripts/adapter/dnd5e.mjs", () => ({ actingToken: () => null }));
vi.mock("../module/scripts/adapter/container-behavior.mjs", () => ({ containerSounds: () => ({ open: "lid.ogg" }) }));
vi.mock("../module/scripts/adapter/free-mode.mjs", () => ({ freeSource: () => stub.free, freeLooter: () => null }));
vi.mock("../module/scripts/adapter/party.mjs", () => ({ sceneOfSource: () => null }));
vi.mock("../module/scripts/shared.mjs", () => ({ sceneSetting: () => 5, loc: key => key }));

const { openSource } = await import("../module/scripts/runtime/open.mjs");

let serial = 0;
/** An unlocked chest, `stub.distance` feet from the character. */
const chest = (locked=false) => ({ kind: "container", name: "Chest", doc: { uuid: `Scene.s.Region.r.RegionBehavior.b${++serial}`, system: {} },
  exists: () => true, locked: () => locked, distance: () => stub.distance });
const hero = { uuid: "Scene.s.Token.hero", parent: {}, actor: {} };
const done = () => stub.calls.splice(0);

beforeEach(() => {
  globalThis.Actor = class {};
  globalThis.game = { user: { isGM: false } };
  globalThis.ui = { notifications: { warn: () => {} } };
  Object.assign(stub, { distance: 45, free: false, spring: null, gate: true, shown: null });
  stub.calls.length = 0;
});

describe("a chest looked at from afar is not opened", () => {
  it("out of reach: the window shows, with the chest's contents — no trap, no question about a spotted trap, no opening sound", async () => {
    const source = chest();
    await openSource(source, hero);
    expect(stub.shown?.source).toBe(source);
    expect(done()).toEqual(["contents"]);
  });

  it("then within reach, the first thing done opens the chest: its trap is asked about and set off, its sound is played, then the take goes", async () => {
    const source = chest();
    await openSource(source, hero);
    done();
    stub.distance = 5;
    await stub.shown.handlers.onTake(source, hero, { itemIds: ["a"] });
    expect(done()).toEqual(["gate", "spring", "contents", "sound", "take"]);
    // Once opened, the next gestures go straight through.
    await stub.shown.handlers.onTake(source, hero, { itemIds: ["b"] });
    await stub.shown.handlers.onShareCoins(source, hero);
    await stub.shown.handlers.onDeposit(source, hero, {});
    expect(done()).toEqual(["take", "share", "deposit"]);
  });

  it("the trap goes off at that first gesture: nothing is taken, and the chest is still to open", async () => {
    const source = chest();
    await openSource(source, hero);
    stub.distance = 5;
    stub.spring = { fired: true };
    done();
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["gate", "spring", "closed"]);
    stub.spring = null;
    await stub.shown.handlers.onShareCoins(source, hero);
    expect(done()).toEqual(["gate", "spring", "contents", "sound", "share"]);
  });

  it("a spotted trap the player gives up on: nothing is taken, the question comes back at the next gesture", async () => {
    const source = chest();
    await openSource(source, hero);
    stub.distance = 5;
    stub.gate = false;
    done();
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["gate", "gate"]);
  });

  it("still out of reach, a gesture opens nothing: it goes to the GM, who refuses it as too far", async () => {
    const source = chest();
    await openSource(source, hero);
    done();
    await stub.shown.handlers.onDeposit(source, hero, {});
    expect(done()).toEqual(["deposit"]);
  });

  it("looked at from afar, then opened anew within reach (the window closed meanwhile): opened once, not twice", async () => {
    const source = chest();
    await openSource(source, hero);
    stub.distance = 5;
    await openSource(source, hero);
    done();
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["take"]);
  });

  it("within reach from the start: opened at once, as always", async () => {
    stub.distance = 5;
    const source = chest();
    await openSource(source, hero);
    expect(done()).toEqual(["gate", "spring", "contents", "sound"]);
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["take"]);
  });

  it("the GM opens from anywhere; free mode has no reach: neither is a look from afar", async () => {
    game.user.isGM = true;
    await openSource(chest(), hero);
    expect(done()).toEqual(["spring", "contents", "sound"]);
    game.user.isGM = false;
    stub.free = true;
    await openSource(chest(), null);
    expect(done()).toEqual([]);   // no character assigned in this test: the window is refused before anything is opened
  });

  it("a locked chest from afar: its lock shows, nothing else changes (its trap waits for the lock to give)", async () => {
    const source = chest(true);
    await openSource(source, hero);
    expect(done()).toEqual(["contents"]);
    stub.distance = 5;
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["take"]);
  });
});
