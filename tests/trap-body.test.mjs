/** TRP-153: the body of a destructible trap — values, writes, when it is a target, when it breaks. */
import { describe, expect, it } from "vitest";
import { attackableIn, bodyProblems, bodySystem, bodyWrites, brokenBy, damageOf, readBody } from "../module/scripts/core/trap-body.mjs";
import { TRAP_STATES } from "../module/scripts/core/trap-token-state.mjs";
import { emptySimple, mergeSimple, readSimple, setSimpleValue, simpleItem } from "../module/scripts/core/simple-trap.mjs";
import { fieldsFor, fromDraft, setDraftValue, toDraft } from "../module/scripts/core/trap-draft.mjs";
import { kindChanges } from "../module/scripts/core/trap-kind.mjs";
import { bornTrap } from "../module/scripts/core/trap-token.mjs";

const system = (ac=15, max=10, di=[], dr=[]) => ({ attributes: { ac: { value: ac }, hp: { value: max, max } }, traits: { di: { value: new Set(di) }, dr: { value: new Set(dr) } } });

describe("the values", () => {
  it("start at AC 15 and 10 HP; a sheet keeps its own", () => {
    expect(readBody()).toEqual({ ac: "15", hp: "10", di: [], dr: [] });
    expect(readBody(system(17, 27, ["poison", "fire"]))).toEqual({ ac: "17", hp: "27", di: ["fire", "poison"], dr: [] });
    expect(bodySystem({ ...emptySimple(), hp: "4" })).toEqual({ attributes: { ac: { override: 15 }, hp: { max: 4, value: 4 } }, traits: { di: { value: [] }, dr: { value: [] } } });
  });
  it("refuse what is no whole number, zero included", () => {
    expect(bodyProblems({ ac: "15", hp: "10" })).toEqual({});
    for ( const bad of ["", "0", "-3", "1.5", "2d6", "10000"] ) expect(bodyProblems({ ac: "15", hp: bad })).toEqual({ hp: "hp" });
    expect(bodyProblems({ ac: "100", hp: "10" })).toEqual({ ac: "ac" });
  });
  it("write only what changed; damage taken stays taken", () => {
    const was = readBody(system());
    expect(bodyWrites(was, was, 10)).toEqual({});
    expect(bodyWrites(was, { ...was, ac: "18" }, 4)).toEqual({ "system.attributes.ac.override": 18 });
    expect(bodyWrites(was, { ...was, hp: "20" }, 10)).toEqual({ "system.attributes.hp.max": 20, "system.attributes.hp.value": 20 });
    expect(bodyWrites(was, { ...was, hp: "20" }, 4)["system.attributes.hp.value"]).toBe(4);
    expect(bodyWrites(was, { ...was, hp: "3" }, 4)["system.attributes.hp.value"]).toBe(3);
    expect(bodyWrites(was, { ...was, di: ["fire"] }, 10)).toEqual({ "system.traits.di.value": ["fire"] });
  });
});

describe("the simple form", () => {
  const values = { ...emptySimple(), kind: "damage", formula: "1d6", type: "fire" };
  const given = { name: "x", img: "x.svg", activity: "a".repeat(16), effect: "e".repeat(16), condition: null };
  it("reads the body with the rest, and sets a list", () => {
    expect(readSimple("x", [{ _id: "i", ...simpleItem(values, given) }], system(12, 5)).values).toMatchObject({ ac: "12", hp: "5" });
    expect(setSimpleValue(values, "dr", ["fire", "cold"]).dr).toEqual(["cold", "fire"]);
  });
  it("« every trap of this kind »: only the field changed, even with another kind of effect", () => {
    const other = { ...values, hp: "30", ac: "9" };
    expect(mergeSimple(other, values, { ...values, ac: "18" })).toMatchObject({ ac: "18", hp: "30" });
    expect(mergeSimple(other, values, { ...values, kind: "save", ability: "dex", dc: "12", hp: "40" })).toMatchObject({ kind: "save", ac: "9", hp: "40" });
  });
});

describe("the box", () => {
  it("a trap token's and its kind's only, off by default, kept by a drop", () => {
    for ( const kind of ["token", "prototype"] ) expect(fieldsFor(kind)).toContain("destructible");
    for ( const kind of ["zone", "container", "door"] ) expect(fieldsFor(kind)).not.toContain("destructible");
    expect(toDraft("token", {}).destructible).toBe(false);
    expect(bornTrap({ destructible: true }).destructible).toBe(true);
    const path = "flags.darsh-loot.trap.destructible";
    expect(fromDraft("token", setDraftValue(toDraft("token", { effectOn: "cells" }), "destructible", true))[path]).toBe(true);
    expect(kindChanges({ [path]: true })).toEqual({ destructible: true });
  });
});

describe("in play", () => {
  it("a target when ticked, seen, and still there: spotted or gone off — hidden, never", () => {
    const states = trap => TRAP_STATES.map(s => s.id).filter(id => attackableIn(trap, id));
    expect(states({ destructible: true })).toEqual(["spotted", "sprung"]);
    expect(states({ destructible: false })).toEqual([]);
    expect(states({ destructible: true, noImage: true })).toEqual([]);
  });
  it("breaks at 0 HP, once, when ticked", () => {
    expect(brokenBy({ destructible: true }, 0)).toBe(true);
    expect(brokenBy({ destructible: true }, 1)).toBe(false);
    expect(brokenBy({ destructible: true, destroyed: true }, 0)).toBe(false);
    expect(brokenBy({ destructible: false }, 0)).toBe(false);
  });
  it("damaged: what it has left, from the first Hit Point lost until it is destroyed (TRP-181)", () => {
    const hp = value => ({ value, max: 10 }), marked = { destructible: true };
    expect([10, 9, 1].map(v => damageOf(marked, hp(v)))).toEqual([null, hp(9), hp(1)]);
    expect(damageOf({ ...marked, destroyed: true }, hp(0))).toBe(null);
    expect(damageOf({ destructible: false }, hp(4))).toBe(null);
    expect(damageOf(marked, undefined)).toBe(null);
  });
});
