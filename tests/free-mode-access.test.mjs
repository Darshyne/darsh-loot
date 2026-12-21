/**
 * Free mode at the GM (lot 6, OBJ-40 to OBJ-43): every request is sent as a player would send it, and the GM client decides from the
 * documents alone whether the scene is in free mode and which character receives. A scene set to « never », or a gridded scene where
 * the player has a token, refuses exactly as before. Played on the fake Foundry of tests/fake-foundry.mjs.
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { installFakeFoundry, FakeActor, FakeCollection, documents, settings } from "./fake-foundry.mjs";

installFakeFoundry();
const { CONTAINER_TYPE } = await import("../module/scripts/adapter/container-behavior.mjs");
const { registerTake, freePending } = await import("../module/scripts/runtime/take.mjs");
const { registerShopInit } = await import("../module/scripts/runtime/shop.mjs");
const { registerContainersInit } = await import("../module/scripts/runtime/containers.mjs");
const { registerDepositInit } = await import("../module/scripts/runtime/deposit.mjs");
const { freeModeFor, freeLooter } = await import("../module/scripts/adapter/free-mode.mjs");

const GM = { id: "gm", isGM: true, name: "MJ", active: true, isSelf: true };
const sword = { _id: "epee", name: "Épée longue", type: "weapon", system: { quantity: 1, properties: ["gear"] } };
const rope = { _id: "corde", name: "Corde", type: "loot", system: { quantity: 2, price: { value: 10, denomination: "gp" }, properties: ["gear"] } };

let alice, pc, other;

/** A scene: gridless or gridded, its own choice (`flags.darsh-loot.freeMode`) or none. */
function scene({ gridless=false, choice=undefined, active=true, limited=false }={}) {
  return { id: "s", name: "Scène", active, testUserPermission: (user, level) => limited && (level === "LIMITED"), tokens: new FakeCollection(), regions: new FakeCollection(), tiles: new FakeCollection(),
    grid: { size: 100, distance: 5, isGridless: gridless },
    getFlag: (scope, key) => ((key === "freeMode") ? choice : undefined) };
}

/** A token of `actor` on the scene, at x (pixels). */
function tokenOn(where, actor, x, { link=true }={}) {
  const token = { id: `t-${actor.id}`, uuid: `Scene.s.Token.t-${actor.id}`, documentName: "Token", name: actor.name, parent: where,
    actor, actorId: actor.id, actorLink: link, flags: {}, getFlag: () => undefined,
    _source: { x, y: 0, width: 1, height: 1, elevation: 0, level: null } };
  where.tokens.set(token.id, token);
  documents.set(token.uuid, token);
  return token;
}

/** A container far away (x = 5,000 px) holding a sword; `hidden`: the region is out of play; `locked`. */
function chest(where, { hidden=false, locked=false }={}) {
  const store = new FakeActor({ id: "coffre", name: "Coffre", type: "group", currency: { gp: 20 }, items: [{ ...sword }] });
  const region = { id: "r1", parent: where, hidden, behaviors: new FakeCollection(), bounds: { x: 5000, y: 0, width: 100, height: 100 },
    elevation: {}, includedInLevel: () => true, getFlag: () => undefined };
  const behavior = { id: "b1", uuid: "Scene.s.Region.r1.RegionBehavior.b1", type: CONTAINER_TYPE, parent: region, region,
    disabled: false, system: { actor: store.uuid, owner: "", locked, displayName: "Coffre" } };
  region.behaviors.set(behavior.id, behavior);
  where.regions.set(region.id, region);
  documents.set(behavior.uuid, behavior);
  return { store, behavior };
}

const take = (behavior, looter, user=alice) => CONFIG.queries["darsh-loot.take"](
  { source: { kind: "container", uuid: behavior.uuid }, looter, itemIds: ["epee"], coins: true }, { user });

beforeAll(() => {
  registerTake();
  registerShopInit();
  CONFIG.RegionBehavior ??= { dataModels: {}, typeIcons: {} };
  registerContainersInit();
  registerDepositInit();
});
beforeEach(() => {
  documents.clear();
  pc = new FakeActor({ id: "pj", name: "Clerc", owners: ["uA"] });
  other = new FakeActor({ id: "autre", name: "Roublard", owners: ["uA", "uB"] });
  alice = { id: "uA", isGM: false, name: "Alice", active: true, character: pc, viewedScene: "s" };
  freePending.clear();
  game.users.splice(0, game.users.length, GM, alice);
  game.users.activeGM = GM;
  game.user = GM;
  globalThis.canvas = {};
  Object.assign(settings, { reach: 5, announce: "none", whoLoots: "all", freeModeDefault: "auto" });
});

