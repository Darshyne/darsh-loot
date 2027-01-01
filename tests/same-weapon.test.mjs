/**
 * Identical weapons share one line when they change hands (journal §3.8, §3.10; a dagger thrown then picked up made a new line).
 * The rule alone (core/same-weapon.mjs), then the two moves of the GM client (`moveItem`, `transfer`) on the fake Foundry.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry, FakeActor, documents, faults, settings } from "./fake-foundry.mjs";
import { joinsLine, mayShareLine } from "../module/scripts/core/same-weapon.mjs";

installFakeFoundry();
const { moveItem } = await import("../module/scripts/adapter/drop.mjs");
const { transfer } = await import("../module/scripts/adapter/dnd5e.mjs");
const { registerOperations } = await import("../module/scripts/runtime/operations.mjs");

/** A dagger as `toObject()` gives it; `system`, `flags`… are laid over. */
const dagger = ({ system={}, ...extra }={}) => ({
  _id: "dague", name: "Dagger", type: "weapon", img: "dagger.webp", effects: [], flags: {}, _stats: { compendiumSource: "Compendium.x.Item.dagger" },
  system: { quantity: 1, equipped: false, attuned: false, attunement: "", container: null, identified: true, identifier: "dagger", magicalBonus: null,
    properties: ["fin", "lgt", "thr"], uses: { max: "", spent: 0 }, activities: { a1: { type: "attack", uses: { max: "", spent: 0 } } }, ...system },
  ...extra });
const enchanted = { effects: [{ _id: "e1", type: "enchantment", changes: [] }] };
const stolen = { flags: { "darsh-loot": { stolen: { from: "Ismark" } } } };

describe("joinsLine", () => {
  const joins = (line, received) => joinsLine(dagger(line), dagger(received));

  it("identical daggers join, whatever their quantity", () => {
    expect(joins({ system: { quantity: 2 } }, { _id: "autre" })).toBe(true);
    expect(joins({ system: { quantity: 0 } }, {})).toBe(true);   // the last one was thrown: dnd5e leaves an empty line
  });

  it("what does not describe the weapon is ignored: last attack, former holder, gear mark, order of properties, empty flags", () => {
    expect(joins({ flags: { dnd5e: { last: { a1: { attackMode: "thrown" } } } } }, { flags: { "darsh-loot": {} } })).toBe(true);
    expect(joins({}, { flags: { dnd5e: { gearSource: "Actor.x.Item.y" } }, system: { equipped: true, properties: ["thr", "gear", "fin", "lgt"] } })).toBe(true);
  });

  it("an effect's changes have new ids each time an old compendium is read: same weapon; another value: not", () => {
    const slow = (_id, value) => ({ effects: [{ _id: "e", type: "base", system: { changes: [{ _id, key: "speed", value }] } }] });
    expect([joins(slow("a", "-5"), slow("b", "-5")), joins(slow("a", "-5"), slow("a", "-10"))]).toEqual([true, false]);
  });

  it("a line in hand, attuned or in a bag receives nothing", () => {
    for ( const system of [{ equipped: true }, { attuned: true }, { container: "sac" }] ) expect(joins({ system }, {})).toBe(false);
  });

  it("picked up (`inHand`): a line in hand receives its double, nothing else", () => {
    const pick = (line, received) => joinsLine(dagger({ ...line, system: { equipped: true, ...line.system } }), dagger(received), { inHand: true });
    expect(pick({}, {})).toBe(true);
    for ( const d of [stolen, enchanted, { name: "Mine" }, ...[{ magicalBonus: 1 }, { attunement: "required" }, { identified: false }, { uses: { max: "3", spent: 1 } }].map(system => ({ system }))] ) {
      expect([pick(d, {}), pick({}, d)], JSON.stringify(d)).toEqual([false, false]);
    }
    expect(pick({ system: { container: "sac" } }, {})).toBe(false);
  });

  it("anything different keeps them apart", () => {
    const differences = [{ name: "Dagger +1" }, { img: "other.webp" }, { _stats: { compendiumSource: "Compendium.y.Item.dagger" } }, { _stats: {} },
      { flags: { other: { mark: 1 } } }, { flags: { dnd5e: { riders: ["x"] } } }, { effects: [{ _id: "e2", type: "base", changes: [] }] },
      ...[{ magicalBonus: 1 }, { identifier: "dagger-1" }, { properties: ["fin", "lgt", "thr", "mgc"] }, { price: { value: 5 } }, { proficient: 0 },
        { description: { value: "engraved" } }, { activities: { a1: { type: "attack", attack: { bonus: "1" }, uses: { max: "" } } } }].map(system => ({ system }))];
    for ( const d of differences ) {
      expect(joins(d, {}), JSON.stringify(d)).toBe(false);
      expect(joins({}, d), JSON.stringify(d)).toBe(false);
    }
  });

  it("what a line can hold for one weapon only never shares it, even with its double", () => {
    const alone = [stolen, enchanted, ...[{ attunement: "required" }, { identified: false }, { uses: { max: "3", spent: 0 } },
      { activities: { a1: { type: "cast", uses: { max: "1", spent: 1 } } } }].map(system => ({ system }))];
    for ( const a of alone ) {
      expect(mayShareLine(dagger(a)), JSON.stringify(a)).toBe(false);
      expect(joins(a, a), JSON.stringify(a)).toBe(false);
    }
  });

  it("two identical +1 daggers join; another type of object never does", () => {
    const plusOne = { name: "Dagger +1", system: { magicalBonus: 1 } };
    expect(joins(plusOne, plusOne)).toBe(true);
    expect(joins({ type: "tool" }, { type: "tool" })).toBe(false);
  });
});

