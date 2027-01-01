/**
 * Issue #34, the other ways a customised weapon was lost: stolen from a merchant's stall, given, traded, laid down or put away by an NPC. Through the GM's queries,
 * on the fake Foundry, with a stand-in for dnd5e's `asGear` (a weapon becomes the compendium item it was made from).
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { installFakeFoundry, FakeActor, FakeItem, FakeCollection, documents, settings, chat } from "./fake-foundry.mjs";

installFakeFoundry();
const { registerTheft } = await import("../module/scripts/runtime/theft.mjs");
const { registerGiveInit } = await import("../module/scripts/runtime/give.mjs");
const { registerTradeInit } = await import("../module/scripts/runtime/trade.mjs");
const { registerDropInit, putOnGround } = await import("../module/scripts/runtime/drop.mjs");
const { registerDepositInit } = await import("../module/scripts/runtime/deposit.mjs");
const { CONTAINER_TYPE } = await import("../module/scripts/adapter/container-behavior.mjs");
const { transfer, lootView } = await import("../module/scripts/adapter/dnd5e.mjs");
const { moveItem, keepsItsForm } = await import("../module/scripts/adapter/drop.mjs");
const { pocketView } = await import("../module/scripts/adapter/theft.mjs");

const GM = { id: "gm", isGM: true, name: "GM", active: true, isSelf: true };
const states = [];
const alice = { id: "uA", isGM: false, name: "Alice", active: true, query: async (_name, state) => { states.push(state); return true; } };
const bob = { id: "uB", isGM: false, name: "Bob", active: true, query: async () => true };
const shared = { type: "weapon", _stats: { compendiumSource: "Compendium.x.Item.shortsword" } };
const plain = { ...shared, _id: "plain", name: "Shortsword", system: { quantity: 1, properties: ["gear"], description: { value: "plain" } } };
const cane = { ...shared, _id: "cane", name: "Cane", flags: { "darsh-loot": { shop: { base: 2, price: 500 } } },
  system: { quantity: 2, properties: ["gear"], description: { value: "custom" } } };
const potion = (id, description) => ({ _id: id, name: "Potion", type: "consumable", _stats: { compendiumSource: "Compendium.x.Item.potion" },
  system: { quantity: 1, properties: ["gear"], description: { value: description } } });

function table({ merchant=false, items=[cane], owned=[] }={}) {
  const where = { id: "s", name: "Scene", tokens: new FakeCollection(), regions: new FakeCollection(), tiles: new FakeCollection(),
    grid: { size: 100, distance: 5, getTopLeftPoint: p => ({ x: Math.floor(p.x / 100) * 100, y: Math.floor(p.y / 100) * 100 }) } };
  game.scenes = new FakeCollection();
  game.scenes.set(where.id, where);
  const npc = new FakeActor({ id: "npc", name: "Smith", type: "npc", items, owners: ["uB"], flags: merchant ? { "darsh-loot": { merchant: { enabled: true } } } : {} });
  for ( const item of npc.items.contents.filter(i => i.type === "weapon") ) {
    Object.defineProperty(item.system, "asGear", { enumerable: false, value: async () => new FakeItem({ ...plain, system: { ...plain.system, quantity: item.system.quantity } }, npc) });
    Object.defineProperty(item.system, "gearPresentationData", { enumerable: false, value: () => ({ name: plain.name }) });
  }
  const pc = new FakeActor({ id: "pc", name: "Rogue", owners: ["uA"], items: owned });
  const token = (actor, x) => {
    const t = { id: `t-${actor.id}`, uuid: `Scene.s.Token.t-${actor.id}`, documentName: "Token", name: actor.name, parent: where, actor,
      flags: {}, getFlag: () => undefined, _source: { x, y: 0, width: 1, height: 1, elevation: 0, level: null } };
    where.tokens.set(t.id, t);
    documents.set(t.uuid, t);
    return t;
  };
  const from = token(npc, 0), to = token(pc, 100);
  return { npc, pc,
    steal: itemId => CONFIG.queries["darsh-loot.steal"]({ source: { kind: "pocket", uuid: from.uuid }, looter: to.uuid, itemId, total: 99 }, { user: alice }),
    give: (item, quantity) => CONFIG.queries["darsh-loot.give"]({ giver: from.uuid, receiver: to.uuid, item, quantity }, { user: GM }),
    /** The NPC (Bob's companion) gives `gives`, the character `gets`; both agree. */
    trade: async (gives, gets=[]) => {
      const q = (name, payload, user) => CONFIG.queries[`darsh-loot.trade${name}`](payload, { user });
      const { id } = await q("Open", { from: npc.uuid, to: pc.uuid }, bob);
      const answer = await q("Update", { id, offer: { items: gives } }, bob);
      await q("Update", { id, offer: { items: gets } }, alice);
      const { rev } = states.at(-1);
      await q("Accept", { id, value: true, rev }, bob);
      await q("Accept", { id, value: true, rev }, alice);
      return answer;
    } };
}
const held = actor => actor.items.map(i => [i.name, i.system.description.value, i.system.quantity]).sort();

