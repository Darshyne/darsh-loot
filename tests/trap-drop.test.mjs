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
