import { describe, expect, it } from "vitest";
import { report, sourceOf } from "../tools/essai/bench-console.mjs";

const AT = "http://localhost:30001";
describe("the consoles read by the bench scenario of the test scenes", () => {
  it.each([
    ["dnd5e-combat | not done", "", "dnd5e-combat"],
    ["Foundry VTT | loading", "", "Foundry core"],
    ["TypeError: null\n[Detected 1 package: darsh-loot(0.27.2)]\n at x", `${AT}/scripts/pixi.min.js`, "darsh-loot"],
    [`TypeError: null\n at a (${AT}/scripts/pixi.min.js:1:1)\n at b (${AT}/modules/darsh-loot/scripts/x.mjs:2:2)`, "", "darsh-loot"],
    ["deprecated", `${AT}/systems/dnd5e/dnd5e.mjs`, "dnd5e"],
    ["deprecated", `${AT}/scripts/foundry.mjs`, "Foundry core"],
    ["no idea", "", "unknown"]
  ])("%s → %s", (text, stack, source) => expect(sourceOf(text, stack)).toBe(source));

  it("counts a repeated line once per step, and says when a plain scene shows it too", () => {
    const line = (text, step, quiet=false) => ({ who: "GM", level: "error", source: "dnd5e", text, step, quiet });
    expect(report([line("bad 1", "plain", true), line("bad 2", "Portes 1"), line("bad 3", "Portes 1"), line("other", "Portes 1")]).map(r => [r.step, r.times, r.plain]))
      .toEqual([["plain", 1, true], ["Portes 1", 2, true], ["Portes 1", 1, false]]);
  });
});
