/**
 * Lot 1 — partial quantities (audit of 2026-11-26, defect 21): taking N from a stack leaves the rest at the source. Played on
 * the fake Foundry of tests/fake-foundry.mjs, through the request a player sends to the active GM.
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { installFakeFoundry, FakeActor, FakeCollection, documents, faults, chat, settings } from "./fake-foundry.mjs";
import { takenQuantity } from "../module/scripts/core/loot.mjs";

installFakeFoundry();
const { transfer } = await import("../module/scripts/adapter/dnd5e.mjs");
const { registerTake } = await import("../module/scripts/runtime/take.mjs");
const { registerOperations } = await import("../module/scripts/runtime/operations.mjs");
const { notifyLootScrolls, registerScrollActions } = await import("../module/scripts/runtime/scroll-actions.mjs");

const GM = { id: "gm", isGM: true, name: "MJ", active: true, isSelf: true };
const alice = { id: "uA", isGM: false, name: "Alice", active: true };
const arrows = (quantity, id="fleches") => ({ _id: id, name: "Flèche", type: "consumable", system: { quantity, properties: ["gear"] },
  _stats: { compendiumSource: "Compendium.x.Item.fleche" } });
const sword = { _id: "epee", name: "Épée", type: "weapon", system: { quantity: 3, properties: ["gear"] } };
const sack = { _id: "sac", name: "Sac", type: "container", system: { quantity: 2, properties: ["gear"] } };
const scroll = (id, spell) => ({ _id: id, name: spell ? "Spell Scroll: Fireball" : "Spell Scroll (Level 3)", type: "consumable",
  _stats: { compendiumSource: `Compendium.test.Item.${spell ? "fireball" : "generic"}` },
  system: { type: { value: "scroll" }, quantity: 1, properties: ["gear"],
    activities: spell ? { cast: { type: "cast", spell: { uuid: "Item.fireball" } } } : {} } });

function pair(items=[arrows(20)], mine=[]) {
  const where = { name: "Scene", tokens: new FakeCollection(), regions: new FakeCollection(), grid: { size: 100, distance: 5 } };
  const dead = new FakeActor({ id: "mort", name: "Archer", type: "npc", items });
  dead.statuses.add("dead");
  const pc = new FakeActor({ id: "pj", name: "Clerc", owners: ["uA"], items: mine });
  const token = (actor, x) => {
    const t = { id: `t-${actor.id}`, uuid: `Scene.s.Token.t-${actor.id}`, documentName: "Token", name: actor.name, parent: where, actor,
      flags: {}, getFlag: () => undefined, _source: { x, y: 0, width: 1, height: 1, elevation: 0, level: null } };
    where.tokens.set(t.id, t);
    documents.set(t.uuid, t);
    return t;
  };
  const corpse = token(dead, 100), looter = token(pc, 0);
  const take = (itemIds, quantities) => CONFIG.queries["darsh-loot.take"](
    { source: { kind: "corpse", uuid: corpse.uuid }, looter: looter.uuid, itemIds, coins: false, quantities }, { user: alice });
  return { dead, pc, take };
}

beforeAll(() => {
  registerTake();
  registerScrollActions();
});
beforeEach(() => {
  settings.randomScrolls = false;
  settings.scrollIdentification = "off";
  documents.clear();
  faults.clear();
  chat.length = 0;
  game.users.splice(0, game.users.length, GM, alice);
  game.users.activeGM = GM;
  globalThis.canvas = {};
  delete CONFIG.Canvas;
  registerOperations();
});

describe("takenQuantity", () => {
  it("a whole number between 1 and the stack", () => {
    expect([takenQuantity(20, 5), takenQuantity(20, 5.9), takenQuantity(20, 99), takenQuantity(20, 20)]).toEqual([5, 5, 20, 20]);
  });
  it("nothing usable asked: the whole stack", () => {
    expect([undefined, null, 0, -3, "x", NaN].map(v => takenQuantity(20, v))).toEqual([20, 20, 20, 20, 20, 20]);
  });
});

describe("take N from a stack", () => {
  it.each([
    [false, "off", false, undefined],
    [false, "auto", true, false],
    [true, "off", true, undefined]
  ])("only an enabled generic scroll bypasses normal stacking (%s, %s)", async (random, mode, enabled, identified) => {
    settings.randomScrolls = random;
    settings.scrollIdentification = mode;
    settings.scrollPacks = "";
    settings.scrollPools = {};
    const generic = scroll("generic");
    const specific = scroll("specific", true);
    const { dead, pc, take } = pair([generic, specific], [scroll("owned"), scroll("known", true)]);
    let normalCopies = 0;
    const asGear = () => { normalCopies++; return null; };
    for (const item of dead.items.values()) Object.defineProperty(item.system, "asGear", { value: asGear });
    await take(["generic", "specific"]);
    expect(normalCopies).toBe(enabled ? 1 : 2);
    expect(pc.items.get("owned").system.quantity).toBe(enabled ? 1 : 2);
    expect(pc.items.get("known").system.quantity).toBe(2);
    expect(pc.items.size).toBe(enabled ? 3 : 2);
    if (enabled) expect(pc.items.find(i => !["owned", "known"].includes(i.id)).system.identified).toBe(identified);
  });

  it("5 of 20 arrows: 15 stay on the corpse, 5 arrive as a new stack", async () => {
    const { dead, pc, take } = pair();
    const taken = await take(["fleches"], { fleches: 5 });
    expect([dead.count("Flèche"), pc.count("Flèche")]).toEqual([15, 5]);
    expect(dead.items.has("fleches")).toBe(true);
    expect(taken.names).toEqual(["Flèche (5)"]);
  });

  describe("scroll actions", () => {
    it("shows controls and whispers for enabled generic scrolls only, including when revisiting chat", async () => {
      const coreScroll = { ...scroll("core"), flags: { "dnd5e-combat": { scroll: { identifier: "fireball" } } } };
      const { pc } = pair([], [scroll("generic"), scroll("specific", true), coreScroll]);
      const ids = ["generic", "specific", "core"];
      for (const id of ids) {
        const item = pc.items.get(id);
        item.uuid = `${pc.uuid}.Item.${id}`;
        documents.set(item.uuid, item);
      }
      const controlsOf = id => {
        const controls = [];
        Hooks.callAll("getHeaderControlsApplicationV2", { document: pc.items.get(id) }, controls);
        return controls;
      };
      const renderOldCard = id => {
        const button = { removed: false, bound: false, remove() { this.removed = true; }, addEventListener() { this.bound = true; } };
        Hooks.callAll("renderChatMessageHTML", { getFlag: () => pc.items.get(id).uuid }, { querySelectorAll: () => [button] });
        return [button.removed, button.bound];
      };

      await notifyLootScrolls(pc, ids);
      expect(chat).toHaveLength(0);
      expect(controlsOf("generic")).toEqual([]);
      expect(renderOldCard("generic")).toEqual([true, false]);

      settings.randomScrolls = true;
      await notifyLootScrolls(pc, ids);
      expect([...chat]).toMatchObject([{ whisper: [GM.id], flags: { "darsh-loot": { receivedScroll: pc.items.get("generic").uuid } } }]);
      expect(controlsOf("generic").map(control => control.action)).toEqual(["dloRollScroll"]);
      expect(renderOldCard("generic")).toEqual([false, true]);
      for (const id of ["specific", "core"]) {
        expect(controlsOf(id)).toEqual([]);
        expect(renderOldCard(id)).toEqual([true, false]);
      }
    });
  });

  it("they join the looter's own stack of the same item", async () => {
    const { dead, pc, take } = pair([arrows(20)], [arrows(7, "miennes")]);
    await take(["fleches"], { fleches: 4 });
    expect([dead.count("Flèche"), pc.count("Flèche"), pc.items.size]).toEqual([16, 11, 1]);
  });

  it("a weapon stack is split too; one of three is named « Épée (1) »", async () => {
    const { dead, pc, take } = pair([sword]);
    const taken = await take(["epee"], { epee: 1 });
    expect([dead.count("Épée"), pc.count("Épée")]).toEqual([2, 1]);
    expect(taken.names).toEqual(["Épée (1)"]);
  });

  it("no quantity, or more than there is: the whole stack, as before", async () => {
    const a = pair();
    await a.take(["fleches"]);
    expect([a.dead.count("Flèche"), a.pc.count("Flèche")]).toEqual([0, 20]);
    const b = pair();
    await b.take(["fleches"], { fleches: 500 });
    expect([b.dead.count("Flèche"), b.pc.count("Flèche")]).toEqual([0, 20]);
  });

  it("crafted quantities (negative, fraction, text, another id) never create or lose anything", async () => {
    for ( const q of [{ fleches: -5 }, { fleches: 2.7 }, { fleches: "all" }, { autre: 3 }, "nonsense"] ) {
      const { dead, pc, take } = pair();
      await take(["fleches"], q);
      expect(dead.count("Flèche") + pc.count("Flèche")).toBe(20);
      expect(pc.count("Flèche")).toBeGreaterThanOrEqual(1);
    }
  });

  it("a bag always leaves whole", async () => {
    const { dead, pc, take } = pair([sack]);
    await take(["sac"], { sac: 1 });
    expect(dead.items.has("sac")).toBe(false);
    expect(pc.items.find(i => i.name === "Sac")?.system.quantity).toBe(2);
  });

  it("part of one stack and the whole of another in one gesture", async () => {
    const { dead, pc, take } = pair([arrows(20), sword]);
    await take(["fleches", "epee"], { fleches: 3 });
    expect([dead.count("Flèche"), pc.count("Flèche"), dead.count("Épée"), pc.count("Épée")]).toEqual([17, 3, 0, 3]);
  });

  it("the source cannot be reduced: what arrived is taken back, the GM gets a trace", async () => {
    const { dead, pc, take } = pair();
    faults.fail("updateEmbedded", doc => doc === dead);
    await expect(take(["fleches"], { fleches: 5 })).rejects.toThrow("DLO.Op.FailedUndone");
    expect([dead.count("Flèche"), pc.count("Flèche")]).toEqual([20, 0]);
    expect(chat.filter(m => m.flags?.["darsh-loot"]?.operation)).toHaveLength(1);
  });

  it("two players each take 15 of 20: the second gets the 5 that are left", async () => {
    const { dead, pc, take } = pair();
    await Promise.all([take(["fleches"], { fleches: 15 }), take(["fleches"], { fleches: 15 })]);
    expect([dead.count("Flèche"), pc.count("Flèche")]).toEqual([0, 20]);
  });

  it("`transfer` keeps its behaviour without quantities", async () => {
    const dead = new FakeActor({ id: "m", name: "Archer", type: "npc", items: [arrows(20)] });
    const pc = new FakeActor({ id: "p", name: "Clerc" });
    await transfer(dead, pc, { itemIds: ["fleches"] });
    expect([dead.count("Flèche"), pc.count("Flèche")]).toEqual([0, 20]);
  });
});
