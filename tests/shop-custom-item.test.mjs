/**
 * Issue #34: what a merchant sells arrives exactly as it is on the stall, and two different items never share a stack, bought or sold
 * back. On the fake Foundry, with dnd5e's `asGear` (a weapon becomes the compendium item it was made from) played by a stand-in.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry, FakeActor, FakeItem, documents } from "./fake-foundry.mjs";

installFakeFoundry();
const { executeDeal } = await import("../module/scripts/adapter/shop.mjs");
const { moveItem } = await import("../module/scripts/adapter/drop.mjs");
const { transfer } = await import("../module/scripts/adapter/dnd5e.mjs");

const SOURCE = "Compendium.dnd5e.equipment24.Item.shortsword";
const sword = (quantity=1, over={}) => ({ _id: "sword", name: "Shortsword", type: "weapon", img: "sword.webp", _stats: { compendiumSource: SOURCE },
  system: { quantity, properties: ["gear"], description: { value: "plain" }, activities: { a: { type: "attack" } }, price: { value: 10, denomination: "gp" } }, ...over });
const cane = (quantity=1, over={}) => {
  const base = sword(quantity);
  return { ...base, _id: "cane", name: "Cane", img: "cane.webp", effects: [{ _id: "e", name: "Poise" }],
    system: { ...base.system, description: { value: "custom" }, activities: { a: { type: "attack" }, b: { type: "save" } } }, ...over };
};
const potion = (id, description, quantity) => ({ _id: id, name: "Potion", type: "consumable", _stats: { compendiumSource: "Compendium.p" },
  system: { quantity, description: { value: description }, properties: ["gear"] } });

/** dnd5e's `asGear` on every weapon of this actor: the compendium's item, with the quantity carried. */
function withGear(actor) {
  for ( const item of actor.items.contents.filter(i => i.type === "weapon") ) {
    Object.defineProperty(item.system, "asGear", { enumerable: false, value: async () => new FakeItem(sword(item.system.quantity), actor) });
  }
  return actor;
}
const merchant = (items, config={}) => withGear(new FakeActor({ id: "m", name: "Merchant", type: "npc", items,
  flags: { "darsh-loot": { merchant: { enabled: true, ...config } } } }));
const buyer = (items=[]) => new FakeActor({ id: "b", name: "Buyer", items });
const op = { did() {} };
const deal = (shop, who, { buy=[], sell=[] }) => executeDeal(shop, who, { buy, sell, net: 0 }, op);
const look = item => ({ name: item.name, img: item.img, description: item.system.description.value,
  activities: Object.keys(item.system.activities ?? {}), effects: (item.effects ?? []).map(e => e.name) });
const CANE = { name: "Cane", img: "cane.webp", description: "custom", activities: ["a", "b"], effects: ["Poise"] };

beforeEach(() => documents.clear());

describe("bought from a merchant", () => {
  it("a customised weapon arrives as it is on the stall, and leaves it", async () => {
    const shop = merchant([cane()]), who = buyer();
    await deal(shop, who, { buy: [{ id: "cane", quantity: 1 }] });
    expect(who.items.map(look)).toEqual([CANE]);
    expect(shop.items.size).toBe(0);
  });

  it("part of a stack, then unlimited stock: the stall keeps the rest, still customised", async () => {
    for ( const [config, left] of [[{}, 2], [{ infiniteStock: true }, 3]] ) {
      documents.clear();
      const shop = merchant([cane(3)], config), who = buyer();
      await deal(shop, who, { buy: [{ id: "cane", quantity: 1 }] });
      expect(who.items.map(i => [look(i), i.system.quantity])).toEqual([[CANE, 1]]);
      expect(shop.items.map(i => [look(i), i.system.quantity])).toEqual([[CANE, left]]);
    }
  });

  it("joins the same item, never a different one that kept its name and source", async () => {
    const shop = merchant([potion("p", "custom", 2), cane(2, { name: "Shortsword" })]);
    const who = buyer([potion("q", "plain", 1), { ...sword(), _id: "mine" }]);
    for ( let n = 0; n < 2; n++ ) await deal(shop, who, { buy: [{ id: "p", quantity: 1 }, { id: "cane", quantity: 1 }] });
    expect(who.items.map(i => [i.name, i.system.description.value, i.system.quantity]).sort())
      .toEqual([["Potion", "custom", 2], ["Potion", "plain", 1], ["Shortsword", "custom", 2], ["Shortsword", "plain", 1]]);
  });

  it("dnd5e's « magical » copied onto an effect at creation does not split a stack", async () => {
    const effect = magical => ({ effects: [{ _id: "e", name: "Glow", system: { magical } }] });
    const shop = merchant([{ ...potion("p", "custom", 2), ...effect(false) }]);
    const who = buyer([{ ...potion("q", "custom", 1), ...effect(true) }]);
    await deal(shop, who, { buy: [{ id: "p", quantity: 1 }] });
    expect(who.items.map(i => i.system.quantity)).toEqual([2]);
  });
});

describe("sold back to the merchant", () => {
  it("a customised weapon named like the plain one keeps its own line; a plain one joins the stall's; a stolen one is washed", async () => {
    const shop = merchant([sword(1, { flags: { "darsh-loot": { shop: { base: 1 } } } })]);
    const who = buyer([cane(1, { name: "Shortsword" }), { ...sword(), _id: "mine" },
      { ...sword(), _id: "taken", flags: { "darsh-loot": { stolen: { from: "Someone" } } } }]);
    await deal(shop, who, { sell: [{ id: "cane", quantity: 1 }, { id: "mine", quantity: 1 }] });
    expect(shop.items.map(i => [i.system.description.value, i.system.quantity])).toEqual([["plain", 2], ["custom", 1]]);
    await deal(shop, who, { sell: [{ id: "taken", quantity: 1 }] });
    expect(shop.items.map(i => [i.system.description.value, i.system.quantity])).toEqual([["plain", 3], ["custom", 1]]);
  });
});

describe("unchanged: what leaves an NPC otherwise is its gear version", () => {
  it("searched, or moved outside a shop: the compendium's weapon", async () => {
    const corpse = merchant([cane()]), who = buyer();
    corpse.flags = {};   // not a merchant: a merchant's corpse gives its goods as they are
    await transfer(corpse, who, { itemIds: ["cane"] });
    expect(who.items.map(i => i.name)).toEqual(["Shortsword"]);
    documents.clear();
    const npc = merchant([cane()]), other = buyer();
    await moveItem(npc, other, "cane", 1);
    expect(other.items.map(i => i.name)).toEqual(["Shortsword"]);
  });
});
