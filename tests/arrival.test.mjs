/** TRP-198 to TRP-200: decided on entry, played on arrival (core/arrival.mjs, runtime/arrival.mjs). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { takenAway } from "../module/scripts/core/arrival.mjs";

installFakeFoundry();
const { onArrival } = await import("../module/scripts/runtime/arrival.mjs");

const settle = () => new Promise(r => setTimeout(r, 0));
const later = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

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
  const zone = { id: "zone" }, other = { id: "other" };
  const gm = { isSelf: true, isGM: true };
  const enter = (user=gm, region=zone) => ({ data: { token, movement: token.movement }, user, region });
  beforeEach(() => {
    drawn = later(); finished = later();
    game.users.activeGM = gm;
    game.raceWithWindowHidden = p => p;
    foundry.utils.randomID = () => `placed${++n}`;
    const tokens = new Map();
    token = { id: "t", name: "Walker", parent: { tokens }, _source: { x: 1160, y: 200, elevation: 0, level: "ground" }, stopMovement: vi.fn(),
      move: vi.fn(async to => Object.assign(token._source, to)),
      getSnappedPosition: at => ({ x: Math.round(at.x / 100) * 100, y: Math.round(at.y / 100) * 100, elevation: 0 }) };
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
    token.move.mockImplementation(async (to, { id }) => { Object.assign(token._source, to); onArrival({ data: { token, movement: { ...token.movement, id } }, user: gm, region: zone }, { stops: true, play }); });
    onArrival(enter(), { stops: true, play });
    drawn.resolve(); finished.resolve(false); await settle();
    expect(play).toHaveBeenCalledOnce();
  });
  it("its square lies in another trigger: that one is entered, played once too", async () => {
    const played = [];
    token.move.mockImplementation(async (to, { id }) => {
      Object.assign(token._source, to);
      token.movement = { ...token.movement, id, passed: { waypoints: [{ ...token._source }] } };
      for ( const region of [zone, other] ) onArrival(enter(gm, region), { stops: true, play: () => played.push(region.id) });
    });
    onArrival(enter(), { stops: true, play: () => played.push("first") });
    drawn.resolve(); finished.resolve(false); await settle();
    expect(played).toEqual(["first", "other"]);
    expect(token.move).toHaveBeenCalledOnce();
  });
  it("two effects of one arrival are played one after the other; a failure does not hold the next", async () => {
    const order = [], first = later(), failed = vi.spyOn(console, "error").mockImplementation(() => {});
    onArrival(enter(), { stops: true, play: async () => { order.push("first"); await first.promise; throw new Error("broken"); } });
    onArrival(enter(gm, other), { stops: true, play: () => order.push("second") });
    drawn.resolve(); finished.resolve(false); await settle();
    expect(order).toEqual(["first"]);
    first.resolve(); await settle();
    expect(order).toEqual(["first", "second"]);
    failed.mockRestore();
  });
  it("the move to its square is refused: a warning, played all the same", async () => {
    const play = vi.fn(), warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    token.move.mockResolvedValue(false);
    onArrival(enter(), { stops: true, play });
    drawn.resolve(); finished.resolve(false); await settle();
    expect([play.mock.calls.length, warned.mock.calls.length]).toEqual([1, 1]);
    warned.mockRestore();
  });
  it("cancelled by a GM's move: the log says so", async () => {
    const play = vi.fn(), said = vi.spyOn(console, "log").mockImplementation(() => {});
    onArrival(enter(), { stops: true, play });
    token.movement = { id: "again", chain: [], user: gm };
    drawn.resolve(); finished.resolve(false); await settle();
    expect(said.mock.calls.flat().join(" ")).toContain("moved again by a GM");
    expect(play).not.toHaveBeenCalled();
    said.mockRestore();
  });
});
