/** TRP-198 to TRP-200: decided on entry, played on arrival (core/arrival.mjs, runtime/arrival.mjs). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { squareAt, takenAway } from "../module/scripts/core/arrival.mjs";

installFakeFoundry();
const { onArrival } = await import("../module/scripts/runtime/arrival.mjs");

const grid = { size: 100, isGridless: false, getOffset: p => ({ i: Math.floor(p.y / 100), j: Math.floor(p.x / 100) }), getTopLeftPoint: o => ({ x: o.j * 100, y: o.i * 100 }) };
const settle = () => new Promise(r => setTimeout(r, 0));
const later = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

describe("the square of entry", () => {
  it.each([
    ["on its square", { x: 1200, y: 200, width: 1, height: 1 }, { x: 1200, y: 200 }],
    ["astride, mostly on the second", { x: 1160, y: 200, width: 1, height: 1 }, { x: 1200, y: 200 }],
    ["astride, mostly on the first", { x: 1140, y: 200, width: 1, height: 1 }, { x: 1100, y: 200 }],
    ["three squares wide stays centred", { x: 1010, y: 110, width: 3, height: 3 }, { x: 1000, y: 100 }]
  ])("%s", (_, at, square) => expect(squareAt(at, grid)).toEqual(square));
  it("no grid: where it is", () => expect(squareAt({ x: 1163, y: 207, width: 1, height: 1 }, { isGridless: true })).toEqual({ x: 1163, y: 207 }));
});

describe("moved again before arriving (TRP-200)", () => {
  const entry = { id: "a" }, gm = { isGM: true }, player = { isGM: false };
  it.each([
    ["still the same move", { id: "a", user: gm }, false],
    ["the rest of the same path", { id: "b", chain: ["a"], user: gm }, false],
    ["by a player", { id: "c", chain: [], user: player }, false],
    ["by a GM", { id: "c", chain: [], user: gm }, true],
    ["no move known", null, false]
  ])("%s", (_, current, away) => expect(takenAway(entry, current)).toBe(away));
});

describe("the arrival", () => {
  let token, drawn, finished, n = 0;
  const gm = { isSelf: true, isGM: true };
  const enter = (user=gm) => ({ data: { token, movement: token.movement }, user });
  beforeEach(() => {
    drawn = later(); finished = later();
    game.users.activeGM = gm;
    game.raceWithWindowHidden = p => p;
    foundry.utils.randomID = () => `placed${++n}`;
    const tokens = new Map();
    token = { id: "t", name: "Walker", parent: { grid, tokens }, _source: { x: 1160, y: 200, elevation: 0, level: "ground" }, stopMovement: vi.fn(),
      move: vi.fn(async to => Object.assign(token._source, to)) };
    token.movement = { id: `entry${n}`, chain: [], user: gm, finished: finished.promise, animation: { ended: drawn.promise },
      passed: { waypoints: [{ x: 1160, y: 200, elevation: 0, level: "ground", width: 1, height: 1 }] } };
    tokens.set("t", token);
  });

  it("stopped: nothing before it is drawn there and its move is over, then on its square, then the effect", async () => {
    const order = [];
    token.move.mockImplementation(async () => order.push("placed"));
    onArrival(enter(), { stops: true, play: () => order.push("played") });
    expect(token.stopMovement).toHaveBeenCalledOnce();
    await settle(); expect(order).toEqual([]);
    drawn.resolve(); await settle(); expect(order).toEqual([]);
    finished.resolve(false); await settle();
    expect(order).toEqual(["placed", "played"]);
    expect(token.move.mock.calls[0]).toEqual([{ x: 1200, y: 200, elevation: 0, level: "ground", action: "displace" }, { id: expect.any(String), animate: false }]);
  });
  it("not stopped (a hazard, a plate): played once drawn, whatever is left of the path; not put anywhere", async () => {
    const play = vi.fn();
    onArrival(enter(), { stops: false, play });
    await settle(); expect(play).not.toHaveBeenCalled();
    drawn.resolve(); await settle();
    expect(play).toHaveBeenCalledOnce();
    expect([token.stopMovement, token.move].map(f => f.mock.calls.length)).toEqual([0, 0]);
  });
  it("another client: the mover stops it, only the active GM plays", async () => {
    game.users.activeGM = { isSelf: false };
    const play = vi.fn();
    onArrival(enter({ isSelf: true }), { stops: true, play });
    drawn.resolve(); finished.resolve(false); await settle();
    expect([token.stopMovement.mock.calls.length, play.mock.calls.length]).toEqual([1, 0]);
  });
  it("two triggers entered at once: one arrival, both played after it", async () => {
    const played = [];
    onArrival(enter(), { stops: false, play: () => played.push("hazard") });
    onArrival(enter(), { stops: true, play: () => played.push("trap") });
    drawn.resolve(); finished.resolve(false); await settle();
    expect([token.move.mock.calls.length, played]).toEqual([1, ["hazard", "trap"]]);
  });
  it.each([
    ["a player moved it again: brought back, played", () => { token.movement = { id: "again", chain: [], user: { isGM: false } }; token._source.x = 300; }, 1],
    ["a GM moved it again: neither", () => { token.movement = { id: "again", chain: [], user: gm }; }, 0],
    ["it is gone: neither", () => token.parent.tokens.clear(), 0]
  ])("%s", async (_, change, times) => {
    const play = vi.fn(), failed = vi.spyOn(console, "error");
    onArrival(enter(), { stops: true, play });
    change(); drawn.resolve(); finished.resolve(false); await settle();
    expect([token.move.mock.calls.length, play.mock.calls.length, failed.mock.calls.length]).toEqual([times, times, 0]);
    if ( times ) expect(token.move.mock.calls[0][0].x).toBe(1200);
    failed.mockRestore();
  });
  it("being put on its square is not an entry", async () => {
    const play = vi.fn();
    token.move.mockImplementation(async (to, { id }) => onArrival({ data: { token, movement: { ...token.movement, id } }, user: gm }, { stops: true, play }));
    onArrival(enter(), { stops: true, play });
    drawn.resolve(); finished.resolve(false); await settle();
    expect(play).toHaveBeenCalledOnce();
  });
});