describe("the decision, read from documents", () => {
  it("automatic: a gridless scene only (owner 2026-12-21, « Scène sans grille seulement »); a GM is never in free mode", () => {
    expect(freeModeFor(scene({ gridless: true }), alice)).toBe(true);
    expect(freeModeFor(scene(), alice)).toBe(false);
    const where = scene();
    tokenOn(where, pc, 0);
    expect(freeModeFor(where, alice)).toBe(false);
    expect(freeModeFor(scene({ gridless: true }), GM)).toBe(false);
  });
  it("a gridded scene under « automatic »: not free mode, with any token of the player or none", () => {
    const where = scene();
    tokenOn(where, other, 0);
    expect(freeModeFor(where, alice)).toBe(false);
  });
  it("the scene's choice wins over the world setting; an unset scene follows the world setting", () => {
    const where = scene({ choice: "always" });
    tokenOn(where, pc, 0);
    expect(freeModeFor(where, alice)).toBe(true);
    expect(freeModeFor(scene({ gridless: true, choice: "never" }), alice)).toBe(false);
    settings.freeModeDefault = "never";
    expect(freeModeFor(scene({ gridless: true }), alice)).toBe(false);
  });
  it("who receives: the assigned character's linked token, else the character, else nobody", () => {
    const where = scene({ gridless: true });
    expect(freeLooter(where, alice)).toBe(pc);
    const token = tokenOn(where, pc, 0);
    expect(freeLooter(where, alice)).toBe(token);
    expect(freeLooter(where, { ...alice, character: null })).toBe(null);
  });
});

describe("taking from a container in free mode (OBJ-40)", () => {
  it("gridless scene, no token: the assigned character receives, from any distance", async () => {
    const where = scene({ gridless: true });
    const { store, behavior } = chest(where);
    await take(behavior, pc.uuid);
    expect([pc.count(sword.name), pc.system.currency.gp, store.items.size]).toEqual([1, 20, 0]);
  });
  it("the character named by the request is ignored: the assigned character receives (security)", async () => {
    const where = scene({ gridless: true });
    const { behavior } = chest(where);
    await take(behavior, other.uuid);
    expect([pc.count(sword.name), other.count(sword.name)]).toEqual([1, 0]);
  });
  it("gridless scene with the character's token far away: no reach in free mode", async () => {
    const where = scene({ gridless: true });
    const { behavior } = chest(where);
    tokenOn(where, pc, 0);
    await take(behavior, null);
    expect(pc.count(sword.name)).toBe(1);
  });
  it("« always » on a gridded scene with a token far away: taken", async () => {
    const where = scene({ choice: "always" });
    const { behavior } = chest(where);
    tokenOn(where, pc, 0);
    await take(behavior, null);
    expect(pc.count(sword.name)).toBe(1);
  });
});

describe("out of free mode: refused exactly as before (compatibility)", () => {
  it("default gridded scene, the player viewing it with no token: the character given without its token is refused, as before lot 6", async () => {
    const where = scene();
    const { behavior } = chest(where);
    await expect(take(behavior, pc.uuid)).rejects.toThrow("DLO.Refus.Introuvable");
    expect(pc.count(sword.name)).toBe(0);
  });
  it("gridded scene, automatic, the character's token too far: « too far »", async () => {
    const where = scene();
    const { behavior } = chest(where);
    const token = tokenOn(where, pc, 0);
    await expect(take(behavior, token.uuid)).rejects.toThrow("DLO.Refus.Loin");
    expect(pc.count(sword.name)).toBe(0);
  });
  it("gridless scene set to « never »: a character without a token is refused", async () => {
    const where = scene({ gridless: true, choice: "never" });
    const { behavior } = chest(where);
    await expect(take(behavior, pc.uuid)).rejects.toThrow("DLO.Refus.Introuvable");
    expect(pc.count(sword.name)).toBe(0);
  });
  it("world setting « never », scene unset: the token too far is refused", async () => {
    settings.freeModeDefault = "never";
    const where = scene({ gridless: true });
    const { behavior } = chest(where);
    const token = tokenOn(where, pc, 0);
    await expect(take(behavior, token.uuid)).rejects.toThrow("DLO.Refus.Loin");
  });
});

