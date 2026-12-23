/**
 * A chest looked at from afar is not opened (2026-12-23). A player's character out of reach gets the window to look only: that look
 * neither sets off the chest's trap « on opening », nor asks about a spotted one, nor plays the opening sound. The chest is opened by
 * the first thing the character does with it once within reach — or from afar, when the player forces a gesture the GM client refused
 * as too far (« do it anyway »: sharing the coins, a deposit). The real runtime/force.mjs is played here, against a GM that refuses
 * « too far » with a reason that may be forced.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const stub = vi.hoisted(() => ({ windows: new Map(), sources: new Map(), calls: [], distance: 45, free: false, spring: { fired: false }, gate: true, shown: null, force: false }));
const note = name => (...args) => { stub.calls.push(name); return args; };

vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: () => {} }));
/** The GM client: « too far » is a refusal the player may force (runtime/take.mjs `checkAccess`, `canForce`); forced, it carries the gesture out. */
vi.mock("../module/scripts/runtime/take.mjs", async () => {
  const { forceableRefusal } = await import("../module/scripts/core/force.mjs");
  return { requestTake: async () => { stub.calls.push("take"); },
    askGM: async (name, handler, payload, { onRefusal }={}) => {
      if ( (stub.distance > 5) && !payload.force ) { onRefusal?.(forceableRefusal("Too far")); return null; }
      stub.calls.push(payload.force ? `${name}, forced` : name);
      return true;
    } };
});
/** The two gestures whose « too far » may be forced, sent as the real ones are: through `askForce`, with the source and the character. */
const forced = name => async (source, looter) => (await import("../module/scripts/runtime/force.mjs"))
  .askForce(name, null, { source: { kind: source.kind, uuid: source.doc.uuid }, looter: looter?.uuid ?? null });
vi.mock("../module/scripts/runtime/share.mjs", () => ({ requestShareCoins: forced("share") }));
vi.mock("../module/scripts/runtime/deposit.mjs", () => ({ acceptsDeposit: () => true, depositDropped: forced("deposit") }));
vi.mock("../module/scripts/runtime/treasure.mjs", () => ({ ensureRolled: async () => {} }));
vi.mock("../module/scripts/runtime/end-loot.mjs", () => ({ passHold: async () => true }));
vi.mock("../module/scripts/runtime/containers.mjs", () => ({ ensureContainer: async () => { stub.calls.push("contents"); }, requestUnlock: async () => {} }));
vi.mock("../module/scripts/runtime/traps.mjs", () => ({
  trapGate: async () => { stub.calls.push("gate"); return stub.gate; },
  requestSpring: async () => { stub.calls.push("spring"); return stub.spring; } }));
vi.mock("../module/scripts/runtime/theft.mjs", () => ({ requestSteal: async () => {}, preparePocket: async () => {} }));
vi.mock("../module/scripts/runtime/shop.mjs", () => ({ SHOP_ACTIONS: {} }));
vi.mock("../module/scripts/runtime/approach.mjs", () => ({ canApproach: () => false, approachSource: async () => {} }));
vi.mock("../module/scripts/runtime/feedback.mjs", () => ({ playForAll: note("sound"), SOUNDS: {}, tellStaysClosed: note("closed"), tellGMs: () => {} }));
vi.mock("../module/scripts/runtime/trap-lid.mjs", () => ({ closeLidHere: () => {} }));
vi.mock("../module/scripts/runtime/trap-release.mjs", () => ({ gmOpensAnyway: async () => false }));
vi.mock("../module/scripts/runtime/free-trap.mjs", () => ({ requestFreeSpring: async () => null, freeTrapGate: async () => true }));
vi.mock("../module/scripts/apps/loot-window.mjs", () => ({ LootWindow: { open: stub.windows,
  show: (source, looter, handlers) => { stub.windows.set(source.key, { source, looter }); return (stub.shown = { source, looter, handlers }); } } }));
vi.mock("../module/scripts/apps/steal-window.mjs", () => ({ StealWindow: { open: new Map() } }));
vi.mock("../module/scripts/apps/npc-steal-window.mjs", () => ({ NpcStealWindow: { open: new Map() } }));
vi.mock("../module/scripts/apps/shop-window.mjs", () => ({ ShopWindow: { open: new Map() } }));
vi.mock("../module/scripts/adapter/dnd5e.mjs", () => ({ actingToken: () => null }));
vi.mock("../module/scripts/adapter/container-behavior.mjs", () => ({ containerSounds: () => ({ open: "lid.ogg" }) }));
vi.mock("../module/scripts/adapter/sources.mjs", () => ({ resolveSource: ref => stub.sources.get(ref?.uuid) ?? null }));
vi.mock("../module/scripts/adapter/free-mode.mjs", () => ({ freeSource: () => stub.free, freeLooter: () => null }));
vi.mock("../module/scripts/adapter/party.mjs", () => ({ sceneOfSource: () => null }));
vi.mock("../module/scripts/shared.mjs", () => ({ MODULE_ID: "darsh-loot", sceneSetting: () => 5, loc: key => key }));

const { openSource, registerWindows } = await import("../module/scripts/runtime/open.mjs");
registerWindows();

let serial = 0;
/** An unlocked chest, `stub.distance` feet from the character. */
const chest = (locked=false) => {
  const source = { kind: "container", key: `container-b${++serial}`, name: "Chest", doc: { uuid: `Scene.s.Region.r.RegionBehavior.b${serial}`, system: {} },
    exists: () => true, locked: () => locked, distance: () => stub.distance };
  stub.sources.set(source.doc.uuid, source);
  return source;
};
const hero = { uuid: "Scene.s.Token.hero", parent: {}, actor: {} };
const done = () => stub.calls.splice(0);

