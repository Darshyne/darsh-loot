/**
 * TRP-115: the category Loot's entries carry in the Core's menus (`group`). Read at the source of each entry; `create` is reserved by
 * the Core (hidden while « Create on canvas » is off, never shown to a player), so nothing else may carry it.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

const DIR = new URL("../module/scripts/runtime/", import.meta.url);
const read = name => readFileSync(new URL(name, DIR), "utf8");
const groupOf = (name, key) => {
  const line = read(name).split("\n").find(l => l.includes(`loc("${key}")`) && l.includes("icon:"));
  return line?.match(/group: "(\w+)"/)?.[1] ?? null;
};

describe("the category of an entry", () => {
  it.each([
    ["place-menu.mjs", "PlaceMenu.CreateChest", "create"],
    ["place-menu.mjs", "PlaceMenu.TrapChest", "trap"], ["place-menu.mjs", "PlaceMenu.TrapDoor", "trap"],
    ["thing-entries.mjs", "TrappedTrap.Disarm", "trap"], ["trap-ground-menu.mjs", "TrappedTrap.Disarm", "trap"],
    ["traps.mjs", "TrappedTrap.Disarm", "trap"], ["aimed-search.mjs", "Hidden.SearchTraps", "trap"], ["thing-entries.mjs", "Window.SearchContainer", "container"]
  ])("%s, %s: %s", (name, key, group) => expect(groupOf(name, key)).toBe(group));

  it("« create » is on the chest's creation only: no entry creates a trap or a hazard (TRP-164)", () => {
    const tagged = readdirSync(DIR).flatMap(name => name.endsWith(".mjs") ? (read(name).match(/group: "create"[^\n]*loc\("([^"]+)"\)/g) ?? []) : []);
    expect(tagged).toHaveLength(1);
    expect(tagged[0]).toContain("PlaceMenu.CreateChest");
    expect(read("place-menu.mjs")).not.toMatch(/PlaceMenu\.Create(Trap|Hazard)/);
  });

  it("the regions tools create a hazard, never a trap (TRP-164)", () => {
    const tool = read("trap-tool.mjs");
    expect(tool).toContain('"das-create-hazard"');
    expect(tool).not.toContain("das-create-trap");
  });
});
