/**
 * Lot 3c (TRP-21, TRP-86): what the permanent trap outline draws, by state (core/trap-draw.mjs).
 */
import { describe, it, expect } from "vitest";
import { trapsToDraw, TRAP_DRAW_COLORS } from "../module/scripts/core/trap-draw.mjs";

const { trap: RED } = TRAP_DRAW_COLORS;
const trigger = { id: "trigger" };
const origin = { id: "origin" };
const area = { id: "area" };
const state = (over={}) => ({ trigger, source: origin, effect: area, triggerKnown: false, sourceKnown: false, triggerConcealed: true,
  sourceConcealed: true, armed: true, disarmed: false, masked: false, ...over });
const drawn = (list, options) => trapsToDraw(list, options).map(d => `${d.place.id}:${d.style}:${d.color === RED ? "red" : "mauve"}`);

describe("the effect area turns red", () => {
  it("nothing spotted: nothing for a player", () => {
    expect(drawn([state()])).toEqual([]);
  });
  it("the trigger spotted: the trigger solid and the area red (TRP-86: no longer waiting for the origin)", () => {
    expect(drawn([state({ triggerKnown: true, triggerConcealed: false })])).toEqual(["trigger:solid:red", "area:effect:red"]);
  });
  it("the origin spotted: the origin solid and the area red", () => {
    expect(drawn([state({ sourceKnown: true, sourceConcealed: false })])).toEqual(["origin:solid:red", "area:effect:red"]);
  });
  it("spotted but gone off and not rearmed: the area goes, the spotted trigger stays", () => {
    expect(drawn([state({ triggerKnown: true, triggerConcealed: false, armed: false })])).toEqual(["trigger:solid:red"]);
  });
  it("disarmed: nothing at all", () => {
    expect(drawn([state({ triggerKnown: true, sourceKnown: true, disarmed: true })], { concealedToo: true })).toEqual([]);
  });
  it("out of play: nothing for a player; the GM with the key still sees it", () => {
    const t = state({ triggerKnown: true, triggerConcealed: false, masked: true });
    expect(drawn([t])).toEqual([]);
    expect(drawn([t], { concealedToo: true })).toEqual(["trigger:solid:red", "origin:solid:mauve", "area:effect:red"]);
  });
});

describe("one place is drawn once", () => {
  it("a one-square trap (trigger = area): solid wins", () => {
    expect(drawn([state({ effect: trigger, triggerKnown: true, triggerConcealed: false })])).toEqual(["trigger:solid:red"]);
  });
  it("one trap's area is another's trigger: the trigger stays solid whatever the order", () => {
    const other = state({ trigger: area, source: null, effect: null, triggerKnown: true, triggerConcealed: false, sourceConcealed: false });
    const first = state({ triggerKnown: true, triggerConcealed: false });
    expect(drawn([first, other])).toEqual(["trigger:solid:red", "area:solid:red"]);
  });
  it("only what the client sees", () => {
    expect(drawn([state({ triggerKnown: true, triggerConcealed: false })], { visible: p => p !== area })).toEqual(["trigger:solid:red"]);
  });
  it("a door (no trigger region) with an area: the area alone", () => {
    expect(drawn([state({ trigger: null, source: null, triggerKnown: true, triggerConcealed: false })])).toEqual(["area:effect:red"]);
  });
});

describe("along what a region is drawn (owner, 2026-12-26: a player must see every square of the trigger)", () => {
  const shapes = (list, options) => trapsToDraw(list, options).map(d => `${d.place.id}:${d.shape}`);
  const found = { triggerKnown: true, triggerConcealed: false, sourceKnown: true, sourceConcealed: false };
  it("a trigger creatures walk on and the effect area keep their own shape; the origin takes its image's", () => {
    expect(shapes([state({ ...found, walkedOn: true })])).toEqual(["trigger:own", "origin:image", "area:own"]);
  });
  it("a trigger that is an object (a trapped chest, a lever) takes its image's outline", () => {
    expect(shapes([state({ ...found, walkedOn: false })])).toEqual(["trigger:image", "origin:image", "area:own"]);
  });
  it("still hidden, for the GM with the key: the same shapes", () => {
    expect(shapes([state({ walkedOn: true })], { concealedToo: true })).toEqual(["trigger:own", "origin:image"]);
  });
  it("a one-region trap or a hazard (trigger = area): its own shape", () => {
    expect(shapes([state({ effect: trigger, source: null, triggerKnown: true, triggerConcealed: false, walkedOn: true })])).toEqual(["trigger:own"]);
  });
});
