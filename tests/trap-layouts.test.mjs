import { describe, it, expect } from "vitest";
import {
  CONE_ANGLE, layoutsFor, clampLength, normalizeRotation, coneCells, layoutCells, cellsToRects, layoutShapes, hexRing,
  gridKind, layoutRule, layoutThumb, rotationsFor, doorRotations, doorAnchorPoint, sameShapes, footprintOf, regionShared
} from "../module/scripts/core/trap-layouts.mjs";

const SQUARE = 1, HEX = 2, GRIDLESS = 0;
const ZONE_IDS = ["single", "area3", "area5", "cross", "ring", "pit", "line", "corridor", "cone", "custom"];
const key = c => `${c.i},${c.j}`;
const keys = cells => cells.map(key).sort();

/** Widths of a cone, row by row along its axis (pointing east from 0,0). */
function coneWidths(n) {
  const cells = coneCells(n);
  return Array.from({ length: n }, (_, d) => cells.filter(([, x]) => x === d + 1).length);
}

/** The squares a set of rectangles (in pixels) covers, for a grid of `size`. */
function rectCells(shapes, size) {
  const out = [];
  for ( const s of shapes ) {
    for ( let y = s.y; y < s.y + s.height; y += size ) for ( let x = s.x; x < s.x + s.width; x += size ) {
      out.push({ i: y / size, j: x / size });
    }
  }
  return out;
}

describe("layouts offered", () => {
  it("zone, token and hazard: the ten layouts of TRP-77, in order", () => {
    for ( const carrier of ["zone", "token", "hazard"] ) {
      expect(layoutsFor(carrier, SQUARE).map(l => l.id)).toEqual(ZONE_IDS);
    }
  });

  it("container: no « square alone » (TRP-78)", () => {
    const ids = layoutsFor("container", SQUARE).map(l => l.id);
    expect(ids).toEqual(["opener", "openerAround", "front", "frontCone", "around3", "around5", "custom"]);
    expect(ids).not.toContain("single");
  });

  it("door: the same plus « both sides »", () => {
    const ids = layoutsFor("door", SQUARE).map(l => l.id);
    expect(ids).toEqual(["opener", "openerAround", "front", "frontCone", "sides", "around3", "around5", "custom"]);
  });

  it("rotation and length flags", () => {
    const byId = Object.fromEntries(layoutsFor("door", SQUARE).concat(layoutsFor("zone", SQUARE)).map(l => [l.id, l]));
    for ( const id of ["line", "corridor", "cone", "front", "frontCone", "sides"] ) expect(byId[id].rotates).toBe(true);
    for ( const id of ["single", "area3", "ring", "pit", "around3", "opener"] ) expect(byId[id].rotates).toBe(false);
    expect(byId.line.length).toEqual({ min: 2, max: 12, default: 5 });
    expect(byId.corridor.length).toEqual({ min: 1, max: 12, default: 2 });
    expect(byId.cone.length).toEqual({ min: 2, max: 12, default: 3 });
    expect(byId.front.length).toEqual({ min: 1, max: 12, default: 3 });
    expect(byId.frontCone.length).toEqual({ min: 2, max: 12, default: 3 });
    expect(byId.sides.length).toBeNull();
  });

  it("hex grid: square alone, 1 around, 2 around and other (decision 6)", () => {
    expect(layoutsFor("zone", HEX).map(l => l.id)).toEqual(["single", "area3", "area5", "custom"]);
    expect(layoutsFor("container", HEX).map(l => l.id)).toEqual(["opener", "around3", "around5", "custom"]);
    for ( const t of [2, 3, 4, 5] ) expect(gridKind(t)).toBe("hex");
  });

  it("gridless: only other shape (and « only the opener » for a container or a door)", () => {
    expect(layoutsFor("zone", GRIDLESS).map(l => l.id)).toEqual(["custom"]);
    expect(layoutsFor("door", GRIDLESS).map(l => l.id)).toEqual(["opener", "custom"]);
  });

  it("what each layout does when the trap goes off", () => {
    expect(layoutRule("opener")).toBe("opener");
    expect(layoutRule("openerAround")).toBe("openerAround");
    expect(layoutRule("custom")).toBe("custom");
    expect(layoutRule("cone")).toBe("region");
  });
});

