/**
 * TRP-121, TRP-122: the GM's view of the traps — every piece, one colour per piece, the state told by the line, and of a disarmed trap its trigger alone
 * (core/trap-draw.mjs `trapPiecesToDraw`, `pieceState`). The players' plan (`trapsToDraw`) keeps its own file, untouched.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { trapsToDraw, trapPiecesToDraw, insetOrigins, insetPolygons, sameSquares, pieceState, pieceCss, TRAP_PIECE_COLORS, FORMER_AREA_COLORS } from "../module/scripts/core/trap-draw.mjs";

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

describe("the state of a piece: the GM sees everything, always (TRP-122)", () => {
  it("what the players see is spotted, what they do not is hidden", () => {
    expect(pieceState({ known: true })).toBe("spotted");
    expect(pieceState({})).toBe("hidden");
  });
  it("out of play wins over spotted and hidden", () => {
    expect(pieceState({ known: true, masked: true })).toBe("masked");
    expect(pieceState({ masked: true })).toBe("masked");
  });
  it("disarmed wins over everything", () => {
    expect(pieceState({ disarmed: true })).toBe("disarmed");
    expect(pieceState({ disarmed: true, masked: true, known: true })).toBe("disarmed");
  });
});

describe("every piece of every trap, with no key", () => {
  it("a spotted trap: trigger, origin, and its area as a thin full line", () => {
    expect(drawn([state(spotted)])).toEqual(["trigger:trigger:spotted:solid", "origin:origin:spotted:solid", "area:area:spotted:effect"]);
  });
  it("a hidden trap: its three pieces, dashed", () => {
    expect(drawn([state()])).toEqual(["trigger:trigger:hidden:solid", "origin:origin:hidden:solid", "area:area:hidden:effect"]);
  });
  it("only the trigger spotted: the origin stays dashed, the area is what the players see", () => {
    expect(drawn([state({ triggerKnown: true, triggerConcealed: false })]))
      .toEqual(["trigger:trigger:spotted:solid", "origin:origin:hidden:solid", "area:area:spotted:effect"]);
  });
  it("out of play: its three pieces, marked out of play", () => {
    expect(drawn([state({ ...spotted, masked: true })]))
      .toEqual(["trigger:trigger:masked:solid", "origin:origin:masked:solid", "area:area:masked:effect"]);
  });
  it("gone off and not rearmed: the players no longer see the area, the GM keeps it dashed", () => {
    expect(drawn([state({ ...spotted, armed: false })]))
      .toEqual(["trigger:trigger:spotted:solid", "origin:origin:spotted:solid", "area:area:hidden:effect"]);
  });
  it("a trap with no origin and no area of its own: its trigger alone", () => {
    expect(drawn([state({ source: null, effect: null })])).toEqual(["trigger:trigger:hidden:solid"]);
  });
  it("whatever the players' plan draws, the GM's plan draws too, as spotted", () => {
    const cases = [state(spotted), state({ triggerKnown: true, triggerConcealed: false }), state({ ...spotted, armed: false }), state()];
    for ( const one of cases ) {
      const gm = trapPiecesToDraw([one]);
      for ( const d of trapsToDraw([one]) ) expect(gm.find(g => g.place === d.place)?.state).toBe("spotted");
    }
  });
});

describe("a disarmed trap: its trigger alone, always (owner, 2026-12-26)", () => {
  it("no origin, no area", () => {
    const one = state({ ...spotted, disarmed: true, triggerKnown: false, sourceKnown: false });
    expect(drawn([one])).toEqual(["trigger:trigger:disarmed:solid"]);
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
  it("out of play too: still its trigger", () => {
    expect(drawn([state({ disarmed: true, masked: true })])).toEqual(["trigger:trigger:disarmed:solid"]);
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
    expect(drawn([state(one)])).toEqual(["trigger:trigger:hidden:solid+area"]);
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

describe("the trap whose window is open (TRP-123)", () => {
  it("shows its three pieces filled, whatever its state", () => {
    for ( const s of [spotted, {}, { masked: true }, { disarmed: true }] ) {
      expect(drawn([state({ ...s, edited: true })])).toEqual(["trigger:trigger:edit:solid", "origin:origin:edit:solid", "area:area:edit:solid"]);
    }
  });
  it("leaves the other traps as they are", () => {
    const other = { trigger: { id: "t2" }, source: null, effect: null, triggerKnown: false, armed: true };
    const out = trapPiecesToDraw([other, state({ edited: true })]);
    expect(out.map(p => p.state)).toEqual(["edit", "edit", "edit", "hidden"]);
  });
});

describe("an origin region on its trigger's squares is drawn a little inside (TRP-128)", () => {
  const square = [[0, 0, 100, 0, 100, 100, 0, 100]];
  const turned = [[100, 100, 0, 100, 0, 0, 100, 0]];   // the same corners, from another one
  const region = { id: "origin", documentName: "Region" };
  const pieces = (polygons, place=region) => [{ role: "trigger", place: trigger, polygons: square }, { role: "origin", place, polygons },
    { role: "area", place: area, polygons: square }];
  it("the same squares, whatever the order of the corners; elsewhere is not", () => {
    expect(sameSquares(square, turned)).toBe(true);
    expect(sameSquares(square, [[100, 0, 200, 0, 200, 100, 100, 100]])).toBe(false);
    expect(sameSquares([], [])).toBe(false);
  });
  it("only the origin is set in, on all sides", () => {
    const [t, o, a] = insetOrigins(pieces(square), 6);
    expect(o.polygons).toEqual([[6, 6, 94, 6, 94, 94, 6, 94]]);
    expect([t.polygons, a.polygons]).toEqual([square, square]);
  });
  it("an origin elsewhere, or that is a tile, keeps its line", () => {
    const away = [[300, 0, 400, 0, 400, 100, 300, 100]];
    expect(insetOrigins(pieces(away))[1].polygons).toEqual(away);
    expect(insetOrigins(pieces(square, { documentName: "Tile" }))[1].polygons).toEqual(square);
  });
  it("too small to be set in: left as it is", () => {
    const dot = [[0, 0, 10, 0, 10, 10, 0, 10]];
    expect(insetPolygons(dot, 6)).toBe(dot);
  });
});

describe("only what the client sees", () => {
  it("a place the caller says is not visible is left out", () => {
    expect(drawn([state(spotted)], { visible: place => place !== origin })).toEqual(["trigger:trigger:spotted:solid", "area:area:spotted:effect"]);
  });
});

describe("the colours of the regions the module makes (TRP-122)", () => {
  it("a piece colour as a Region document takes it", () => {
    expect(pieceCss("trigger")).toBe("#e0312b");
    expect(pieceCss("area")).toBe("#ff9f1c");
  });
  it("the two fuchsias, too close to the red, are former colours", () => {
    for ( const c of ["#f02fb0", "#ff5ee0"] ) expect(FORMER_AREA_COLORS).toContain(c);
  });
  it("the former effect area colours are not the new ones", () => {
    for ( const role of ["trigger", "origin", "area"] ) expect(FORMER_AREA_COLORS).not.toContain(pieceCss(role));
  });
});
