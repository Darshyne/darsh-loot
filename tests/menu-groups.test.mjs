/**
 * TRP-115: the category Loot's entries carry in the Core's menus (`group`). Read at the source of each entry.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { trapMenuEntry } from "../module/scripts/core/trap-menu-entry.mjs";

const DIR = new URL("../module/scripts/runtime/", import.meta.url);
const read = name => readFileSync(new URL(name, DIR), "utf8");
const groupOf = (name, key) => {
  const line = read(name).split("\n").find(l => l.includes(`loc("${key}")`) && l.includes("icon:"));
  if ( line?.includes("trapMenuEntry({") ) return trapMenuEntry({}).group;
  return line?.match(/group: "(\w+)"/)?.[1] ?? null;
};

describe("the category of an entry", () => {
  it.each([
    ["place-menu.mjs", "PlaceMenu.TrapChest", "trap"], ["place-menu.mjs", "PlaceMenu.TrapDoor", "trap"],
    ["thing-entries.mjs", "TrappedTrap.Disarm", "trap"], ["trap-ground-menu.mjs", "TrappedTrap.Disarm", "trap"],
    ["traps.mjs", "TrappedTrap.Disarm", "trap"], ["aimed-search.mjs", "Hidden.SearchTraps", "trap"], ["thing-entries.mjs", "Window.SearchContainer", "container"]
  ])("%s, %s: %s", (name, key, group) => expect(groupOf(name, key)).toBe(group));

  it("a trap's entry goes through `trapMenuEntry`, never by its category alone: its icon is orange (TRP-238)", () => {
    const bare = readdirSync(DIR).filter(name => name.endsWith(".mjs") && /group: "trap"/.test(read(name)));
    expect(bare).toEqual([]);
    expect(trapMenuEntry({ icon: "fa-solid fa-burst", label: "x" })).toEqual({ icon: "fa-solid fa-burst dlo-trap-entry", label: "x", group: "trap" });
  });

  it("no entry of the square menu creates anything (TRP-164)", () => {
    const tagged = readdirSync(DIR).flatMap(name => name.endsWith(".mjs") ? (read(name).match(/group: "create"/g) ?? []) : []);
    expect(tagged).toEqual([]);
    expect(read("place-menu.mjs")).not.toMatch(/PlaceMenu\.Create|createPlacedContainer/);
  });

  it("the regions tools create a hazard, never a trap (TRP-164)", () => {
    const tool = read("trap-tool.mjs");
    expect(tool).toContain('"das-create-hazard"');
    expect(tool).not.toContain("das-create-trap");
  });
});
