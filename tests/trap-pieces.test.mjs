/**
 * TRP-121: the GM's view of the traps — one colour per piece, the state told by the line, and of a disarmed trap its trigger alone
 * (core/trap-draw.mjs `trapPiecesToDraw`, `pieceState`). The players' plan (`trapsToDraw`) keeps its own file, untouched.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { trapsToDraw, trapPiecesToDraw, pieceState, TRAP_PIECE_COLORS } from "../module/scripts/core/trap-draw.mjs";

const trigger = { id: "trigger" };
const origin = { id: "origin" };
const area = { id: "area" };
const state = (over={}) => ({ trigger, source: origin, effect: area, triggerKnown: false, sourceKnown: false, triggerConcealed: true,
  sourceConcealed: true, armed: true, disarmed: false, masked: false, ...over });
const spotted = { triggerKnown: true, sourceKnown: true, triggerConcealed: false, sourceConcealed: false };
const name = color => Object.keys(TRAP_PIECE_COLORS).find(k => TRAP_PIECE_COLORS[k] === color) ?? "none";
const drawn = (list, options) => trapPiecesToDraw(list, options)
  .map(d => `${d.place.id}:${d.role}:${d.state}:${d.style}${d.halo === null ? "" : `+${name(d.halo)}`}`);

describe("the colours are the trap window's", () => {
  it("trigger, origin and area read the same values as the style sheet", () => {
    const css = readFileSync(new URL("../module/styles/darsh-loot.css", import.meta.url), "utf8");
    const value = key => parseInt(css.match(new RegExp(`--dlo-section-${key}:\\s*#([0-9a-f]{6})`, "i"))[1], 16);
    expect(TRAP_PIECE_COLORS).toEqual({ trigger: value("trigger"), origin: value("source"), area: value("area") });
  });
  it("each piece carries the colour of its role", () => {
    for ( const d of trapPiecesToDraw([state(spotted)]) ) expect(d.color).toBe(TRAP_PIECE_COLORS[d.role]);
  });
});

describe("the state of a piece", () => {
  it("spotted: always; hidden: with the key only", () => {
    expect(pieceState({ known: true })).toBe("spotted");
    expect(pieceState({ concealed: true })).toBe(null);
    expect(pieceState({ concealed: true }, true)).toBe("hidden");
  });
  it("out of play: with the key only, whatever else it is", () => {
    expect(pieceState({ known: true, masked: true })).toBe(null);
    expect(pieceState({ known: true, masked: true }, true)).toBe("masked");
    expect(pieceState({ disarmed: true, masked: true })).toBe(null);
  });
  it("disarmed: always, without the key", () => {
    expect(pieceState({ disarmed: true })).toBe("disarmed");
    expect(pieceState({ disarmed: true, concealed: true }, true)).toBe("disarmed");
  });
});

describe("the same places as the players' outline, by piece", () => {
  it("a spotted trap: trigger, origin, and its area as a thin line", () => {
    expect(drawn([state(spotted)])).toEqual(["trigger:trigger:spotted:solid", "origin:origin:spotted:solid", "area:area:spotted:effect"]);
  });
  it("a hidden trap: nothing without the key; trigger and origin with it, no area (as today)", () => {
    expect(drawn([state()])).toEqual([]);
    expect(drawn([state()], { concealedToo: true })).toEqual(["trigger:trigger:hidden:solid", "origin:origin:hidden:solid"]);
  });
  it("out of play: nothing without the key; with it, marked out of play", () => {
    expect(drawn([state({ ...spotted, masked: true })])).toEqual([]);
    expect(drawn([state({ ...spotted, masked: true })], { concealedToo: true }))
      .toEqual(["trigger:trigger:masked:solid", "origin:origin:masked:solid", "area:area:masked:effect"]);
  });
  it("gone off and not rearmed: the area goes, the spotted pieces stay", () => {
    expect(drawn([state({ ...spotted, armed: false })])).toEqual(["trigger:trigger:spotted:solid", "origin:origin:spotted:solid"]);
  });
  it("where the players' plan draws something live, the GM's plan draws that place too", () => {
    const cases = [state(spotted), state({ triggerKnown: true, triggerConcealed: false }), state({ ...spotted, armed: false }), state()];
    for ( const one of cases ) {
      for ( const concealedToo of [false, true] ) {
        const players = trapsToDraw([one], { concealedToo }).map(d => d.place.id).sort();
        const gm = trapPiecesToDraw([one], { concealedToo }).map(d => d.place.id).sort();
        expect(gm).toEqual(players);
      }
    }
  });
});

describe("a disarmed trap: its trigger alone, always (owner, 2026-12-26)", () => {
  it("no origin, no area, with or without the key", () => {
    const one = state({ ...spotted, disarmed: true, triggerKnown: false, sourceKnown: false });
    expect(drawn([one])).toEqual(["trigger:trigger:disarmed:solid"]);
    expect(drawn([one], { concealedToo: true })).toEqual(["trigger:trigger:disarmed:solid"]);
  });
  it("never spotted before it was disarmed: the same", () => {
    expect(drawn([state({ disarmed: true })])).toEqual(["trigger:trigger:disarmed:solid"]);
  });
  it("a one-square trap, disarmed: the trigger place, no halo", () => {
    expect(drawn([state({ effect: trigger, source: null, disarmed: true })])).toEqual(["trigger:trigger:disarmed:solid"]);
  });
  it("a door (no trigger region), disarmed: nothing here — its stroke is drawn apart", () => {
    expect(drawn([state({ trigger: null, source: null, disarmed: true })])).toEqual([]);
  });
  it("out of play too: only with the key", () => {
    expect(drawn([state({ disarmed: true, masked: true })])).toEqual([]);
    expect(drawn([state({ disarmed: true, masked: true })], { concealedToo: true })).toEqual(["trigger:trigger:disarmed:solid"]);
  });
  it("its trigger is a live trap's area: the live piece wins, whatever the order", () => {
    const dead = state({ trigger: area, source: null, effect: null, disarmed: true });
    const liveOne = state(spotted);
    const wanted = ["trigger:trigger:spotted:solid", "origin:origin:spotted:solid", "area:area:spotted:effect"];
    expect(drawn([dead, liveOne])).toEqual(wanted);
    expect(drawn([liveOne, dead])).toEqual(wanted);
  });
});

describe("a place with two roles", () => {
  it("a one-square trap (trigger = area): the trigger, with the area as a halo — hidden or spotted", () => {
    const one = { effect: trigger, source: null };
    expect(drawn([state({ ...one, triggerKnown: true, triggerConcealed: false })])).toEqual(["trigger:trigger:spotted:solid+area"]);
    expect(drawn([state(one)], { concealedToo: true })).toEqual(["trigger:trigger:hidden:solid+area"]);
  });
  it("one trap's area is another's trigger: drawn once, as the trigger, with the area as a halo", () => {
    const first = state({ ...spotted, source: null });
    const second = state({ ...spotted, trigger: area, source: null, effect: null });
    expect(drawn([first, second])).toEqual(["trigger:trigger:spotted:solid", "area:trigger:spotted:solid+area"]);
    expect(drawn([second, first])).toEqual(["area:trigger:spotted:solid+area", "trigger:trigger:spotted:solid"]);
  });
  it("a hazard is one zone: its area, no halo", () => {
    expect(drawn([state({ hazard: true, effect: trigger, source: null, triggerKnown: true, triggerConcealed: false })]))
      .toEqual(["trigger:area:spotted:solid"]);
  });
});

describe("only what the client sees", () => {
  it("a place the caller says is not visible is left out", () => {
    expect(drawn([state(spotted)], { visible: place => place !== origin })).toEqual(["trigger:trigger:spotted:solid", "area:area:spotted:effect"]);
  });
});
