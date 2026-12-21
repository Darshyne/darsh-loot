/**
 * The GM's entries on a container or a pile in the Core's ground menu (core/container-menu.mjs): which entries, in which order,
 * for each state of the container.
 */
import { describe, it, expect } from "vitest";
import { containerGmActions } from "../module/scripts/core/container-menu.mjs";

describe("containerGmActions", () => {
  it("offers mask, lock, the contents' sheet (OBJ-49) and both settings for a plain container", () => {
    expect(containerGmActions({})).toEqual(["hide", "lock", "sheet", "configure", "region"]);
  });

  it("offers show once the container is masked, and unlock when locked", () => {
    expect(containerGmActions({ masked: true, locked: true })).toEqual(["show", "unlock", "sheet", "configure", "region"]);
  });

  it("offers reveal and mask while a container to discover is not found yet", () => {
    expect(containerGmActions({ discovery: true, found: false })).toEqual(["reveal", "hide", "lock", "sheet", "configure", "region"]);
    expect(containerGmActions({ discovery: true, masked: true })).toEqual(["reveal", "show", "lock", "sheet", "configure", "region"]);
  });

  it("offers conceal once it is found", () => {
    expect(containerGmActions({ discovery: true, found: true })).toEqual(["conceal", "hide", "lock", "sheet", "configure", "region"]);
  });

  it("offers no lock on a pile (OBJ-07), but unlocks a pile already locked (OBJ-08)", () => {
    expect(containerGmActions({ pile: true })).toEqual(["hide", "sheet", "configure", "region"]);
    expect(containerGmActions({ pile: true, locked: true })).toEqual(["hide", "unlock", "sheet", "configure", "region"]);
  });
});