describe("lengths and rotation", () => {
  it("lengths are bounded to 1-12 or 2-12 (TRP-80)", () => {
    expect(clampLength("line", 1)).toBe(2);
    expect(clampLength("line", 40)).toBe(12);
    expect(clampLength("corridor", 0)).toBe(1);
    expect(clampLength("front", 1)).toBe(1);
    expect(clampLength("frontCone", 1)).toBe(2);
    expect(clampLength("cone", "7")).toBe(7);
    expect(clampLength("cone", undefined)).toBe(3);
    expect(clampLength("area3", 4)).toBeNull();
  });

  it("rotation counts quarter turns", () => {
    expect([-1, 0, 4, 5, "2", null].map(normalizeRotation)).toEqual([3, 0, 0, 1, 2, 0]);
  });

  it("a line counts the trigger's square and runs east, then south, west, north", () => {
    const at = r => keys(layoutCells("line", { rotation: r, length: 3 }).hit);
    expect(at(0)).toEqual(keys([{ i: 0, j: 0 }, { i: 0, j: 1 }, { i: 0, j: 2 }]));
    expect(at(1)).toEqual(keys([{ i: 0, j: 0 }, { i: 1, j: 0 }, { i: 2, j: 0 }]));
    expect(at(2)).toEqual(keys([{ i: 0, j: 0 }, { i: 0, j: -1 }, { i: 0, j: -2 }]));
    expect(at(3)).toEqual(keys([{ i: 0, j: 0 }, { i: -1, j: 0 }, { i: -2, j: 0 }]));
    expect(layoutCells("line", { length: 12 }).hit).toHaveLength(12);
  });

  it("a corridor counts each side", () => {
    expect(layoutCells("corridor", { length: 2 }).hit).toHaveLength(5);
    expect(layoutCells("corridor", { length: 12 }).hit).toHaveLength(25);
  });

  it("every layout keeps its size through four rotations, and four turns come back", () => {
    for ( const carrier of ["zone", "door"] ) {
      for ( const { id } of layoutsFor(carrier, SQUARE) ) {
        const cells = [0, 1, 2, 3, 4].map(rotation => layoutCells(id, { carrier, rotation }, { i: 5, j: 7 }));
        if ( id === "custom" ) { expect(cells[0]).toBeNull(); continue; }
        for ( const c of cells ) expect(c.hit).toHaveLength(cells[0].hit.length);
        expect(keys(cells[4].hit)).toEqual(keys(cells[0].hit));
        expect(new Set(cells[0].hit.map(key)).size).toBe(cells[0].hit.length);
      }
    }
  });

  it("the anchor moves every square", () => {
    expect(layoutCells("area3", {}, { i: 10, j: 20 }).hit).toContainEqual({ i: 9, j: 19 });
    expect(layoutCells("area3", {}, { i: 10, j: 20 }).trigger).toEqual([{ i: 10, j: 20 }]);
  });
});

describe("zone layouts", () => {
  it("sizes", () => {
    const n = id => layoutCells(id).hit.length;
    expect([n("single"), n("area3"), n("area5"), n("cross"), n("ring"), n("pit")]).toEqual([1, 9, 25, 5, 8, 4]);
  });

  it("« around, not on it » leaves the trigger's square", () => {
    expect(keys(layoutCells("ring").hit)).not.toContain("0,0");
  });
});

