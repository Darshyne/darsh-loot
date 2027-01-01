/**
 * Issue #34, the other ways a customised weapon was lost: stolen from a merchant's stall, given or traded by an NPC. Through the GM's queries,
 * on the fake Foundry, with a stand-in for dnd5e's `asGear` (a weapon becomes the compendium item it was made from).
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { installFakeFoundry, FakeActor, FakeItem, FakeCollection, documents, settings } from "./fake-foundry.mjs";

installFakeFoundry();
const { registerTheft } = await import("../module/scripts/runtime/theft.mjs");
const { registerGiveInit } = await import("../module/scripts/runtime/give.mjs");
const { registerTradeInit } = await import("../module/scripts/runtime/trade.mjs");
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
  const where = { id: "s", name: "Scene", tokens: new FakeCollection(), regions: new FakeCollection(), grid: { size: 100, distance: 5 } };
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
      await q("Update", { id, offer: { items: gives } }, bob);
      await q("Update", { id, offer: { items: gets } }, alice);
      const { rev } = states.at(-1);
      await q("Accept", { id, value: true, rev }, bob);
      await q("Accept", { id, value: true, rev }, alice);
    } };
}
const held = actor => actor.items.map(i => [i.name, i.system.description.value, i.system.quantity]).sort();

beforeAll(() => { registerTheft(); registerGiveInit(); registerTradeInit(); });
beforeEach(() => {
  documents.clear();
  game.users.splice(0, game.users.length, GM, alice, bob);
  game.users.activeGM = GM;
  game.user = { id: "gm", isGM: true, name: "GM" };
  globalThis.canvas = {};
  delete CONFIG.Canvas;
  Object.assign(settings, { giveMode: "direct", reach: 5, pickpocket: "on" });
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