describe("what still applies in free mode (OBJ-41, OBJ-43)", () => {
  it("a container out of play (masked): not found", async () => {
    const where = scene({ gridless: true });
    const { behavior } = chest(where, { hidden: true });
    await expect(take(behavior, pc.uuid)).rejects.toThrow("DLO.Refus.Introuvable");
    expect(pc.count(sword.name)).toBe(0);
  });
  it("a locked container: locked", async () => {
    const where = scene({ gridless: true });
    const { behavior } = chest(where, { locked: true });
    await expect(take(behavior, pc.uuid)).rejects.toThrow("DLO.Lock.Locked");
  });
  it("no assigned character: the refusal says so", async () => {
    const where = scene({ gridless: true });
    const { behavior } = chest(where);
    alice.character = null;
    await expect(take(behavior, other.uuid)).rejects.toThrow("DLO.FreeMode.NoCharacter");
    expect(other.count(sword.name)).toBe(0);
  });
  it("an assigned character the player does not own: not theirs", async () => {
    const where = scene({ gridless: true });
    const { behavior } = chest(where);
    alice.character = new FakeActor({ id: "pnj", name: "Paladin", owners: [] });
    await expect(take(behavior, pc.uuid)).rejects.toThrow("DLO.Refus.PasAToi");
  });
});

describe("lot 6 review: the viewed scene, what players cannot see, a trap the GM is deciding", () => {
  it("free mode only on the scene the player is viewing", () => {
    const where = scene({ gridless: true });
    alice.viewedScene = "other";
    expect(freeModeFor(where, alice)).toBe(false);
    alice.viewedScene = null;
    expect(freeModeFor(where, alice)).toBe(false);
  });
  it("a chest on a scene the player is not viewing (an unvisited dungeon): refused, nothing taken (security)", async () => {
    const where = scene({ gridless: true });
    const { behavior } = chest(where);
    alice.viewedScene = "other";
    await expect(take(behavior, pc.uuid)).rejects.toThrow("DLO.Refus.Introuvable");
    expect(pc.count(sword.name)).toBe(0);
  });
  it("a pile or container whose linked tile is hidden: not found", async () => {
    const where = scene({ gridless: true });
    const { behavior } = chest(where);
    behavior.region.flags = { "darsh-loot": { tile: "tl" } };
    where.tiles.set("tl", { id: "tl", hidden: true });
    await expect(take(behavior, pc.uuid)).rejects.toThrow("DLO.Refus.Introuvable");
    where.tiles.get("tl").hidden = false;
    await take(behavior, pc.uuid);
    expect(pc.count(sword.name)).toBe(1);
  });
  it("a container whose trap the GM is deciding: nothing is taken until the answer", async () => {
    const where = scene({ gridless: true });
    const { behavior } = chest(where);
    freePending.add(behavior.uuid);
    await expect(take(behavior, pc.uuid)).rejects.toThrow("DLO.FreeMode.TrapPending");
    freePending.delete(behavior.uuid);
    await take(behavior, pc.uuid);
    expect(pc.count(sword.name)).toBe(1);
  });
});