describe("dnd5e cone (TRP-81)", () => {
  it("3 squares: widths 1, 1, 3", () => expect(coneWidths(3)).toEqual([1, 1, 3]));
  it("6 squares: widths 1, 1, 3, 3, 5, 5", () => expect(coneWidths(6)).toEqual([1, 1, 3, 3, 5, 5]));

  it("the origin is never hit", () => {
    for ( let r = 0; r < 4; r++ ) expect(keys(layoutCells("cone", { rotation: r, length: 6 }).hit)).not.toContain("0,0");
  });

  it("a rotated cone points south", () => {
    const hit = layoutCells("cone", { rotation: 1, length: 3 }).hit;
    expect(hit.every(c => c.i > 0)).toBe(true);
    expect(hit.filter(c => c.i === 3)).toHaveLength(3);
  });

  it("the shape is one core cone: tip on the origin's edge, length as radius, dnd5e's angle", () => {
    const [cone] = layoutShapes("cone", { length: 3 }, { anchor: { i: 2, j: 4 }, size: 100 });
    expect(cone).toEqual({
      type: "cone", hole: false, x: 500, y: 250, radius: 300, angle: CONE_ANGLE, rotation: 0, curvature: "round", gridBased: false
    });
    const [south] = layoutShapes("cone", { length: 3, rotation: 1 }, { anchor: { i: 2, j: 4 }, size: 100, angle: 60 });
    expect([south.x, south.y, south.rotation, south.angle]).toEqual([450, 300, 90, 60]);
  });

  it("each square the thumbnail marks has its centre inside the core cone", () => {
    const size = 100, anchor = { i: 0, j: 0 };
    for ( const rotation of [0, 1, 2, 3] ) {
      const [s] = layoutShapes("cone", { length: 6, rotation }, { anchor, size });
      for ( const c of layoutCells("cone", { length: 6, rotation }, anchor).hit ) {
        const dx = ((c.j + 0.5) * size) - s.x, dy = ((c.i + 0.5) * size) - s.y;
        const off = Math.abs((((Math.atan2(dy, dx) * 180 / Math.PI) - s.rotation + 540) % 360) - 180);
        expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(s.radius);
        expect(off).toBeLessThanOrEqual(s.angle / 2);
      }
    }
  });
});

describe("container and door layouts", () => {
  it("the opener stands south of the object, and turns with it", () => {
    expect(layoutCells("front", { carrier: "container" }).opener).toEqual({ i: 1, j: 0 });
    expect(layoutCells("front", { carrier: "container", rotation: 1 }).opener).toEqual({ i: 0, j: -1 });
  });

  it("only the opener; the opener and their neighbours (8 squares, the object's not hit)", () => {
    expect(layoutCells("opener", { carrier: "container" }).hit).toEqual([{ i: 1, j: 0 }]);
    const around = keys(layoutCells("openerAround", { carrier: "container" }).hit);
    expect(around).toHaveLength(8);
    expect(around).toContain("1,0");
    expect(around).not.toContain("0,0");
  });

  it("a line in front counts the opener's square", () => {
    const hit = keys(layoutCells("front", { carrier: "door", length: 3 }).hit);
    expect(hit).toEqual(keys([{ i: 1, j: 0 }, { i: 2, j: 0 }, { i: 3, j: 0 }]));
  });

  it("a cone in front starts on the opener's square", () => {
    const hit = layoutCells("frontCone", { carrier: "container", length: 3 }).hit;
    expect(hit).toContainEqual({ i: 1, j: 0 });
    expect(keys(hit)).not.toContain("0,0");
    expect(hit.filter(c => c.i === 3)).toHaveLength(3);
    const [s] = layoutShapes("frontCone", { carrier: "container", length: 3 }, { anchor: { i: 0, j: 0 }, size: 100 });
    expect([s.x, s.y, s.rotation, s.radius]).toEqual([50, 100, 90, 300]);
  });

  it("both sides of the door", () => {
    expect(keys(layoutCells("sides", { carrier: "door" }).hit)).toEqual(["-1,0", "1,0"]);
  });

  it("around the object leaves its own square", () => {
    expect(layoutCells("around3", { carrier: "container" }).hit).toHaveLength(8);
    expect(layoutCells("around5", { carrier: "container" }).hit).toHaveLength(24);
  });
});

