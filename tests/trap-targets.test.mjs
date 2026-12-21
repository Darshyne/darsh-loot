import { describe, it, expect, vi } from "vitest";

// The adapter's neighbours need Foundry at import time; only what the targets read is kept.
vi.mock("../module/scripts/adapter/trapped.mjs", () => ({ isTrapToken: t => t.trap === true }));
vi.mock("../module/scripts/adapter/engine.mjs", () => ({ engineObjectToken: t => t.object === true }));
import { aroundOpener } from "../module/scripts/core/trap-layouts.mjs";
import { openerTargets } from "../module/scripts/adapter/trap-targets.mjs";

const S = 100;
/** A creature of `n` × `n` squares on square (col, row). */
const at = (id, col, row, n=1, level) => ({ id, x: col * S, y: row * S, width: n * S, height: n * S, level });

describe("« the opener and their neighbours » (TRP-82)", () => {
  it("the eight squares around the opener, nothing further", () => {
    const ring = [];
    for ( let r = 4; r <= 6; r++ ) for ( let c = 4; c <= 6; c++ ) if ( (r !== 5) || (c !== 5) ) ring.push(at(`${c}-${r}`, c, r));
    const far = [at("far1", 3, 5), at("far2", 5, 7), at("far3", 7, 7)];
    const hit = aroundOpener(at("opener", 5, 5), [...ring, ...far], S);
    expect(hit[0]).toBe("opener");
    expect(hit.slice(1).sort()).toEqual(ring.map(b => b.id).sort());
  });

  it("a Large opener has twelve squares around it", () => {
    const others = [];
    for ( let r = 3; r <= 8; r++ ) for ( let c = 3; c <= 8; c++ ) {
      const under = (r >= 5) && (r <= 6) && (c >= 5) && (c <= 6);
      if ( !under ) others.push(at(`${c}-${r}`, c, r));
    }
    const hit = aroundOpener(at("opener", 5, 5, 2), others, S);
    expect(hit).toHaveLength(13);   // the opener and the 12 squares of the ring, not the 20 further out
  });

  it("a Large creature next to the opener is hit, one a square further is not", () => {
    expect(aroundOpener(at("opener", 5, 5), [at("ogre", 6, 6, 2)], S)).toEqual(["opener", "ogre"]);
    expect(aroundOpener(at("opener", 5, 5), [at("ogre", 7, 5, 2)], S)).toEqual(["opener"]);
  });
});

describe("targets of a trap without an effect area", () => {
  /** A token document as the adapter reads it. */
  const token = (id, col, row, level=null) => ({ id, _source: { x: col * S, y: row * S, width: 1, height: 1, level }, flags: {} });
  const scene = list => {
    const s = { grid: { size: S }, tokens: Object.assign(list, { get: id => list.find(t => t.id === id) }) };
    for ( const t of list ) t.parent = s;
    return s;
  };

  it("only the opener, by default (today's rule)", () => {
    const opener = token("a", 5, 5);
    scene([opener, token("b", 6, 5)]);
    expect(openerTargets({ trap: { effectMode: "opener" } }, opener)).toEqual([opener]);
    expect(openerTargets({ trap: {} }, opener)).toEqual([opener]);
  });

  it("the opener and their neighbours, on the opener's level only", () => {
    const opener = token("a", 5, 5, "ground");
    const next = token("b", 6, 5, "ground"), diagonal = token("c", 4, 4, "ground"), upstairs = token("d", 5, 6, "upper");
    const far = token("e", 8, 5, "ground"), spikes = Object.assign(token("f", 4, 5, "ground"), { trap: true });
    scene([opener, next, diagonal, upstairs, far, spikes]);
    const hit = openerTargets({ trap: { effectMode: "openerAround" } }, opener);
    expect(hit.map(t => t.id)).toEqual(["a", "b", "c"]);
  });

  it("on a hex grid, the grid's own adjacency: the hex below-right is a neighbour, the one two rows down is not", () => {
    // Odd-row offset hexes: each hex's six neighbours, from the core's own rule.
    const near = (a, b) => {
      const odd = a.i % 2 !== 0;
      const steps = odd ? [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]] : [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
      return steps.some(([di, dj]) => (a.i + di === b.i) && (a.j + dj === b.j));
    };
    const hexToken = (id, i, j) => ({ id, _source: { x: 0, y: 0, width: 1, height: 1, level: null }, flags: {},
      getOccupiedGridSpaceOffsets: () => [{ i, j }] });
    const opener = hexToken("a", 5, 5), next = hexToken("b", 6, 6), below = hexToken("c", 7, 5), far = hexToken("d", 6, 4);
    const list = [opener, next, below, far];
    const s = { grid: { size: S, isHexagonal: true, testAdjacency: near }, tokens: Object.assign(list, { get: id => list.find(t => t.id === id) }) };
    for ( const t of list ) t.parent = s;
    expect(openerTargets({ trap: { effectMode: "openerAround" } }, opener).map(t => t.id)).toEqual(["a", "b"]);
  });

  it("on a hex grid a flying neighbour counts, as on squares (the core's offsets carry a height)", () => {
    const near = (a, b) => (a.k === undefined) && (b.k === undefined) && (Math.abs(a.i - b.i) + Math.abs(a.j - b.j) === 1);
    const hexToken = (id, i, j, k) => ({ id, _source: { x: 0, y: 0, width: 1, height: 1, level: null }, flags: {},
      getOccupiedGridSpaceOffsets: () => [{ i, j, k }] });
    const opener = hexToken("a", 5, 5, 0), flyer = hexToken("b", 5, 6, 3);
    const list = [opener, flyer];
    const s = { grid: { size: S, isHexagonal: true, testAdjacency: near }, tokens: Object.assign(list, { get: id => list.find(t => t.id === id) }) };
    for ( const t of list ) t.parent = s;
    expect(openerTargets({ trap: { effectMode: "openerAround" } }, opener).map(t => t.id)).toEqual(["a", "b"]);
  });
});
