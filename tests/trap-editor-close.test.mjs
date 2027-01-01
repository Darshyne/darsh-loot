/** TRP-42, TRP-156: a trap window closed without « Save » takes everything back in order: the drawn zones first, the trap itself last. */
import { beforeEach, expect, it } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
installFakeFoundry();
foundry.applications.api = { ApplicationV2: class { _onClose() {} async close() { this._onClose({}); return this; } }, HandlebarsApplicationMixin: base => base };
const { TrapEditor } = await import("../module/scripts/apps/trap-editor.mjs");

const slow = ms => new Promise(resolve => setTimeout(resolve, ms));
let log;
const step = (name, ms) => async () => { log.push(`${name}…`); await slow(ms); log.push(name); };
const windowWith = over => Object.assign(Object.create(TrapEditor.prototype), { carrier: { doc: { uuid: "Scene.s.Token.t" } }, drawnParts: new Set(["trigger", "effect"]),
  sceneSnapshots: new Map([["Scene.s.Region.r", {}]]), initial: {}, draft: {}, created: false,
  actions: { undoDraw: step("undoDraw", 20), revert: step("revert", 10), undoCreate: step("undoCreate", 0) }, ...over });

beforeEach(() => { log = []; });

it("a creation: its token goes only once its zones are taken back", async () => {
  await windowWith({ created: true }).close();
  await slow(60);
  expect(log.slice(-2)).toEqual(["undoCreate…", "undoCreate"]);
  expect(log.indexOf("undoCreate…")).toBeGreaterThan(log.indexOf("undoDraw"));
});

it("« cancel » resolves once the zones and the elements are back, each once", async () => {
  await windowWith().cancel();
  expect(log.filter(l => !l.endsWith("…")).sort()).toEqual(["revert", "undoDraw"]);
  expect(log).toHaveLength(4);
});