describe("core region shapes", () => {
  it("rectangles: as few as possible, covering exactly the squares hit", () => {
    const counts = { single: 1, area3: 1, area5: 1, cross: 3, ring: 4, pit: 1, line: 1, corridor: 1 };
    for ( const [id, count] of Object.entries(counts) ) {
      for ( const rotation of [0, 1, 2, 3] ) {
        const anchor = { i: 4, j: 6 };
        const shapes = layoutShapes(id, { rotation }, { anchor, size: 50 });
        expect(shapes).toHaveLength(count);
        expect(keys(rectCells(shapes, 50))).toEqual(keys(layoutCells(id, { rotation }, anchor).hit));
      }
    }
  });

  it("every rectangle is a valid core rectangle", () => {
    for ( const { id } of layoutsFor("door", SQUARE) ) {
      for ( const s of layoutShapes(id, { carrier: "door" }, { anchor: { i: 3, j: 3 }, size: 100 }) ?? [] ) {
        if ( s.type !== "rectangle" ) continue;
        expect(Object.keys(s).sort()).toEqual(
          ["anchorX", "anchorY", "gridBased", "height", "hole", "rotation", "type", "width", "x", "y"]);
        expect(s.width).toBeGreaterThan(0);
        expect(s.height).toBeGreaterThan(0);
      }
    }
  });

  it("opener rules write no region; « other shape » writes nothing; a layout the grid lacks is refused", () => {
    expect(layoutShapes("opener", { carrier: "container" }, { anchor: { i: 0, j: 0 }, size: 100 })).toEqual([]);
    expect(layoutShapes("openerAround", { carrier: "door" }, { anchor: { i: 0, j: 0 }, size: 100 })).toEqual([]);
    expect(layoutShapes("custom", {}, { anchor: { i: 0, j: 0 }, size: 100 })).toBeNull();
    expect(layoutShapes("single", { carrier: "container" }, { anchor: { i: 0, j: 0 }, size: 100 })).toBeNull();
    expect(layoutShapes("cone", {}, { anchor: { i: 0, j: 0 }, size: 100, gridType: HEX })).toBeNull();
    expect(layoutShapes("area3", {}, { anchor: { i: 0, j: 0 }, size: 100, gridType: GRIDLESS })).toBeNull();
  });

  it("cellsToRects covers an L with two rectangles", () => {
    const cells = [{ i: 0, j: 0 }, { i: 1, j: 0 }, { i: 1, j: 1 }];
    expect(cellsToRects(cells)).toHaveLength(2);
  });
});

describe("hex grid", () => {
  /** Axial converters of a flat test grid: offset i = r, j = q. */
  const hex = { offsetToCube: ({ i, j }) => ({ q: j, r: i, s: -i - j }), cubeToOffset: ({ q, r }) => ({ i: r, j: q }) };

  it("1 and 2 hexes around: 7 and 19 hexes; around a container: 6 and 18, its own hex left", () => {
    expect(hexRing(1)).toHaveLength(7);
    expect(hexRing(2)).toHaveLength(19);
    const grid = { anchor: { i: 3, j: 3 }, size: 100, gridType: HEX, hex };
    const [zone] = layoutShapes("area3", {}, grid);
    expect(zone.type).toBe("grid");
    expect(zone.offsets).toHaveLength(7);
    expect(zone.offsets).toContainEqual({ i: 3, j: 3 });
    const [chest] = layoutShapes("around5", { carrier: "container" }, grid);
    expect(chest.offsets).toHaveLength(18);
    expect(chest.offsets).not.toContainEqual({ i: 3, j: 3 });
    expect(layoutShapes("single", {}, grid)[0].offsets).toEqual([{ i: 3, j: 3 }]);
  });

  it("no converters: nothing written", () => {
    expect(layoutShapes("area3", {}, { anchor: { i: 0, j: 0 }, size: 100, gridType: HEX })).toBeNull();
  });
});

describe("« a single tile », beside a trap token (TRP-192)", () => {
  const at = (rotation, anchor) => { const { i, j } = layoutCells("tile", { carrier: "trapToken", rotation }, anchor).hit[0]; return [i - anchor.i, j - anchor.j]; };
  it("clockwise around a 1 × 1 token from its right: eight squares, corners included, never its own", () => {
    const anchor = { i: 4, j: 4 };
    expect(rotationsFor("tile", [0, 1, 2, 3], anchor).map(r => at(r, anchor))).toEqual([[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]]);
    expect(at(8, anchor)).toEqual([0, 1]);
  });
  it("around a larger token: every square of its edge once, each beside the one before", () => {
    const anchor = { i: 2, j: 3, rows: 2, cols: 3 }, ring = rotationsFor("tile", [0], anchor).map(r => at(r, anchor));
    expect([ring.length, new Set(ring.map(String)).size]).toEqual([14, 14]);
    expect(ring.every(([i, j]) => (i === -1) || (i === 2) || (j === -1) || (j === 3))).toBe(true);
    expect(ring.every(([i, j], k) => { const [a, b] = ring[(k + 1) % 14]; return (Math.abs(a - i) + Math.abs(b - j)) === 1; })).toBe(true);
  });
  it("one square region, for a trap token only; the thumbnail keeps the token in its middle", () => {
    expect(layoutShapes("tile", { carrier: "trapToken", rotation: 2 }, { anchor: { i: 4, j: 4 }, size: 100 })).toMatchObject([{ type: "rectangle", x: 400, y: 500, width: 100, height: 100 }]);
    expect(layoutShapes("tile", { carrier: "zone" }, { anchor: { i: 4, j: 4 }, size: 100 })).toBeNull();
    for ( const rotation of [0, 3, 5] ) expect(layoutThumb("tile", { carrier: "trapToken", rotation }).cells[4]).toBe("trig");
    expect(rotationsFor("line", [0, 2], {})).toEqual([0, 2]);
  });
});

