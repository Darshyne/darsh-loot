/** TRP-170: the state on a trap's chip of the dynamic stack. Asked several times a second by the Core: read once, again when it may have changed. */
import { beforeEach, expect, it, vi } from "vitest";
const routes = vi.hoisted(() => ({}));
const reads = vi.hoisted(() => ({ n: 0 }));
vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...(await original()),
  route: (hook, name, run) => { (routes[hook] ??= []).push(run); }, routeClaim: () => {} }));
vi.mock("../module/scripts/adapter/trapped.mjs", async original => { const real = await original();
  return { ...real, trapHandle: (...args) => { reads.n++; return real.trapHandle(...args); } }; });
const { fakeScene, put, DAS } = await import("./fake-trap-scene.mjs");
const { onStackBadge, registerTrapTokenLook } = await import("../module/scripts/runtime/trap-token-look.mjs");
registerTrapTokenLook();
const tell = (hook, ...args) => routes[hook].forEach(run => run(...args));

let scene, token;
const label = () => { const badges = []; onStackBadge(badges, { token }); return badges[0]?.label.split(".").at(-1) ?? null; };
beforeEach(() => {
  scene = fakeScene();
  token = put(scene, "Token", { _id: "t", name: "Darts", actorId: "npc", x: 0, y: 0, width: 1, height: 1, hidden: false,
    flags: { [DAS]: { trap: { enabled: true, effectOn: "cells", rearm: "time", delay: 1, hidden: { enabled: true, found: true } } } } });
  Object.assign(game.user, { isGM: true });
  game.time.worldTime = 0;
  canvas.ready = false;
  tell("canvasTearDown");
  reads.n = 0;
});

it("read once for as long as nothing changes", () => {
  expect([label(), label(), label()]).toEqual(["spotted", "spotted", "spotted"]);
  expect(reads.n).toBe(1);
});

it("follows the trap's state, its region's mask and the hour", async () => {
  expect(label()).toBe("spotted");
  Object.assign(token._source.flags[DAS].trap, { armed: false, triggeredAt: 0 });
  tell("updateToken", token, { flags: { [DAS]: { trap: { armed: false, triggeredAt: 0 } } } });
  expect(label()).toBe("sprung");
  game.time.worldTime = 120;
  tell("updateWorldTime", 120);
  expect(label()).toBe("spotted");
  const region = put(scene, "Region", { _id: "r", shapes: [], hidden: true, behaviors: [], flags: { [DAS]: { trapToken: "t" } } });
  tell("createRegion", region);
  expect(label()).toBe("out");
  region._source.hidden = false;
  tell("updateRegion", region, { hidden: false });
  expect(label()).toBe("spotted");
});

it("a player: nothing while the token is hidden, and nothing remembered of what the GM sees", () => {
  expect(label()).toBe("spotted");
  token._source.hidden = true;
  Object.assign(game.user, { isGM: false });
  expect(label()).toBeNull();
});

it("an icon that could not be loaded is tried again at the token's next refresh", async () => {
  Object.assign(canvas, { dimensions: { uiScale: 1 } });
  const load = foundry.canvas.loadTexture = vi.fn(async () => null);
  const drawn = { document: token, mesh: {}, alpha: 1, actor: null };
  tell("refreshToken", drawn, { refreshMesh: true });
  tell("refreshToken", drawn, { refreshMesh: true });   // the first one still loading: not asked twice
  expect(load).toHaveBeenCalledTimes(1);
  await new Promise(resolve => setTimeout(resolve, 5));
  tell("refreshToken", drawn, { refreshMesh: true });
  expect(load).toHaveBeenCalledTimes(2);
});
