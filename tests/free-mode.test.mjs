/**
 * Free mode (lot 6, OBJ-40 to OBJ-43): the pure decision (core/free-mode.mjs), every combination.
 */
import { describe, it, expect } from "vitest";
import { FREE_MODES, freeModeChoice, isFreeMode, freeKind } from "../module/scripts/core/free-mode.mjs";

describe("freeModeChoice: the scene's own choice wins, else the world's, else automatic", () => {
  for ( const scene of FREE_MODES ) {
    for ( const world of [...FREE_MODES, undefined] ) {
      it(`scene ${scene}, world ${world}: ${scene}`, () => expect(freeModeChoice(scene, world)).toBe(scene));
    }
  }
  for ( const scene of [undefined, null, "", "default", "garbage"] ) {
    for ( const world of FREE_MODES ) {
      it(`scene ${JSON.stringify(scene)}, world ${world}: ${world}`, () => expect(freeModeChoice(scene, world)).toBe(world));
    }
    it(`scene ${JSON.stringify(scene)}, world unset or unknown: auto`, () => {
      expect(freeModeChoice(scene, undefined)).toBe("auto");
      expect(freeModeChoice(scene, "garbage")).toBe("auto");
    });
  }
});

describe("isFreeMode: every combination of choice, grid and token (a token of the player changes nothing, owner 2026-12-21)", () => {
  const cases = [
    // choice, gridless, hasToken, expected
    ["never", false, false, false], ["never", false, true, false], ["never", true, false, false], ["never", true, true, false],
    ["always", false, false, true], ["always", false, true, true], ["always", true, false, true], ["always", true, true, true],
    ["auto", false, true, false],   // a gridded scene where the player has a token: exactly as before
    ["auto", false, false, false],  // a gridded scene, no token of the player: as before too (« Scène sans grille seulement »)
    ["auto", true, true, true],     // a gridless scene, token or not
    ["auto", true, false, true]
  ];
  for ( const [choice, gridless, hasToken, expected] of cases ) {
    it(`${choice}, ${gridless ? "gridless" : "grid"}, ${hasToken ? "token" : "no token"}: ${expected ? "free" : "not free"}`,
      () => expect(isFreeMode({ choice, gridless, hasToken })).toBe(expected));
  }
  it("an unknown choice reads as automatic", () => {
    expect(isFreeMode({ choice: undefined, gridless: false, hasToken: true })).toBe(false);
    expect(isFreeMode({ choice: undefined, gridless: true, hasToken: true })).toBe(true);
  });
  it.each(["auto", "always", "never"])("a scene the player is not viewing is never in free mode (%s)", choice => {
    for ( const gridless of [true, false] ) for ( const hasToken of [true, false] ) {
      expect(isFreeMode({ choice, gridless, hasToken, viewing: false })).toBe(false);
    }
  });
});

describe("freeKind: piles, containers and merchants only", () => {
  it("container and merchant", () => {
    expect(freeKind("container")).toBe(true);
    expect(freeKind("merchant")).toBe(true);
  });
  it("corpse, pocket, zone, trap, lever keep needing a token", () => {
    for ( const kind of ["corpse", "pocket", "zone", "trap", "lever", undefined] ) expect(freeKind(kind)).toBe(false);
  });
});