describe("weapons that change hands", () => {
  let n = 0;
  const actor = (items=[], type="character") => new FakeActor({ id: `a${++n}`, name: `A${n}`, type, items });
  const lines = who => who.items.map(i => i.system.quantity).sort();
  const equipped = (quantity, extra={}) => dagger({ system: { quantity, equipped: true }, ...extra });

  beforeEach(() => {
    documents.clear();
    faults.clear();
    const gm = { id: "gm", isGM: true, active: true, isSelf: true };
    game.users.splice(0, game.users.length, gm);
    game.users.activeGM = gm;
    registerOperations();
    Object.assign(settings, { operations: {} });
  });

  it("given: the dagger joins the line, nothing lost", async () => {
    const giver = actor([dagger({ system: { quantity: 3 } })]), taker = actor([dagger({ _id: "mine", system: { quantity: 2 } })]);
    await moveItem(giver, taker, "dague", 2);
    expect([lines(giver), lines(taker)]).toEqual([[1], [4]]);
  });

  it("thrown (dnd5e has already spent it) then picked up: back on its line", async () => {
    const pc = actor([dagger({ system: { quantity: 2 }, flags: { dnd5e: { last: { a1: { attackMode: "thrown" } } } } })]), pile = actor([], "group");
    await moveItem(pc, pile, "dague", 1, { copy: true });
    await transfer(pile, pc, { itemIds: pile.items.map(i => i.id) });
    expect([lines(pc), pile.items.size]).toEqual([[3], 0]);
  });

  it("thrown from a line in hand, down to the last one: back on that very line, before any stored one", async () => {
    const pc = actor([dagger({ _id: "spare" }), equipped(2)]), pile = actor([], "group");
    for ( const quantity of [2, 0] ) {
      await pc.items.get("dague").update({ "system.quantity": quantity });
      await moveItem(pc, pile, "dague", 1, { copy: true });
      await transfer(pile, pc, { itemIds: pile.items.map(i => i.id) });
      expect([pc.items.size, pc.items.get("dague").system.quantity, pc.items.get("dague").system.equipped]).toEqual([2, quantity + 1, true]);
    }
    expect(pc.items.get("spare").system.quantity).toBe(1);
  });

  it("given or bought: never into the receiver's hand", async () => {
    const giver = actor([dagger()]), taker = actor([equipped(1, { _id: "mine" })]);
    await moveItem(giver, taker, "dague", 1);
    expect([taker.items.size, taker.items.get("mine").system.quantity]).toEqual([2, 1]);
  });

  it("a modified, stolen or enchanted one stays apart, both ways of moving", async () => {
    for ( const extra of [{ system: { magicalBonus: 1 } }, stolen, enchanted] ) {
      const giver = actor([dagger(extra)]), taker = actor([dagger({ _id: "mine" })]);
      await moveItem(giver, taker, "dague", 1);
      expect(lines(taker)).toEqual([1, 1]);
      const source = actor([dagger(extra)], "group"), other = actor([dagger({ _id: "mine" })]);
      await transfer(source, other, { itemIds: ["dague"] });
      expect(lines(other)).toEqual([1, 1]);
    }
  });

  it("a theft marks the dagger: apart from the honest ones", async () => {
    const victim = actor([dagger()], "group"), thief = actor([dagger({ _id: "mine" })]);
    await transfer(victim, thief, { itemIds: ["dague"], stolen: { from: "V", fromUuid: "Actor.v" } });
    expect(lines(thief)).toEqual([1, 1]);
  });

  it("two identical ones taken together arrive on one line, and join one already there", async () => {
    const pair = () => actor([dagger({ _id: "d1" }), dagger({ _id: "d2", system: { quantity: 2 } })], "group");
    const empty = actor(), armed = actor([dagger({ _id: "mine" })]);
    await transfer(pair(), empty, { itemIds: ["d1", "d2"] });
    await transfer(pair(), armed, { itemIds: ["d1", "d2"] });
    expect([lines(empty), lines(armed)]).toEqual([[3], [4]]);
  });

  it("a partial take joins with what was taken only", async () => {
    const chest = actor([dagger({ system: { quantity: 5 } })], "group"), pc = actor([dagger({ _id: "mine" })]);
    await transfer(chest, pc, { itemIds: ["dague"], quantities: { dague: 2 } });
    expect([lines(chest), lines(pc)]).toEqual([[3], [3]]);
  });

  it("two characters pick the same daggers up at once: each dagger goes once", async () => {
    const pile = actor([dagger({ system: { quantity: 2 } })], "group");
    const [a, b] = [actor([dagger({ _id: "mine" })]), actor([dagger({ _id: "mine" })])];
    await Promise.all([a, b].map(who => transfer(pile, who, { itemIds: ["dague"], quantities: { dague: 2 } })));
    expect([pile.items.size, ...lines(a), ...lines(b)].reduce((x, y) => x + y)).toBe(4);
    expect(pile.items.size).toBe(0);
  });

  it("two givers at once: the taker's line counts both", async () => {
    const [a, b] = [actor([dagger()]), actor([dagger()])], taker = actor([dagger({ _id: "mine" })]);
    await Promise.all([a, b].map(who => moveItem(who, taker, "dague", 1)));
    expect(lines(taker)).toEqual([3]);
  });

  it("the source cannot be emptied: the line gets back its count", async () => {
    for ( const move of [(from, to) => moveItem(from, to, "dague", 1), (from, to) => transfer(from, to, { itemIds: ["dague"] })] ) {
      faults.clear();
      const from = actor([dagger()], "group"), to = actor([dagger({ _id: "mine", system: { quantity: 2 } })]);
      faults.fail("delete");
      faults.fail("deleteEmbedded");
      await expect(move(from, to)).rejects.toThrow();
      expect([lines(from), lines(to)]).toEqual([[1], [2]]);
    }
  });
});
