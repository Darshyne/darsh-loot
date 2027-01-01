import { describe, it, expect } from "vitest";
import { tileBounds, tileTransform, transformShape, transformShapes, shapeDelta, shapesShift, elevationShift, floorShift }
  from "../module/scripts/core/shape-follow.mjs";
import { fitsTile } from "../module/scripts/core/tile-link.mjs";

const round = shapes => JSON.parse(JSON.stringify(shapes, (k, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v)));

// A pile: a 100 px tile anchored at its centre (500, 400), and its zone, the same square drawn from its corner.
const tile = { x: 500, y: 400, width: 100, height: 100, rotation: 0, anchorX: 0.5, anchorY: 0.5 };
const square = { type: "rectangle", x: 450, y: 350, width: 100, height: 100, anchorX: 0, anchorY: 0, rotation: 0, hole: false };

describe("the image turns or grows: its zone does the same (OBJ-13)", () => {
  it("a tile's bounds include its rotation", () => {
    expect(tileBounds(tile)).toEqual({ x: 450, y: 350, width: 100, height: 100 });
    const b = tileBounds({ ...tile, width: 200, rotation: 90 });
    expect(round(b)).toEqual({ x: 450, y: 300, width: 100, height: 200 });
  });
  it("a quarter turn turns the zone around the tile's anchor", () => {
    const tr = tileTransform(tile, { ...tile, rotation: 90 });
    expect(tr.reshaped).toBe(true);
    // The corner (450, 350) is 50 px left and above the centre: after a quarter turn it is 50 px right and above.
    expect(round(transformShape(square, tr))).toEqual({ ...square, x: 550, y: 350, rotation: 90 });
  });
  it("a resize scales the zone in the tile's frame, the anchor staying put", () => {
    const tr = tileTransform(tile, { ...tile, width: 200, height: 50 });
    expect(round(transformShape(square, tr))).toEqual({ ...square, x: 400, y: 375, width: 200, height: 50 });
  });
  it("a polygon traced in the image turns, moves and scales point by point, its origin too", () => {
    const poly = { type: "polygon", points: [450, 350, 550, 350, 500, 450], origin: { x: 500, y: 400 } };
    const tr = tileTransform(tile, { ...tile, x: 600, rotation: 180, width: 200 });
    expect(round(transformShape(poly, tr))).toEqual({ type: "polygon", points: [700, 450, 500, 450, 600, 350], origin: { x: 600, y: 400 } });
  });
  it("a circle stays a circle (mean scale); an ellipse scales along its axes", () => {
    const tr = tileTransform(tile, { ...tile, width: 200, height: 100 });
    expect(round(transformShape({ type: "circle", x: 500, y: 400, radius: 40 }, tr))).toEqual({ type: "circle", x: 500, y: 400, radius: 60 });
    expect(round(transformShape({ type: "ellipse", x: 500, y: 400, radiusX: 40, radiusY: 20, rotation: 90 }, tr)))
      .toEqual({ type: "ellipse", x: 500, y: 400, radiusX: 40, radiusY: 40, rotation: 90 });
  });
  it("a slanted rectangle under an uneven resize, a grid or an emanation cannot follow: the whole zone stays", () => {
    const tr = tileTransform(tile, { ...tile, width: 200 });
    expect(transformShape({ ...square, rotation: 30 }, tr)).toBeNull();
    expect(transformShape({ type: "grid", offsets: [], origin: { x: 0, y: 0 } }, tr)).toBeNull();
    expect(transformShapes([square, { type: "emanation", base: square, radius: 50 }], tr)).toBeNull();
    // An even resize keeps a slanted rectangle a rectangle.
    expect(transformShape({ ...square, rotation: 30 }, tileTransform(tile, { ...tile, width: 200, height: 200 }))).not.toBeNull();
  });
  it("a move only is no reshape; a full turn neither", () => {
    expect(tileTransform(tile, { ...tile, x: 900 }).reshaped).toBe(false);
    expect(tileTransform(tile, { ...tile, rotation: 360 }).reshaped).toBe(false);
  });
  it("a zone enlarged by hand around its image no longer fits it (OBJ-46)", () => {
    expect(fitsTile({ x: 450, y: 350, width: 100, height: 100 }, tileBounds(tile))).toBe(true);
    expect(fitsTile({ x: 400, y: 300, width: 200, height: 200 }, tileBounds(tile))).toBe(false);
  });
});

