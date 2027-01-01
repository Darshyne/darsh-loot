/**
 * Wave C (2026-12-08): the test code (runtime/testing.mjs and the end-to-end pass runtime/selftest.mjs) is not shipped to every
 * client at world start. `api.mcp` holds stand-ins (runtime/test-loader.mjs) that load it with a dynamic `import()` on the first
 * call. These tests keep the stand-in names equal to the real test functions, and the entry point free of static imports of them.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { installFakeFoundry } from "./fake-foundry.mjs";

installFakeFoundry();

const root = join(import.meta.dirname, "..", "module", "scripts");
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const TEST_FILES = /[\\/]runtime[\\/](?:testing|selftest)\.mjs$/;

describe("test code loaded on the first api.mcp call", () => {
  it("only runtime/testing.mjs and runtime/selftest.mjs import each other statically; the rest goes through test-loader.mjs", () => {
    const static_ = /(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*["'][^"']*\/(?:testing|selftest)\.mjs["']/;
    const offenders = walk(root).filter(f => f.endsWith(".mjs"))
      .filter(f => !TEST_FILES.test(f))
      .filter(f => static_.test(readFileSync(f, "utf8")))
      .map(f => relative(root, f).split("\\").join("/"));
    expect(offenders).toEqual([]);
  });

  it("the entry point publishes the stand-ins as api.mcp", () => {
    const entry = readFileSync(join(root, "darsh-loot.mjs"), "utf8");
    expect(entry).toMatch(/import \{ lazyTestApi \} from "\.\/runtime\/test-loader\.mjs";/);
    expect(entry).toMatch(/\bmcp: lazyTestApi\b/);
  });

  it("lists in test-loader.mjs exactly the test functions of runtime/testing.mjs, and a stand-in reaches the real one", async () => {
    const loader = await import("../module/scripts/runtime/test-loader.mjs");
    expect(loader.testApiLoaded()).toBe(false);
    expect(Object.isFrozen(loader.lazyTestApi)).toBe(true);
    expect(Object.keys(loader.lazyTestApi)).toEqual([...loader.TEST_NAMES]);

    // First call through a stand-in: loads the test code, answers with a promise.
    const status = { version: "x" };
    game.modules.get = () => status;
    game.world = { id: "w" };
    CONFIG.RegionBehavior = { dataModels: {} };
    canvas.scene = null;
    const pending = loader.lazyTestApi.status();
    expect(pending).toBeInstanceOf(Promise);
    const through = await pending;

    const testApi = await loader.loadTestApi();
    expect(loader.testApiLoaded()).toBe(true);
    expect([...loader.TEST_NAMES]).toEqual(Object.keys(testApi));
    expect(through).toEqual(testApi.status());
    // Once loaded, a stand-in calls the real function directly (a synchronous answer stays synchronous).
    expect(loader.lazyTestApi.status()).toEqual(testApi.status());
  }, 60000);   // imports nearly the whole module: about 4 s on a quiet PC, more under load
});
