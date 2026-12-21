/**
 * Lot 5 (TRP-44 replaced, TRP-45): is a canvas drop a trap (core/trap-drop.mjs `dropKind`)?
 */
import { describe, it, expect } from "vitest";
import { dropKind } from "../module/scripts/core/trap-drop.mjs";

const at = (type, uuid) => ({ type, uuid, x: 450, y: 350 });

describe("an actor dropped", () => {
  it("a trap actor, dropped by the GM: a trap on that actor", () => {
    expect(dropKind(at("Actor", "Actor.A"), { gm: true, actor: { trap: true } })).toEqual({ kind: "actor", actor: "Actor.A" });
    const dmg = "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgFallingNetTra";
    expect(dropKind(at("Actor", dmg), { gm: true, actor: { trap: true } })).toEqual({ kind: "actor", actor: dmg });
  });
  it("an ordinary NPC, a hazard (not a « Trap »), an unknown actor: not a trap (Foundry places its token)", () => {
    expect(dropKind(at("Actor", "Actor.B"), { gm: true, actor: { trap: false } })).toBeNull();
    expect(dropKind(at("Actor", "Compendium.x.y.Actor.z"), { gm: true, actor: null })).toBeNull();
  });
  it("a player's drop, or a drop with no point: never a trap", () => {
    expect(dropKind(at("Actor", "Actor.A"), { gm: false, actor: { trap: true } })).toBeNull();
    expect(dropKind({ type: "Actor", uuid: "Actor.A" }, { gm: true, actor: { trap: true } })).toBeNull();
    expect(dropKind(null, { gm: true })).toBeNull();
  });
});

describe("an item dropped", () => {
  const dmgActor = "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgFallingNetTra";
  it("a DMG trap item from the sidebar or a compendium: a trap on its DMG actor", () => {
    expect(dropKind(at("Item", "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgFallingNet000"),
      { gm: true, item: { owned: false, dmgActor, marked: false } })).toEqual({ kind: "dmgItem", actor: dmgActor });
  });
  it("the same item from a character's sheet: loot on the ground, not a trap (decision 3)", () => {
    expect(dropKind(at("Item", "Actor.C.Item.I"), { gm: true, item: { owned: true, dmgActor, marked: false } })).toBeNull();
    expect(dropKind(at("Item", "Actor.C.Item.I"), { gm: true, item: { owned: true, dmgActor: null, marked: true } })).toBeNull();
  });
  it("an item of the GM's own marked « trap »; an ordinary item is not", () => {
    expect(dropKind(at("Item", "Item.M"), { gm: true, item: { owned: false, dmgActor: null, marked: true } })).toEqual({ kind: "markedItem", actor: null });
    expect(dropKind(at("Item", "Item.N"), { gm: true, item: { owned: false, dmgActor: null, marked: false } })).toBeNull();
    expect(dropKind(at("Item", "Item.N"), { gm: true, item: null })).toBeNull();
  });
});

import { DMG_TRAP_ITEMS, dmgTrapActorOf, isDmgTrapActor } from "../module/scripts/core/dmg-traps.mjs";

describe("the DMG's trap items (core/dmg-traps.mjs)", () => {
  const item = id => `Compendium.dnd-dungeon-masters-guide.equipment.Item.${id}`;
  it("eight pairs, each to the DMG's actors pack", () => {
    expect(Object.keys(DMG_TRAP_ITEMS)).toHaveLength(8);
    expect(dmgTrapActorOf(item("dmgFallingNet000"))).toBe("Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgFallingNetTra");
    expect(dmgTrapActorOf(item("dmgFirecastingSt"))).toBe("Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgFireCastingSt");
    for ( const [i, a] of Object.entries(DMG_TRAP_ITEMS) ) expect(dmgTrapActorOf(item(i))).toBe(`Compendium.dnd-dungeon-masters-guide.actors.Actor.${a}`);
  });
  it("a hazard item, another DMG item, a copy in the world or on a sheet, another module: not a trap item", () => {
    for ( const uuid of [item("dmgPoisonousGas0"), item("dmgQuicksandPit0"), item("dmgAmuletOfProof"), "Item.dmgFallingNet000",
      "Actor.A.Item.dmgFallingNet000", "Compendium.other.equipment.Item.dmgFallingNet000", item("hasOwnProperty00"), null, undefined] ) {
      expect(dmgTrapActorOf(uuid)).toBeNull();
    }
  });
});

describe("a DMG trap actor known by its id (review, 6)", () => {
  it("the eight trap actors, and nothing else", () => {
    for ( const id of Object.values(DMG_TRAP_ITEMS) ) expect(isDmgTrapActor(`Compendium.dnd-dungeon-masters-guide.actors.Actor.${id}`)).toBe(true);
    expect(isDmgTrapActor("Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgWebs000000000")).toBe(false);
    expect(isDmgTrapActor("Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgCollapsingRoo")).toBe(false);
    expect(isDmgTrapActor("Compendium.other.actors.Actor.dmgCollapsingRoo")).toBe(false);
    expect(isDmgTrapActor(null)).toBe(false);
  });
});
