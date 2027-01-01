/** TRP-204: the zones of a trap actor turned around its token before they are laid. */
import { describe, expect, it } from "vitest";
import { haveDirection, pieceShapes, shapesInSquares, turnPieces } from "../module/scripts/core/trap-definition.mjs";

const rect = (x, y, width, height) => ({ type: "rectangle", x, y, width, height, anchorX: 0, anchorY: 0, rotation: 0 });
const layout = (id, length=null, rotation=0) => ({ role: (id === "tile") ? "trigger" : "effect", layout: { id, rotation, length } });
const drawn = (...shapes) => ({ role: "effect", shapes });
/** On a scene of 100 px squares, the token's corner at 1000, 1000; back in squares from it. */
const laid = (piece, side) => shapesInSquares(pieceShapes(piece, { x: 1000, y: 1000, grid: { anchor: { i: 10, j: 10, rows: side, cols: side }, size: 100, gridType: 1, angle: 53.13 } }),
  { x: 1000, y: 1000, size: 100, gridType: 1 }).shapes;

describe.each([1, 2])("around a token of %i × %i", side => {
  const size = { width: side, height: side };
  it.each([["line", 5], ["cone", 3], ["tile", null]])("a « %s » template turns as the same zone drawn by hand", (id, length) => {
    for ( let turns = 1; turns < 4; turns++ ) {
      const [template] = turnPieces([layout(id, length)], turns, size), [hand] = turnPieces([drawn(...laid(layout(id, length), side))], turns, size);
      if ( (id === "line") && (side === 2) ) expect(laid(template, side).map(s => [s.width, s.height])).toEqual(hand.shapes.map(s => [s.width, s.height]));   // its row is beside the middle
      else expect(laid(template, side)).toEqual(hand.shapes);
    }
  });
  it("four turns give the same zones back", () => {
    const pieces = [drawn(rect(2, 0, 3, 1), { type: "polygon", points: [0, 0, 2, 0, 2, 1] }, { type: "cone", x: 1, y: 0.5, radius: 3, angle: 90, rotation: 300 }), layout("tile", null, 7)];
    expect(turnPieces(pieces, 4, size)).toEqual(pieces);
    let turned = pieces;
    for ( let k = 0; k < 4; k++ ) turned = turnPieces(turned, 1, size);
    expect(turned).toEqual(pieces);
  });
});

it("clockwise: what was on the right comes below", () => {
  expect(turnPieces([drawn(rect(2, 0, 2, 1))], 1, { width: 1, height: 1 })[0].shapes).toEqual([rect(0, 2, 1, 2)]);
});
it("a token of 1 × 2: the zone stays on whole squares", () => {
  for ( const turns of [1, 2, 3] ) for ( const s of turnPieces([drawn(rect(2, 0, 1, 1))], turns, { width: 1, height: 2 })[0].shapes ) expect([s.x % 1, s.y % 1].map(Math.abs)).toEqual([0, 0]);
});
it.each([0.5, 1.5])("a token of %f squares: around its own middle", side => {
  const size = { width: side, height: side }, [turned] = turnPieces([drawn(rect(side, 0, 1, side))], 1, size);
  expect(turned.shapes).toEqual([rect(0, side, side, 1)]);   // what touched its right side touches its lower one
});
it("nothing to turn: the same all around", () => {
  const size = { width: 1, height: 1 };
  expect(haveDirection([layout("area3"), drawn(rect(-1, -1, 3, 3)), drawn({ type: "circle", x: 0.5, y: 0.5, radius: 2 })], size)).toBe(false);
  for ( const piece of [layout("line", 5), layout("tile"), drawn(rect(1, 0, 1, 1))] ) expect(haveDirection([piece], size)).toBe(true);
});