describe("a merchant in free mode (OBJ-40)", () => {
  const merchantActor = () => new FakeActor({ id: "marchand", name: "Marchand", type: "npc", currency: { gp: 100 },
    items: [{ ...rope, flags: { "darsh-loot": { shop: { price: 1000 } } } }], flags: { "darsh-loot": { merchant: { enabled: true } } } });
  const deal = (stall, looter) => CONFIG.queries["darsh-loot.shopDeal"](
    { source: { kind: "merchant", uuid: stall.uuid }, looter, buy: [{ id: "corde", quantity: 1 }], sell: [] }, { user: alice });

  it("gridless scene: the assigned character buys with no token", async () => {
    const where = scene({ gridless: true });
    const stall = tokenOn(where, merchantActor(), 5000, { link: false });
    pc.system.currency.gp = 50;
    await deal(stall, other.uuid);
    expect([pc.system.currency.gp, pc.count("Corde"), other.count("Corde")]).toEqual([40, 1, 0]);
  });
  it("a merchant whose token the GM hid: refused, nothing paid (lot 6 review)", async () => {
    const where = scene({ gridless: true });
    const stall = tokenOn(where, merchantActor(), 5000, { link: false });
    stall.hidden = true;
    pc.system.currency.gp = 50;
    await expect(deal(stall, null)).rejects.toThrow("DLO.Shop.Gone");
    expect([pc.system.currency.gp, pc.count("Corde")]).toEqual([50, 0]);
  });
  it("a merchant on a scene the player is not viewing: « too far », nothing paid", async () => {
    const where = scene({ gridless: true });
    const stall = tokenOn(where, merchantActor(), 5000, { link: false });
    alice.viewedScene = "other";
    pc.system.currency.gp = 50;
    await expect(deal(stall, pc.uuid)).rejects.toThrow("DLO.Shop.TooFar");
    expect(pc.system.currency.gp).toBe(50);
  });
  it("default gridded scene, the player viewing it with no token: « too far », as before lot 6 (security.test defect 10's guarantee)", async () => {
    const where = scene();
    const stall = tokenOn(where, merchantActor(), 5000, { link: false });
    pc.system.currency.gp = 50;
    await expect(deal(stall, pc.uuid)).rejects.toThrow("DLO.Shop.TooFar");
    expect(pc.system.currency.gp).toBe(50);
  });
  it("gridded scene with the character's token too far: « too far », as before", async () => {
    const where = scene();
    const stall = tokenOn(where, merchantActor(), 5000, { link: false });
    const token = tokenOn(where, pc, 0);
    pc.system.currency.gp = 50;
    await expect(deal(stall, token.uuid)).rejects.toThrow("DLO.Shop.TooFar");
    expect(pc.system.currency.gp).toBe(50);
  });
});

describe("preparing a container for a player with no token (review 2, point 1)", () => {
  const roll = (behavior, user=alice) => CONFIG.queries["darsh-loot.containerRoll"]({ behavior: behavior.uuid }, { user });
  it("free mode: the GM prepares it (rolled or repaired) instead of refusing", async () => {
    const { behavior } = chest(scene({ gridless: true }));
    behavior.system.rolled = true;
    expect(await roll(behavior)).toBe(true);
  });
  it("out of free mode, no token of the player: refused as before", async () => {
    const { behavior } = chest(scene());
    behavior.system.rolled = true;
    expect(await roll(behavior)).toBe(null);
  });
  it("free mode but the container is out of play, or the player views another scene: refused", async () => {
    const hidden = chest(scene({ gridless: true }), { hidden: true }).behavior;
    expect(await roll(hidden)).toBe(null);
    const { behavior } = chest(scene({ gridless: true }));
    expect(await roll(behavior, { ...alice, viewedScene: "x" })).toBe(null);
  });
});

describe("the scene the player says they view must be one they may see (review 2, point 2)", () => {
  it("not active and no LIMITED right: never free mode, even when the player's activity names it", async () => {
    const where = scene({ gridless: true, active: false });
    expect(freeModeFor(where, alice)).toBe(false);
    const { behavior } = chest(where);
    await expect(take(behavior, pc.uuid)).rejects.toThrow("DLO.Refus.Introuvable");
    expect(pc.count(sword.name)).toBe(0);
  });
  it("not active but LIMITED for the player (a scene in the navigation): free mode", () => {
    expect(freeModeFor(scene({ gridless: true, active: false, limited: true }), alice)).toBe(true);
  });
});

describe("deposit in free mode: only the assigned character pays (review 2, point 3)", () => {
  const deposit = (behavior, looter, coins) => CONFIG.queries["darsh-loot.deposit"](
    { source: { kind: "container", uuid: behavior.uuid }, looter, item: null, quantity: null, coins }, { user: alice });
  it("coins dragged from another actor's sheet (a second character, a familiar): refused, nobody's purse touched", async () => {
    settings.playerDeposit = "all";
    const { behavior } = chest(scene({ gridless: true }));
    pc.system.currency.gp = 30;
    other.system.currency.gp = 30;
    await expect(deposit(behavior, other.uuid, { gp: 10 })).rejects.toThrow("DLO.FreeMode.DepositOther");
    expect([pc.system.currency.gp, other.system.currency.gp]).toEqual([30, 30]);
  });
});
