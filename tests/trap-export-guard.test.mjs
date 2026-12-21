// Lot 4d, security review of 83e519a: paths with whitespace at an end, inert imported texts shown to the GM, upper bounds for height
// and delay, a handout that is not an object, and a size cap on the file.
import { describe, it, expect } from "vitest";
import { exportTrap, importPlan, parseTrapFile, valueFits } from "../module/scripts/core/trap-export.mjs";
import { localPath, inertText, MAX_FILE } from "../module/scripts/core/trap-export-link.mjs";
import { toDraft } from "../module/scripts/core/trap-draft.mjs";

const file = (extra={}) => ({ format: "darsh-loot.trap", version: 1, kind: "zone", settings: {}, ...extra });

describe("trap-export guard: whitespace at either end of a path is refused (the readers trim)", () => {
  it.each([" https://evil.example/x.ogg", " //evil.example/x.png", "sounds/a.ogg ", "\tsounds/a.ogg", "\u00a0https://e.example/a",
    "\u3000//e.example/a", "sounds/a.ogg\u2003", "\ufeffhttps://e.example/a"])("%j", v => {
    expect(localPath(v)).toBe(false);
    expect(valueFits("sound.src", v)).toBe(false);
    expect(valueFits("animation.src", v)).toBe(false);
    const plan = importPlan(file({ handout: { src: v, caption: "" } }), toDraft("zone", {}));
    expect(plan.refused).toContain("handout");
  });
  it("a plain local path still passes", () => expect(localPath("worlds/w/sounds/a b.ogg")).toBe(true));
});

describe("trap-export guard: imported texts are inert and shown", () => {
  it("links, references and inline rolls no longer enrich; the text still reads the same", () => {
    const t = inertText("@UUID[Macro.x]{Click} &Reference[prone] [[/r 1d20]] mail@example.com");
    expect(t).not.toMatch(/@UUID\[|&Reference\[|\[\[/);
    expect(t.replace(/\u200B/g, "")).toBe("@UUID[Macro.x]{Click} &Reference[prone] [[/r 1d20]] mail@example.com");
  });
  it("the hidden text, the caption and the name come back inert and listed for the GM", () => {
    const plan = importPlan(file({ name: "Trap @UUID[Macro.m]{x}", settings: { hidden: { text: "Look [[1d20]]" } },
      handout: { src: "worlds/w/h.webp", caption: "@Compendium[a.b.c]{y}" } }), toDraft("zone", {}));
    expect(plan.draft.hidden.text).not.toContain("[[");
    expect(plan.draft.handout.caption).not.toMatch(/@Compendium\[/);
    expect(plan.draft.label).not.toMatch(/@UUID\[/);
    expect(plan.texts.map(t => t.field).sort()).toEqual(["handout", "hidden", "label"]);
  });
});

describe("trap-export guard: bounds, handout shape, size", () => {
  it("height and delay from a file have a maximum", () => {
    expect(valueFits("height", 1000)).toBe(true);
    expect(valueFits("height", 1001)).toBe(false);
    expect(valueFits("delay", 525600)).toBe(true);
    expect(valueFits("delay", 1e12)).toBe(false);
  });
  it.each(["x", [], 3, true])("a handout that is not a plain object (%j) is refused, the target's kept", h => {
    const draft = toDraft("zone", {}, { handout: { src: "worlds/w/keep.webp", caption: "keep" } });
    const plan = importPlan(file({ handout: h }), draft);
    expect(plan.refused).toContain("handout");
    expect(plan.draft.handout).toEqual({ src: "worlds/w/keep.webp", caption: "keep" });
  });
  it("a file over 1 MB is refused before parsing", () => {
    const ok = JSON.stringify(exportTrap(toDraft("zone", {}), {}));
    expect(parseTrapFile(ok).file).toBeTruthy();
    expect(parseTrapFile(ok + " ".repeat(MAX_FILE)).error).toBe("size");
    expect(parseTrapFile(null).error).toBe("size");
  });
});