beforeEach(() => {
  globalThis.Actor = class {};
  globalThis.game = { user: { isGM: false } };
  globalThis.ui = { notifications: { warn: () => {} } };
  globalThis.fromUuidSync = uuid => ((uuid === hero.uuid) ? hero : null);
  stub.windows.clear();
  // The warning window of a refusal that may be forced: « do it anyway » (`stub.force`) or give up.
  globalThis.foundry = { utils: { escapeHTML: s => s },
    applications: { api: { DialogV2: { confirm: async () => { stub.calls.push("warning"); return stub.force; } } } } };
  Object.assign(stub, { distance: 45, free: false, spring: { fired: false }, gate: true, shown: null, force: false });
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
    stub.spring = { fired: false };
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

  it("still out of reach, a gesture the GM refuses as too far and the player does not force: nothing changes, the chest is still to open", async () => {
    const source = chest();
    await openSource(source, hero);
    done();
    await stub.shown.handlers.onDeposit(source, hero, {});
    await stub.shown.handlers.onShareCoins(source, hero);
    expect(done()).toEqual(["warning", "warning"]);
    stub.distance = 5;
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["gate", "spring", "contents", "sound", "take"]);
  });

  it("review B1: « Share the coins » forced from afar opens the chest first — its trap is asked about and set off, its sound is played, then the coins are shared", async () => {
    const source = chest();
    await openSource(source, hero);
    done();
    stub.force = true;
    await stub.shown.handlers.onShareCoins(source, hero);
    expect(done()).toEqual(["warning", "gate", "spring", "contents", "sound", "share, forced"]);
    // Opened once: the next forced gesture goes straight through.
    await stub.shown.handlers.onDeposit(source, hero, {});
    expect(done()).toEqual(["warning", "deposit, forced"]);
  });

  it("review B1: a deposit forced from afar likewise", async () => {
    const source = chest();
    await openSource(source, hero);
    done();
    stub.force = true;
    await stub.shown.handlers.onDeposit(source, hero, {});
    expect(done()).toEqual(["warning", "gate", "spring", "contents", "sound", "deposit, forced"]);
  });

  it("review B1: the trap goes off at the forced gesture — nothing is shared, and the chest is still to open", async () => {
    const source = chest();
    await openSource(source, hero);
    done();
    Object.assign(stub, { force: true, spring: { fired: true } });
    await stub.shown.handlers.onShareCoins(source, hero);
    expect(done()).toEqual(["warning", "gate", "spring", "closed"]);
    // A spotted trap the player gives up on: nothing either.
    Object.assign(stub, { spring: { fired: false }, gate: false });
    await stub.shown.handlers.onShareCoins(source, hero);
    expect(done()).toEqual(["warning", "gate"]);
  });

  it("review B1, opposite: a forced gesture on a chest opened within reach beforehand opens nothing twice", async () => {
    stub.distance = 5;
    const source = chest();
    await openSource(source, hero);
    done();
    Object.assign(stub, { distance: 45, force: true });
    await stub.shown.handlers.onShareCoins(source, hero);
    expect(done()).toEqual(["warning", "share, forced"]);
  });

  it("review m1: looked at from afar, then clicked again with no character in hand — still not opened; the character's first gesture within reach opens it", async () => {
    const source = chest();
    await openSource(source, hero);
    done();
    await openSource(source, null);
    expect(done()).toEqual(["contents"]);
    stub.distance = 5;
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["gate", "spring", "contents", "sound", "take"]);
  });

  it("review m1: a player with no character in hand only looks, whatever the distance — no opening sound; a character within reach opens it", async () => {
    stub.distance = 5;
    const source = chest();
    await openSource(source, null);
    expect(done()).toEqual(["contents"]);
    await openSource(source, hero);
    expect(done()).toEqual(["gate", "spring", "contents", "sound"]);
  });

  it("second review (b): its trap could not be asked (no answer from the GM client) — nothing is taken, and the chest is still to open", async () => {
    const source = chest();
    await openSource(source, hero);
    done();
    Object.assign(stub, { distance: 5, spring: null });
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["gate", "spring"]);
    stub.spring = { fired: false };
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["gate", "spring", "contents", "sound", "take"]);
  });

  it("third review: a GM is never kept out — a spring request left without an answer does not hold the chest closed for a GM", async () => {
    game.user.isGM = true;
    stub.spring = null;
    const source = chest();
    expect(await openSource(source, hero)).toBeTruthy();
    expect(done()).toEqual(["spring", "contents", "sound"]);
    expect(stub.shown?.source).toBe(source);
  });

  it("second review (b): locked by the GM after the look — the gesture opens nothing, and the chest is still to open once it is unlocked", async () => {
    const source = chest();
    await openSource(source, hero);
    done();
    stub.distance = 5;
    source.locked = () => true;
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["contents", "take"]);   // no trap, no opening sound: the lock is the GM client's to refuse
    source.locked = () => false;
    await stub.shown.handlers.onTake(source, hero, { coins: true });
    expect(done()).toEqual(["gate", "spring", "contents", "sound", "take"]);
  });

  it("second review (c): two quick gestures before the first opening ends — one opening: one question, one trap, one sound", async () => {
    const source = chest();
    await openSource(source, hero);
    done();
    stub.distance = 5;
    await Promise.all([stub.shown.handlers.onTake(source, hero, { coins: true }), stub.shown.handlers.onTake(source, hero, { itemIds: ["a"] })]);
    expect(done()).toEqual(["gate", "spring", "contents", "sound", "take", "take"]);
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
