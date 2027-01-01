/** TRP-201, TRP-202: the zones a trap actor carries: shapes counted from the token, never a region. */
import { describe, expect, it } from "vitest";
import { carriedZones, pieceShapes, sameZones, shapesInSquares, storedZones } from "../module/scripts/core/trap-definition.mjs";
import { bornTrap, copiedTrap } from "../module/scripts/core/trap-token.mjs";
import { carrierTrapFields } from "../module/scripts/core/trap-carrier.mjs";
import { prototypeSystem } from "../module/scripts/core/trap-draft.mjs";

const LINE = { role: "effect", layout: { id: "line", rotation: 1, length: 5 } };
const SLAB = { role: "trigger", shapes: [{ type: "rectangle", x: 2, y: 0, width: 1, height: 1, anchorX: 0, anchorY: 0, rotation: 0 }] };
const read = (pieces, version=1) => carriedZones({ zones: { version, pieces } });
const frame = (x, y, size, gridType=1, extra={}) => ({ x, y, grid: { anchor: { i: Math.floor(y / size), j: Math.floor(x / size), rows: 1, cols: 1 }, size, gridType, ...extra } });

describe("what an actor carries", () => {
  it("none written, or emptied: no zone, nothing to say", () => {
    for ( const raw of [undefined, null, {}, { zones: null }, { zones: 3 }] ) expect(carriedZones(raw)).toEqual({ pieces: [], unknown: false });
    expect(storedZones([])).toBeNull();
  });
  it("read as it was stored", () => {
    expect(carriedZones({ zones: storedZones([SLAB, LINE]) }).pieces).toEqual([SLAB, LINE]);
  });
  it("a later version is not guessed at", () => expect(read([LINE], 2)).toEqual({ pieces: [], unknown: true }));
  it("what is not understood is left out, the rest stays", () => {
    const wrong = [null, {}, { role: "toString", layout: LINE.layout }, { role: "effect" }, { role: "effect", layout: { id: "custom", rotation: 0 } },
      { role: "effect", layout: { id: "opener", rotation: 0 } }, { role: "effect", layout: { id: "tile", rotation: 0 } }, { role: "effect", layout: { id: "line", rotation: 0.5 } },
      { role: "effect", shapes: [] }, { role: "effect", shapes: [{ type: "constructor" }] }, { role: "effect", shapes: [{ type: "circle", x: 0, y: 0 }] },
      { role: "effect", shapes: [{ type: "polygon", points: [0, 0, 1] }] }, { role: "effect", shapes: [{ ...SLAB.shapes[0], hole: true }] }];
    expect(read([...wrong, LINE]).pieces).toEqual([LINE]);
  });
  it("one zone at most for each part", () => {
    const both = { ...SLAB, role: "both" };
    expect(read([both, LINE, SLAB]).pieces).toEqual([both]);
    expect(read([LINE, both, SLAB]).pieces).toEqual([LINE, SLAB]);
  });
  it("a length out of bounds is brought back", () => expect(read([{ ...LINE, layout: { ...LINE.layout, length: 400 } }]).pieces[0].layout.length).toBe(12));
  it("the same zones, whatever the order", () => {
    expect(sameZones([SLAB, LINE], [LINE, SLAB])).toBe(true);
    expect(sameZones([], [])).toBe(true);
    for ( const other of [[], [LINE], [SLAB, { ...LINE, layout: { ...LINE.layout, rotation: 2 } }]] ) expect(sameZones([SLAB, LINE], other)).toBe(false);
  });
});

describe("they stay the actor's", () => {
  const raw = { disarmDc: 15, zones: storedZones([SLAB, LINE]) };
  it("a token, pasted or dropped, has none", () => {
    expect(bornTrap(raw)).toMatchObject({ zones: null, disarmDc: 15, triggerRegion: null, effectRegion: null });
    expect(copiedTrap(raw).zones).toBeNull();
  });
  it("nor a chest, a door or a zone trap", () => {
    expect(carrierTrapFields("Actor.a", raw)).not.toHaveProperty("zones");
    expect(prototypeSystem(raw)).not.toHaveProperty("zones");
  });
});

describe("from a scene to another", () => {
  const all = [{ type: "rectangle", x: 500, y: 300, width: 200, height: 100, anchorX: 0.5, anchorY: 0.5, rotation: 45 }, { type: "circle", x: 350, y: 350, radius: 150 },
    { type: "ellipse", x: 350, y: 350, radiusX: 150, radiusY: 50, rotation: 30 }, { type: "cone", x: 400, y: 350, radius: 300, angle: 53.13, rotation: 90, curvature: "flat", gridBased: true },
    { type: "ring", x: 350, y: 350, radius: 200, innerWidth: 50, outerWidth: 0 }, { type: "line", x: 400, y: 350, length: 500, width: 100, rotation: 180 },
    { type: "polygon", points: [300, 300, 500, 300, 400, 433] }];
  it.each(all.map(s => [s.type, s]))("%s: the same place and size around the token, in squares", (type, shape) => {
    const { shapes } = shapesInSquares([shape], { x: 300, y: 300, size: 100, gridType: 1 });
    expect(pieceShapes({ role: "effect", shapes }, frame(300, 300, 100))[0]).toMatchObject(shape);
    const [far] = pieceShapes({ role: "effect", shapes }, frame(1400, 700, 70));
    if ( type === "polygon" ) expect(far.points).toEqual([1400, 700, 1540, 700, 1470, 793.1]);
    else expect([far.x, far.y]).toEqual([1400 + ((shape.x - 300) * 0.7), 700 + ((shape.y - 300) * 0.7)].map(v => expect.closeTo(v, 2)));
    expect(carriedZones({ zones: storedZones([{ role: "effect", shapes }]) }).pieces[0].shapes).toEqual(shapes);
  });
  it("squares painted one by one become rectangles", () => {
    expect(shapesInSquares([{ type: "grid", offsets: [{ i: 3, j: 5 }, { i: 3, j: 6 }] }], { x: 300, y: 300, size: 100, gridType: 1 }).shapes)
      .toMatchObject([{ type: "rectangle", x: 2, y: 0, width: 2, height: 1 }]);
  });
  it("what cannot be carried says why", () => {
    const at = { x: 0, y: 0, size: 100, gridType: 1 };
    expect(shapesInSquares(all, { ...at, gridType: 2 })).toEqual({ reason: "grid" });
    expect(shapesInSquares([all[0], { ...all[1], hole: true }], at)).toEqual({ reason: "hole" });
    for ( const type of ["emanation", "token"] ) expect(shapesInSquares([{ type, x: 0, y: 0 }], at)).toEqual({ reason: "shape" });
  });
  it("a template grows from the token's squares, whatever its size", () => {
    const ring = { role: "effect", layout: { id: "area3", rotation: 0, length: null } };
    expect(pieceShapes(ring, frame(300, 300, 100))).toMatchObject([{ x: 200, y: 200, width: 300, height: 300 }]);
    const big = frame(300, 300, 100);
    Object.assign(big.grid.anchor, { rows: 2, cols: 2 });
    expect(pieceShapes(ring, big)).toMatchObject([{ x: 200, y: 200, width: 400, height: 400 }]);
  });
  it("a scene that cannot have it: none", () => {
    for ( const type of [0, 2] ) for ( const piece of [LINE, SLAB] ) expect(pieceShapes(piece, frame(300, 300, 100, type))).toBeNull();
    expect(pieceShapes({ role: "trigger", layout: { id: "tile", rotation: 0, length: null } }, frame(300, 300, 100, 2))).toBeNull();
  });
});
