/** TRP-159 (6): the traps whose line comes before the first combatant play their first round once, on every scene of the combat. */
import { beforeEach, expect, it, vi } from "vitest";
const routes = vi.hoisted(() => ({}));
const fired = vi.hoisted(() => []);
vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...(await original()),
  route: (hook, name, run) => { routes[hook] = run; }, routeClaim: () => {} }));
vi.mock("../module/scripts/runtime/traps.mjs", () => ({ armedNow: () => true, resolveTrap: () => {}, fireTrap: h => { fired.push(h.uuid); return true; } }));
vi.mock("../module/scripts/adapter/trap-rounds.mjs", async original => ({ ...(await original()), roundTargets: () => ({ setter: null, targets: [{}] }) }));
vi.mock("../module/scripts/adapter/engine.mjs", async original => ({ ...(await original()),
  engineCombatEvents: () => ({ events: combat => combat.turns.filter(c => c.key), addEvent: () => {}, removeEvent: () => {}, isEvent: c => !!c.key }),
  engineEventKey: c => c?.key ?? null }));
const { fakeScene, put, DAS } = await import("./fake-trap-scene.mjs");
const { registerTrapRounds } = await import("../module/scripts/runtime/trap-rounds.mjs");

let combat, count = 0;
beforeEach(() => {
  fired.length = 0;
  const scenes = [fakeScene(), fakeScene()];
  for ( const scene of scenes ) put(scene, "Token", { _id: "trap", name: "Blades", actorId: "npc", x: 0, y: 0, width: 1, height: 1, texture: { src: "a.webp" },
    flags: { [DAS]: { trap: { enabled: true, effectOn: "cells", eachRound: true, hidden: { enabled: true, found: true } } } } });
  game.scenes = { get: id => scenes.find(s => s.id === id), has: id => scenes.some(s => s.id === id) };
  const line = (scene, i) => ({ id: `line${i}`, key: `${DAS}.trap:${scene.uuid}.Token.trap`, sceneId: scene.id, name: "Blades", img: "a.webp", initiative: 20, hidden: false });
  const first = { id: "ann", key: null, sceneId: scenes[0].id };
  const turns = [...scenes.map(line), first];
  combat = { id: `c${++count}`, started: true, round: 1, scene: null, combatants: turns, turns, combatant: first, updateEmbeddedDocuments: async () => {} };
  game.combats = [];
  registerTrapRounds();
  game.combats = [combat];
});

it("a combat tied to no scene: the traps of its second scene too (review, B6)", async () => {
  game.users.activeGM = { isSelf: true };
  routes.updateCombat(combat);
  await vi.waitFor(() => expect(fired).toHaveLength(2));
  expect(new Set(fired).size).toBe(2);
});

it("a GM who becomes the active one later does not play them again (review, B2)", async () => {
  game.users.activeGM = { isSelf: false };
  routes.updateCombat(combat);
  game.users.activeGM = { isSelf: true };
  routes.updateWorldTime();
  await new Promise(resolve => setTimeout(resolve, 200));
  expect(fired).toEqual([]);
});