beforeAll(() => { registerTheft(); registerGiveInit(); registerTradeInit(); registerDropInit(); registerDepositInit(); });
beforeEach(() => {
  documents.clear();
  game.users.splice(0, game.users.length, GM, alice, bob);
  game.users.activeGM = GM;
  game.user = { id: "gm", isGM: true, name: "GM" };
  globalThis.canvas = {};
  delete CONFIG.Canvas;
  Object.assign(settings, { giveMode: "direct", reach: 5, pickpocket: "on", dropMode: "on", playerDeposit: "all", whoLoots: "all", announce: "none", freeModeDefault: "never" });
});

describe("stolen", () => {
  it("from a merchant: as on the stall, marked stolen, without the stall's marks; shown under its own name", async () => {
    const t = table({ merchant: true });
    expect(pocketView(t.npc, "pc").entries.map(e => e.name)).toEqual(["Cane"]);
    await t.steal("cane");
    expect(held(t.pc)).toEqual([["Cane", "custom", 1]]);
    expect(held(t.npc)).toEqual([["Cane", "custom", 1]]);
    const [got] = t.pc.items.contents;
    expect([got.getFlag("darsh-loot", "stolen")?.from, got.getFlag("darsh-loot", "shop")]).toEqual(["Smith", undefined]);
  });

  it("from any other creature: its gear version, as before", async () => {
    const t = table();
    expect(pocketView(t.npc, "pc").entries.map(e => e.name)).toEqual(["Shortsword"]);
    await t.steal("cane");
    expect(held(t.pc)).toEqual([["Shortsword", "plain", 1]]);
  });
});

describe("given by an NPC", () => {
  it("arrives as it is, in part too", async () => {
    const t = table();
    expect((await t.give("cane", 1)).names).toEqual(["Cane"]);
    expect(held(t.pc)).toEqual([["Cane", "custom", 1]]);
    expect(held(t.npc)).toEqual([["Cane", "custom", 1]]);
  });

  it("joins the same item, not a different one of the same name", async () => {
    const t = table({ items: [potion("a", "custom"), potion("b", "plain")], owned: [potion("c", "plain")] });
    await t.give("a", 1);
    await t.give("b", 1);
    expect(held(t.pc)).toEqual([["Potion", "custom", 1], ["Potion", "plain", 2]]);
  });
});

describe("traded with an NPC", () => {
  it("what it gives arrives as it is, beside a plain one of the same source; what it receives too", async () => {
    const t = table({ items: [cane, potion("a", "custom")], owned: [potion("c", "plain"), { ...plain, _id: "mine", name: "Old sword" }] });
    await t.trade([{ id: "cane", quantity: 1 }, { id: "a", quantity: 1 }], [{ id: "mine", quantity: 1 }]);
    expect(held(t.pc)).toEqual([["Cane", "custom", 1], ["Potion", "custom", 1], ["Potion", "plain", 1]]);
    expect(held(t.npc)).toEqual([["Cane", "custom", 1], ["Old sword", "plain", 1]]);
  });
});

describe("a creature's attack in a trade", () => {
  const bite = { _id: "bite", name: "Bite", type: "weapon", system: { quantity: 1, properties: [], description: { value: "attack" } } };
  it("is refused when it is offered, so that the trade does not say it was given", async () => {
    const t = table({ items: [bite, cane] });
    chat.length = 0;
    expect((await t.trade([{ id: "bite", quantity: 1 }, { id: "cane", quantity: 1 }])).left).toEqual(["Bite"]);
    expect(states.at(-1).a.items.map(i => i.name)).toEqual(["Cane"]);
    expect(held(t.pc)).toEqual([["Cane", "custom", 1]]);
    expect(chat.filter(m => m.flags?.["darsh-loot"]?.trade).map(m => m.content.includes("Bite"))).toEqual([false]);
  });
});

