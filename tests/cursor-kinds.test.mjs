/** The replaceable map cursors: the published list and the stylesheets say the same thing. */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { CURSOR_KINDS, cursorKinds } from "../module/scripts/core/cursor-kinds.mjs";

const read = path => readFileSync(new URL(`../module/${path}`, import.meta.url), "utf8");
const css = read("styles/darsh-loot.css") + read("styles/trap-area.css");
const RULE = /^html body\[data-darsh-loot-cursor="([\w-]+)"\] #board \{ cursor: (.+) !important; \}$/gm;
const rules = new Map([...css.matchAll(RULE)].map(m => [m[1], m[2]]));

describe("map cursors", () => {
  it("one rule per kind, and no other", () => {
    expect([...rules.keys()].sort()).toEqual(CURSOR_KINDS.map(k => k.state).sort());
  });
  it.each(CURSOR_KINDS)("$kind: its variable, else today's image, then the keyword", ({ state, variable, image, hotspot, fallback }) => {
    const file = image.replace("modules/darsh-loot/", "");
    expect(rules.get(state)).toBe(`var(${variable}, url("../${file}") ${hotspot.join(" ")}), ${fallback}`);
    expect(existsSync(new URL(`../module/${file}`, import.meta.url))).toBe(true);
  });
  it("the published list is a copy, in the Core's shape", () => {
    const list = cursorKinds();
    list[0].hotspot[0] = 99;
    expect(CURSOR_KINDS[0].hotspot[0]).toBe(4);
    expect(Object.keys(list[0]).sort()).toEqual(["fallback", "hotspot", "image", "kind", "variable"]);
  });
});