describe("window helpers", () => {
  it("a thumbnail is at least 3 × 3, marks the trigger, the object and the opener", () => {
    expect(layoutThumb("single")).toEqual({ cols: 3, cells: ["", "", "", "", "on trig", "", "", "", ""] });
    const ring = layoutThumb("ring");
    expect(ring.cells[4]).toBe("trig");
    const chest = layoutThumb("openerAround", { carrier: "container" });
    expect(chest.cells.filter(c => c.includes("obj"))).toHaveLength(1);
    expect(chest.cells.filter(c => c === "on opener")).toHaveLength(1);
    expect(layoutThumb("line", { length: 12 }).cols).toBe(12);
    expect(layoutThumb("custom")).toBeNull();
  });

  it("a door turns across its wall only", () => {
    expect(doorRotations([0, 100, 100, 100])).toEqual([0, 2]);
    expect(doorRotations([100, 0, 100, 100])).toEqual([1, 3]);
  });

  it("a door's object square is on the side away from the opener", () => {
    expect(doorAnchorPoint([0, 100, 100, 100], 0, 100)).toEqual({ x: 50, y: 75 });    // opener south: the square above
    expect(doorAnchorPoint([0, 100, 100, 100], 2, 100)).toEqual({ x: 50, y: 125 });   // opener north: the square below
    expect(doorAnchorPoint([100, 0, 100, 100], 1, 100)).toEqual({ x: 125, y: 50 });   // opener west: the square east
  });

  it("shapes still match the layout they were made with, to the pixel", () => {
    const grid = { anchor: { i: 2, j: 2 }, size: 100 };
    const a = layoutShapes("cross", {}, grid);
    expect(sameShapes(a, a.map(s => ({ ...s, x: s.x + 0.2 })))).toBe(true);
    expect(sameShapes(a, layoutShapes("area3", {}, grid))).toBe(false);
  });
});