describe("laid down or put away by an NPC", () => {
  /** A pile on the square next to the NPC, or a chest there, already holding `inside`. */
  function place(t, { pile=false, inside=[] }={}) {
    const where = game.scenes.get("s");
    const store = new FakeActor({ id: "store", name: "Store", type: "group", items: inside });
    const tile = { id: "tile", texture: { src: "" }, update: async () => {} };
    where.tiles.set(tile.id, tile);
    const region = { id: "r", parent: where, hidden: false, behaviors: new FakeCollection(), bounds: { x: 100, y: 0, width: 100, height: 100 }, elevation: {},
      includedInLevel: () => true, polygonTree: { testPoint: () => true }, getFlag: (_scope, key) => (pile && (key === "pile")) ? { tile: tile.id } : undefined };
    const behavior = { id: "b", uuid: "Scene.s.Region.r.RegionBehavior.b", type: CONTAINER_TYPE, parent: region, region, disabled: false,
      system: { actor: store.uuid, owner: "", locked: false, deposit: true, displayName: "Chest" } };
    region.behaviors.set(behavior.id, behavior);
    where.regions.set(region.id, region);
    documents.set(behavior.uuid, behavior);
    const item = id => { const i = t.npc.items.get(id); documents.set(`item-${id}`, i); return `item-${id}`; };
    return { store, where,
      drop: (id, quantity) => CONFIG.queries["darsh-loot.drop"]({ item: item(id), dropper: "Scene.s.Token.t-npc", x: 150, y: 50, scene: "s", level: null, quantity }, { user: bob }),
      deposit: (id, quantity) => CONFIG.queries["darsh-loot.deposit"]({ source: { kind: "container", uuid: behavior.uuid }, looter: "Scene.s.Token.t-npc",
        item: id, quantity, coins: null }, { user: bob }) };
  }

  it("on the ground: as it is, without joining a plain one", async () => {
    const t = table({ items: [cane, potion("a", "custom")] });
    const p = place(t, { pile: true, inside: [{ ...plain, _id: "other" }, potion("c", "plain")] });
    await p.drop("cane", 1);
    await p.drop("a", 1);
    expect(held(p.store)).toEqual([["Cane", "custom", 1], ["Potion", "custom", 1], ["Potion", "plain", 1], ["Shortsword", "plain", 1]]);
    expect(held(t.npc)).toEqual([["Cane", "custom", 1]]);
  });

  it("in a chest: as it is, without joining a plain one", async () => {
    const t = table({ items: [cane, potion("a", "custom")] });
    const p = place(t, { inside: [potion("c", "plain")] });
    await p.deposit("cane", 1);
    await p.deposit("a", 1);
    expect(held(p.store)).toEqual([["Cane", "custom", 1], ["Potion", "custom", 1], ["Potion", "plain", 1]]);
  });

  it("thrown, or dropped on command: as it is when the GM made it; the creature's own weapon, its gear version", async () => {
    const t = table();
    const p = place(t, { pile: true });
    const fall = () => putOnGround({ scene: p.where, point: { x: 150, y: 50 }, item: t.npc.items.get("cane"), owner: t.npc, quantity: 1, flight: false, alreadySpent: true });
    await fall();
    expect(held(p.store)).toEqual([["Cane", "custom", 1]]);
    // The same weapon in the compendium's creature (Umbral Dagger, 0.15.1): it is the creature's attack, the plain weapon falls.
    creature(t, [cane]);
    await fall();
    expect(held(p.store)).toEqual([["Cane", "custom", 1], ["Shortsword", "plain", 1]]);
  });
});

/** The compendium creature this NPC was imported from. */
function creature(t, items) {
  documents.set("Compendium.x.Actor.smith", new FakeActor({ id: "smith", name: "Smith", type: "npc", items }));
  t.npc._stats = { compendiumSource: "Compendium.x.Actor.smith" };
}

describe("keepsItsForm", () => {
  it("changed by the GM, or added: yes; the creature's own, or a compendium that cannot be read: no; a character: no", async () => {
    const t = table();
    const is = () => keepsItsForm(t.npc, t.npc.items.get("cane"));
    expect(await is()).toBe(true);
    creature(t, [cane]);
    expect(await is()).toBe(false);
    creature(t, [{ ...cane, system: { ...cane.system, description: { value: "before" } } }]);
    expect(await is()).toBe(true);
    creature(t, []);
    expect(await is()).toBe(true);
    documents.delete("Compendium.x.Actor.smith");
    expect(await is()).toBe(false);
    expect(await keepsItsForm(t.pc, t.npc.items.get("cane"))).toBe(false);
  });
});

