/** The timer Loot asks of the engine: a picture in place of the gear only when the engine lists it. */
import { describe, it, expect, vi, afterEach } from "vitest";

function engine(ui) {
  vi.stubGlobal("game", { modules: { get: id => ((id === "dnd5e-combat") ? { active: true, api: { ui } } : null) } });
}

describe("engineTimer", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for the eye on an engine that lists it", async () => {
    const timer = vi.fn(() => ({ id: "t" }));
    engine({ timer, timerIcons: ["eye"] });
    const { engineTimer } = await import("../module/scripts/adapter/engine.mjs");
    expect(engineTimer("tok", { seconds: 6, label: "Search", icon: "eye" })).toEqual({ id: "t" });
    expect(timer).toHaveBeenCalledWith({ token: "tok", seconds: 6, label: "Search", icon: "eye" });
  });

  it("keeps the gear on an older engine, which would write the word above the token", async () => {
    const timer = vi.fn(() => ({ id: "t" }));
    engine({ timer });
    const { engineTimer } = await import("../module/scripts/adapter/engine.mjs");
    engineTimer("tok", { seconds: 6, label: "Search", icon: "eye" });
    expect(timer).toHaveBeenCalledWith({ token: "tok", seconds: 6, label: "Search" });
  });

  it("a timer asked without a picture is unchanged; no engine timer, nothing", async () => {
    const timer = vi.fn();
    engine({ timer, timerIcons: ["eye"] });
    const { engineTimer } = await import("../module/scripts/adapter/engine.mjs");
    engineTimer("tok", { seconds: 3 });
    expect(timer).toHaveBeenCalledWith({ token: "tok", seconds: 3, label: "" });
    engine({});
    expect(engineTimer("tok", { seconds: 3 })).toBe(null);
  });
});