describe("footprints of several squares (review of lot 4b, point 2)", () => {
  const box = cells => {
    const is = cells.map(c => c.i), js = cells.map(c => c.j);
    return [Math.min(...is), Math.min(...js), Math.max(...is), Math.max(...js)];
  };

  it("a 2 × 2 trigger: the area grows from all of it, centred", () => {
    const anchor = { i: 4, j: 6, rows: 2, cols: 2 };
    expect(layoutCells("single", {}, anchor).hit).toHaveLength(4);
    expect(box(layoutCells("area3", {}, anchor).hit)).toEqual([3, 5, 6, 8]);
    expect(box(layoutCells("area5", {}, anchor).hit)).toEqual([2, 4, 7, 9]);
    const ring = keys(layoutCells("ring", {}, anchor).hit);
    expect(ring).toHaveLength(12);
    expect(ring).not.toContain("4,6");
    expect(layoutCells("cross", {}, anchor).hit).toHaveLength(12);
    expect(layoutCells("area3", {}, anchor).trigger).toHaveLength(4);
  });

  it("a 2 × 2 trigger: a line keeps its length from the trigger's edge, in every direction", () => {
    const anchor = { i: 4, j: 6, rows: 2, cols: 2 };
    expect(keys(layoutCells("line", { length: 3 }, anchor).hit)).toEqual(["4,7", "4,8", "4,9"]);
    for ( const rotation of [0, 1, 2, 3] ) expect(layoutCells("line", { rotation, length: 3 }, anchor).hit).toHaveLength(3);
    expect(keys(layoutCells("line", { rotation: 2, length: 3 }, anchor).hit)).toEqual(["5,4", "5,5", "5,6"]);
  });

  it("a 2 × 2 trigger: the cone's tip is the middle of its east edge, every square hit is inside", () => {
    const anchor = { i: 4, j: 6, rows: 2, cols: 2 }, size = 100;
    const [s] = layoutShapes("cone", { length: 4 }, { anchor, size });
    expect([s.x, s.y, s.rotation]).toEqual([800, 500, 0]);
    for ( const rotation of [0, 1, 2, 3] ) {
      const [c] = layoutShapes("cone", { length: 4, rotation }, { anchor, size });
      const hit = layoutCells("cone", { length: 4, rotation }, anchor).hit;
      expect(hit.length).toBeGreaterThan(0);
      for ( const q of hit ) {
        const dx = ((q.j + 0.5) * size) - c.x, dy = ((q.i + 0.5) * size) - c.y;
        expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(c.radius);
        expect(Math.abs((((Math.atan2(dy, dx) * 180 / Math.PI) - c.rotation + 540) % 360) - 180)).toBeLessThanOrEqual(c.angle / 2);
      }
      expect(keys(hit).some(k => ["4,6", "4,7", "5,6", "5,7"].includes(k))).toBe(false);
    }
  });

  it("a Large trap token (2 × 2): « 1 square around » is 4 × 4, one rectangle", () => {
    const shapes = layoutShapes("area3", { carrier: "token" }, { anchor: { i: 0, j: 0, rows: 2, cols: 2 }, size: 100 });
    expect(shapes).toEqual([expect.objectContaining({ x: -100, y: -100, width: 400, height: 400 })]);
  });

  it("a 2 × 1 chest: around it, its two squares left out; the opener on one of the two middle squares of its long side", () => {
    const anchor = { i: 3, j: 3, rows: 1, cols: 2 };
    const around = layoutCells("around3", { carrier: "container" }, anchor);
    expect(around.hit).toHaveLength(10);
    expect(keys(around.hit)).not.toContain("3,3");
    expect(keys(around.hit)).not.toContain("3,4");
    expect(around.object).toHaveLength(2);
    expect(layoutCells("opener", { carrier: "container" }, anchor).opener).toEqual({ i: 4, j: 4 });
    expect(keys(layoutCells("front", { carrier: "container", length: 2 }, anchor).hit)).toEqual(["4,4", "5,4"]);
    const around5 = layoutCells("around5", { carrier: "container" }, anchor).hit;
    expect(around5).toHaveLength((5 * 6) - 2);
  });

  it("a 1 × 1 footprint changes nothing", () => {
    for ( const id of ["area3", "line", "cone", "cross"] ) {
      expect(layoutCells(id, { rotation: 1 }, { i: 2, j: 2, rows: 1, cols: 1 })).toEqual(layoutCells(id, { rotation: 1 }, { i: 2, j: 2 }));
    }
  });
});

describe("second review of lot 4b", () => {
  it("a footprint's corner is the square it stands in (floor): a Tiny token at 2.5 squares is in column 2", () => {
    expect(footprintOf({ i: 1.5, j: 2.5, rows: 0.5, cols: 0.5 })).toEqual({ i: 1, j: 2, rows: 1, cols: 1 });
    expect(footprintOf({ i: 2.9999999, j: 3 })).toEqual({ i: 3, j: 3, rows: 1, cols: 1 });
  });

  it("a region is shared only by this module's own users, never by a core or third-party behavior", () => {
    const own = { type: "darsh-loot.trap" };
    const movement = { type: "modifyMovementCost" }, teleport = { type: "teleportToken" }, other = { type: "some-module.thing" };
    expect(regionShared({ traps: 1, behaviors: [own, movement, teleport, other] }, own, "darsh-loot")).toBe(false);
    expect(regionShared({ traps: 1, behaviors: [own, { type: "darsh-loot.container" }] }, own, "darsh-loot")).toBe(true);
    expect(regionShared({ traps: 2, behaviors: [own] }, own, "darsh-loot")).toBe(true);
    expect(regionShared({ traps: 1, behaviors: [own], users: [{ type: "darsh-loot.mechanism" }] }, own, "darsh-loot")).toBe(true);
    expect(regionShared({ traps: 1, behaviors: [own], users: [movement] }, own, "darsh-loot")).toBe(false);
  });
});