describe("the zone moved as a whole: its image follows", () => {
  it("every shape type gives its own move", () => {
    expect(shapeDelta(square, { ...square, x: 550, y: 330 })).toEqual({ dx: 100, dy: -20 });
    expect(shapeDelta({ type: "polygon", points: [0, 0, 10, 0, 10, 10] }, { type: "polygon", points: [5, 5, 15, 5, 15, 15] }))
      .toEqual({ dx: 5, dy: 5 });
    expect(shapeDelta({ type: "grid", offsets: [{ i: 0, j: 0 }], origin: { x: 50, y: 50 } },
      { type: "grid", offsets: [{ i: 0, j: 1 }], origin: { x: 150, y: 50 } })).toEqual({ dx: 100, dy: 0 });
    expect(shapeDelta({ type: "emanation", base: square, radius: 50 }, { type: "emanation", base: { ...square, x: 460 }, radius: 50 }))
      .toEqual({ dx: 10, dy: 0 });
  });
  it("a vertex dragged, a size changed or a type changed is no move", () => {
    expect(shapeDelta({ type: "polygon", points: [0, 0, 10, 0, 10, 10] }, { type: "polygon", points: [5, 5, 15, 5, 30, 15] })).toBeNull();
    expect(shapeDelta(square, { ...square, x: 460, width: 120 })).toBeNull();
    expect(shapeDelta(square, { ...square, type: "ellipse" })).toBeNull();
  });
  it("all shapes by the same amount, the same number of shapes: a move", () => {
    const circle = { type: "circle", x: 0, y: 0, radius: 10 };
    expect(shapesShift([square, circle], [{ ...square, x: 470 }, { ...circle, x: 20 }])).toEqual({ dx: 20, dy: 0 });
    expect(shapesShift([square, circle], [{ ...square, x: 470 }, { ...circle, x: 30 }])).toBeNull();
    expect(shapesShift([square], [square, circle])).toBeNull();
    expect(shapesShift([square], [square])).toBeNull();
  });
  it("an elevation range raised as a whole moves the image; an open or stretched one does not", () => {
    expect(elevationShift({ bottom: 0, top: 10 }, { bottom: 5, top: 15 })).toBe(5);
    expect(elevationShift({ bottom: 0, top: 10 }, { bottom: 0, top: 20 })).toBeNull();
    expect(elevationShift({ bottom: 0, top: null }, { bottom: 5, top: null })).toBeNull();
  });
});

describe("a source region raised: its image follows its floor (TRP-125)", () => {
  it("the floor's own shift, whatever the top", () => {
    expect(floorShift({ bottom: 10, top: null }, { bottom: 25, top: null }, 99)).toBe(15);
    expect(floorShift({ bottom: 10, top: 20 }, { bottom: 5, top: 20 })).toBe(-5);
  });
  it("no floor yet: from the image's height; a floor taken away: the image stays", () => {
    expect(floorShift({ bottom: null, top: null }, { bottom: 30, top: null }, 20)).toBe(10);
    expect(floorShift({ bottom: 30, top: null }, { bottom: null, top: null }, 20)).toBe(0);
    expect(floorShift({ bottom: -Infinity }, { bottom: 5 })).toBe(5);
  });
});

describe("one batch update, several documents: each keeps its own note (lot 1a review)", () => {
  it("two tiles moved in one update: the second note does not overwrite the first", async () => {
    const { noteFollow, notedFollow } = await import("../module/scripts/core/shape-follow.mjs");
    const options = {};
    noteFollow(options, "k", "tileA", { x: 300 });
    noteFollow(options, "k", "tileB", { x: 700 });
    expect(notedFollow(options, "k", "tileA")).toEqual({ x: 300 });
    expect(notedFollow(options, "k", "tileB")).toEqual({ x: 700 });
    expect(notedFollow(options, "k", "tileC")).toBeNull();
    expect(notedFollow(undefined, "k", "tileA")).toBeNull();
  });
});