describe("a thrown weapon stuck in a creature", () => {
  it("is marked so that dnd5e gives it back as it is, and joins its line again once recovered", async () => {
    const t = table({ items: [], owned: [cane] });
    await moveItem(t.pc, t.npc, "cane", 1, { copy: true });
    const [stuck] = t.npc.items.contents;
    expect([stuck.name, stuck.getFlag("dnd5e", "gear")]).toEqual(["Cane", { preserve: true }]);
    await t.pc.items.get("cane").update({ "flags.darsh-loot.shop": undefined });
    stuck.system.properties.add("gear");
    await transfer(t.npc, t.pc, { itemIds: [stuck.id] });
    expect(held(t.pc)).toEqual([["Cane", "custom", 3]]);
  });
});

describe("stolen by an NPC from a character", () => {
  it("is marked so that dnd5e gives it back as it is; back to its owner, it joins its line, the stolen mark gone", async () => {
    const own = { ...cane, flags: {} };
    const t = table({ items: [], owned: [own] });
    await transfer(t.pc, t.npc, { itemIds: ["cane"], quantities: { cane: 1 }, stolen: { from: "Rogue", fromUuid: t.pc.uuid } });
    const [taken] = t.npc.items.contents;
    expect([taken.name, taken.getFlag("dnd5e", "gear"), taken.getFlag("darsh-loot", "stolen")?.from]).toEqual(["Cane", { preserve: true }, "Rogue"]);
    taken.system.properties.add("gear");
    await transfer(t.npc, t.pc, { itemIds: [taken.id] });
    expect(held(t.pc)).toEqual([["Cane", "custom", 2]]);
  });
});

describe("given to an NPC (a companion)", () => {
  it("a gift, a trade: marked so that dnd5e gives it back as it is, searched once dead included", async () => {
    for ( const how of ["gift", "trade"] ) {
      const t = table({ items: [], owned: [{ ...cane, flags: {} }] });
      if ( how === "trade" ) await t.trade([], [{ id: "cane", quantity: 1 }]);
      else await CONFIG.queries["darsh-loot.give"]({ giver: "Scene.s.Token.t-pc", receiver: "Scene.s.Token.t-npc", item: "cane", quantity: 1 }, { user: GM });
      const [got] = t.npc.items.contents;
      expect([how, got.name, got.getFlag("dnd5e", "gear")]).toEqual([how, "Cane", { preserve: true }]);
      got.system.properties.add("gear");
      t.npc.statuses.add("dead");
      await transfer(t.npc, t.pc, { itemIds: [got.id] });
      expect(held(t.pc)).toEqual([["Cane", "custom", 2]]);
    }
  });

  it("a character receives no such mark", async () => {
    const t = table({ items: [{ ...cane, flags: {} }] });
    await t.give("cane", 1);
    expect(t.pc.items.contents[0].getFlag("dnd5e", "gear")).toBe(undefined);
  });
});

describe("the corpse of a merchant", () => {
  it("shows and gives its goods as on the stall, without the stall's marks; a custom potion joins no plain one", async () => {
    const t = table({ merchant: true, items: [cane, potion("a", "custom"), potion("b", "plain")], owned: [potion("c", "plain")] });
    t.npc.statuses.add("dead");
    expect(lootView(t.npc).entries.map(e => e.name).sort()).toEqual(["Cane", "Potion", "Potion"]);
    await transfer(t.npc, t.pc, { itemIds: ["cane", "a", "b"] });
    expect(held(t.pc)).toEqual([["Cane", "custom", 2], ["Potion", "custom", 1], ["Potion", "plain", 2]]);
    expect(t.pc.items.find(i => i.name === "Cane").getFlag("darsh-loot", "shop")).toBe(undefined);
  });

  it("any other corpse: the gear version, as before", async () => {
    const t = table();
    t.npc.statuses.add("dead");
    expect(lootView(t.npc).entries.map(e => e.name)).toEqual(["Shortsword"]);
    await transfer(t.npc, t.pc, { itemIds: ["cane"] });
    expect(held(t.pc)).toEqual([["Shortsword", "plain", 2]]);
  });
});
