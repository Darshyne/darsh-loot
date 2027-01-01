/** TRP-208: the drawn shapes of the « Create a trap » window — what is offered, turned, lengthened, what the actor carries, and the small grid. */
import { describe, expect, it } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { setZone, shapesFor, startZones, trapWithZones, zonesGrid } from "../module/scripts/core/trap-creator-zones.mjs";
import { sayTrap, setCreatorValue, startCreator } from "../module/scripts/core/trap-creator.mjs";
import { carriedZones, pieceShapes } from "../module/scripts/core/trap-definition.mjs";

installFakeFoundry();
const after = (...gestures) => gestures.reduce((z, [field, value]) => setZone(z, field, value), startZones());
const shown = { trigger: true, hits: true };

describe("the shapes", () => {
  it("are the trap window's for each part, without the one drawn by hand; « a single tile » is for what sets it off", () => {
    const ids = part => shapesFor(part).map(l => l.id);
    expect(ids("trigger")).toEqual(["single", "tile", "area3", "area5", "cross", "ring", "pit", "line", "corridor", "cone"]);
    expect(ids("hits")).toEqual(["opener", "single", "area3", "area5", "cross", "ring", "pit", "line", "corridor", "cone"]);
  });
  it("one chosen starts at its usual length, unturned; chosen again, it keeps what it has", () => {
    const line = after(["hits", "line"], ["hitsTurn"], ["hitsLength", "8"]);
    expect(line.hits).toEqual({ id: "line", rotation: 1, length: 8 });
    expect(setZone(line, "hits", "line")).toBe(line);
    expect(setZone(line, "hits", "cone").hits).toEqual({ id: "cone", rotation: 0, length: 3 });
  });
  it("a turn goes round: four quarters, eight squares for the tile; a shape without a direction does not turn", () => {
    const turns = (part, id, n) => after([part, id], ...Array(n).fill([`${part}Turn`]))[part].rotation;
    expect([turns("hits", "cone", 3), turns("hits", "cone", 4), turns("trigger", "tile", 7), turns("trigger", "tile", 8), turns("hits", "ring", 1)]).toEqual([3, 0, 7, 0, 0]);
  });
  it("a length stays in its bounds; what is not offered changes nothing", () => {
    expect(after(["hits", "line"], ["hitsLength", "99"]).hits.length).toBe(12);
    const z = startZones();
    expect([setZone(z, "hits", "tile"), setZone(z, "trigger", "opener"), setZone(z, "trigger", "custom"), setZone(z, "triggerLength", "4")]).toEqual([z, z, z, z]);
    expect(setZone(z, "name", "Pit")).toBe(null);
  });
});

describe("what the actor carries", () => {
  it("nothing more for the ready-made shapes", () => {
    expect(trapWithZones({ enabled: true }, startZones())).toEqual({ enabled: true });
  });
  it("each zone as the drop reads it back and lays it; « its own squares » hit is a choice, not a zone", () => {
    const trap = trapWithZones({ enabled: true }, after(["trigger", "tile"], ["triggerTurn"], ["triggerTurn"], ["hits", "line"], ["hitsTurn"]));
    const { pieces } = carriedZones(trap);
    expect(pieces).toEqual([{ role: "trigger", layout: { id: "tile", rotation: 2, length: null } }, { role: "effect", layout: { id: "line", rotation: 1, length: 5 } }]);
    const grid = { anchor: { i: 4, j: 3 }, size: 100, gridType: 1 };
    expect(pieceShapes(pieces[0], { x: 300, y: 400, grid })).toMatchObject([{ x: 300, y: 500, width: 100, height: 100 }]);
    expect(pieceShapes(pieces[1], { x: 300, y: 400, grid })).toMatchObject([{ x: 300, y: 400, width: 100, height: 500 }]);
    expect(trapWithZones({}, after(["hits", "single"]))).toEqual({ effectOn: "cells" });
    for ( const part of ["trigger", "hits"] ) for ( const { id, rule } of shapesFor(part) ) {
      if ( rule === "region" ) expect(carriedZones(trapWithZones({}, after([part, id]))).pieces, `${part} ${id}`).toHaveLength(1);
    }
  });
});

describe("each shape, turned every way and at every length", () => {
  const grid = { anchor: { i: 0, j: 0 }, size: 100, gridType: 1 }, span = Array.from({ length: 29 }, (_, k) => k - 14);
  const holds = (s, x, y) => {
    if ( s.type === "rectangle" ) return (x > s.x) && (x < s.x + s.width) && (y > s.y) && (y < s.y + s.height);
    const [dx, dy] = [x - s.x, y - s.y], turn = (((Math.atan2(dy, dx) * 180 / Math.PI) - s.rotation + 900) % 360) - 180;
    return (Math.hypot(dx, dy) <= s.radius + 1e-6) && (Math.abs(turn) <= (s.angle / 2) + 1e-6);
  };
  const cases = ["trigger", "hits"].flatMap(part => shapesFor(part).filter(l => l.rule === "region").map(l => [part, l]));
  it.each(cases)("%s: what the scene is given is what the small grid shows", (part, { id, rotates, length }) => {
    const lengths = length ? Array.from({ length: length.max - length.min + 1 }, (_, k) => length.min + k) : [null];
    for ( const n of lengths ) for ( let turns = 0; turns < (rotates ? (id === "tile" ? 8 : 4) : 1); turns++ ) {
      const zones = after([part, id], ...(n ? [[`${part}Length`, String(n)]] : []), ...Array(turns).fill([`${part}Turn`]));
      const { pieces } = carriedZones(trapWithZones({}, zones)), small = zonesGrid(zones, shown), shapes = pieceShapes(pieces[0], { x: 0, y: 0, grid });
      const laid = span.flatMap(i => span.filter(j => shapes.some(s => holds(s, (j + 0.5) * 100, (i + 0.5) * 100))).map(j => `${i},${j}`));
      expect(laid.sort(), `${id} ${n} turned ${turns}`).toEqual(small[part].map(c => `${c.y - small.token},${c.x - small.token}`).sort());
    }
  });
});

describe("the small grid", () => {
  it("is three squares wide, the trap in the middle, until a zone needs more", () => {
    expect(zonesGrid(startZones(), shown)).toEqual({ side: 3, token: 1, lines: [1, 2], trigger: [{ x: 1, y: 1 }], hits: [] });
    const grid = zonesGrid(after(["hits", "line"]), shown);
    expect([grid.side, grid.token, grid.hits.at(-1)]).toEqual([9, 4, { x: 8, y: 4 }]);
  });
  it("only shows a zone once its screen was reached", () => {
    expect(zonesGrid(after(["trigger", "area5"], ["hits", "line"]), { trigger: true, hits: false })).toMatchObject({ side: 5, hits: [] });
    expect(zonesGrid(after(["hits", "line"]), { trigger: false, hits: false })).toMatchObject({ side: 3, trigger: [], hits: [] });
  });
});

it("the sentence says where one steps and who is hit", () => {
  const ids = { abilities: ["dex"], types: ["piercing"], conditions: [] };
  const say = (trigger, hits) => sayTrap(setCreatorValue(setCreatorValue(startCreator(), "trigger", trigger), "hits", hits), { seen: 2, ids }).slice(0, 2).map(p => [p.key, p.sure]);
  expect(say("single", "opener")).toEqual([["Say.trigger", true], ["Say.opener", false]]);
  expect(say("tile", "single")).toEqual([["Say.triggerTile", true], ["Say.hitsCells", false]]);
  expect(say("ring", "cone")).toEqual([["Say.triggerZone", true], ["Say.hitsZone", false]]);
});
