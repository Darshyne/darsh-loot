/**
 * The GM's entries on a container or a pile in the Core's ground menu (core/container-menu.mjs): which entries, in which order,
 * for each state of the container.
 */
import { describe, it, expect } from "vitest";
import { containerGmActions } from "../module/scripts/core/container-menu.mjs";

describe("containerGmActions", () => {
  it("offers hide, lock and both settings for a plain container", () => {
    expect(containerGmActions({})).toEqual(["hide", "lock", "configure", "region"]);
  });

  it("offers show once the container is hidden from the players, and unlock when locked", () => {
    expect(containerGmActions({ regionHidden: true, locked: true })).toEqual(["show", "unlock", "configure", "region"]);
  });

  it("offers only reveal (no hide / show) while a hidden-to-be-found container is not found", () => {
    expect(containerGmActions({ discovery: true, found: false })).toEqual(["reveal", "lock", "configure", "region"]);
  });

  it("offers conceal and hide / show once it is found", () => {
    expect(containerGmActions({ discovery: true, found: true })).toEqual(["conceal", "hide", "lock", "configure", "region"]);
    expect(containerGmActions({ discovery: true, found: true, regionHidden: true })).toEqual(["conceal", "show", "lock", "configure", "region"]);
  });
});
