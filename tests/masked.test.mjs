/**
 * Lot 1a (OBJ-30): a tile in a region both « masked from players » and « to discover » — one rule, so that neither state undoes
 * the other (core/hidden.mjs `tileOrigin`, `tileHidden`). Each case plays the two memos the way runtime/masked.mjs and
 * runtime/hidden.mjs write them.
 */
import { describe, it, expect } from "vitest";
import { tileOrigin, tileHidden } from "../module/scripts/core/hidden.mjs";

/** A small model of one tile under the two states, written in the order the GM switches them. */
function play(steps, { tile=false }={}) {
  let hidden = tile, masked = null, concealed = null;
  for ( const step of steps ) {
    if ( step === "mask" && !masked ) { masked = { t: tileOrigin("t", hidden, { concealed }) }; hidden = true; }
    if ( step === "conceal" && !concealed ) { concealed = { t: tileOrigin("t", hidden, { masked }) }; hidden = true; }
    if ( step === "show" && masked ) { hidden = tileHidden({ origin: masked.t, concealed: !!concealed }); masked = null; }
    if ( step === "find" && concealed ) { hidden = tileHidden({ origin: concealed.t, masked: !!masked }); concealed = null; }
  }
  return hidden;
}

describe("tileOrigin", () => {
  it("reads the masking memo first, then the to-discover memo, else the tile itself", () => {
    expect(tileOrigin("a", true, { masked: { a: false }, concealed: { a: true } })).toBe(false);
    expect(tileOrigin("a", true, { concealed: { a: false } })).toBe(false);
    expect(tileOrigin("a", true, {})).toBe(true);
    expect(tileOrigin("b", false, { masked: { a: true } })).toBe(false);
  });
});

describe("tileHidden", () => {
  it("is hidden when it was before, or masked, or still to discover", () => {
    expect(tileHidden({})).toBe(false);
    expect(tileHidden({ origin: true })).toBe(true);
    expect(tileHidden({ masked: true })).toBe(true);
    expect(tileHidden({ concealed: true })).toBe(true);
  });
});

describe("masked and to discover, in any order", () => {
  it("masked, then to discover again, then shown: the tile stays hidden until found", () => {
    expect(play(["mask", "conceal", "show"])).toBe(true);
    expect(play(["mask", "conceal", "show", "find"])).toBe(false);
  });

  it("to discover, then masked, then found: the tile stays hidden until shown", () => {
    expect(play(["conceal", "mask", "find"])).toBe(true);
    expect(play(["conceal", "mask", "find", "show"])).toBe(false);
  });

  it("a tile hidden before either state stays hidden", () => {
    expect(play(["mask", "conceal", "show", "find"], { tile: true })).toBe(true);
    expect(play(["conceal", "mask", "find", "show"], { tile: true })).toBe(true);
  });

  it("masked alone, then shown: the tile comes back as it was", () => {
    expect(play(["mask", "show"])).toBe(false);
    expect(play(["mask"])).toBe(true);
  });
});
