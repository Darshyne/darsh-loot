/**
 * TRP-167: the gestures that made a trap and no longer do — the tile HUD's zone tool, and « DAS · Trap » among the region behaviors the
 * core offers to add. (The placed token's box is checked in game: tools/scenarios/trap-settings-form.mjs.)
 */
import { describe, it, expect, vi } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";

installFakeFoundry();
globalThis.HTMLElement ??= class {};
vi.mock("../module/scripts/runtime/trap-editor.mjs", () => ({ openTrapEditor: () => null }));
const { hideTrapType } = await import("../module/scripts/runtime/trap-entry.mjs");

/** A window whose type list holds these behavior types. */
function dialog(types) {
  const options = new Set(types);
  return { left: options, element: { querySelector: selector => {
    const id = selector.match(/option\[value="([^"]+)"\]/)?.[1];
    return options.has(id) ? { remove: () => options.delete(id) } : null;
  } } };
}

describe("the region behaviors offered", () => {
  it("« DAS · Trap » leaves the list; the module's other behaviors and the core's stay", () => {
    const app = dialog(["darsh-loot.trap", "darsh-loot.container", "toggleBehavior"]);
    hideTrapType(app);
    expect([...app.left]).toEqual(["darsh-loot.container", "toggleBehavior"]);
  });
  it("any other dialog is left as it is", () => {
    const app = dialog(["npc", "character"]);
    hideTrapType(app);
    expect([...app.left]).toEqual(["npc", "character"]);
    expect(() => hideTrapType({ element: null })).not.toThrow();
  });
});
