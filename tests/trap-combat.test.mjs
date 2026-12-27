/**
 * TRP-151, TRP-166: a trap set off by a creature strikes at once, out of combat and in one — no combat created, no pause, nobody Surprised, whatever the two retired
 * settings hold in the world; the turn order is untouched. Set off by hand by a GM (TRP-32): the GM's window. Before 2026-12-27 this file
 * held TRP-59 (the end of the combat a trap had started): a trap starts none any more.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { installFakeFoundry, tick } from "./fake-foundry.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";

const ask = vi.fn();
vi.mock("../module/scripts/apps/trap-window.mjs", () => ({ askTrapResolution: ask }));
installFakeFoundry();
const { fireTrap, gmFire } = await import("../module/scripts/runtime/traps.mjs");

const used = vi.fn(async () => null), create = vi.fn(), pause = vi.fn(), surprised = vi.fn();
const activity = { id: "a", name: "Dart", type: "damage", use: used };
const item = { name: "Dart", system: { activities: Object.assign(new Map([["a", activity]]), { contents: [activity] }) } };
activity.item = item;
activity.actor = { items: [item] };

let scene, hero, count = 0;
/** A trap's handle on each of the four carriers. */
const handle = kind => ({ kind, doc: {}, uuid: `Scene.s.X.${++count}`, name: "Darts", scene, trap: { ...normalizeTrap({ enabled: true, rearm: "gm" }), actor: "Actor.trap" },
  hidden: { enabled: true, found: false }, source: { doc: null, hidden: {} }, updates: [], async update(changes) { this.updates.push(changes); } });
const running = () => ({ id: "c", started: true, round: 2, turn: 0, scene, nextTurn: vi.fn(), createEmbeddedDocuments: vi.fn() });

beforeEach(() => {
  for ( const fn of [ask, used, create, pause, surprised] ) fn.mockClear();
  globalThis.fromUuid = async uuid => ((uuid === "Actor.trap") ? activity.actor : null);
  scene = { id: "s", tokens: [], regions: [], grid: { isGridless: true } };
  hero = { id: "t", uuid: "Scene.s.Token.t", name: "Ann", parent: scene, actor: { uuid: "Actor.ann", type: "character", hasPlayerOwner: true, statuses: new Set(), toggleStatusEffect: surprised, system: { traits: { size: "med" } } },
    _source: { x: 0, y: 0, width: 1, height: 1, elevation: 0 }, getFlag: () => undefined };
  scene.tokens = [hero];
  foundry.documents.Combat = { implementation: { create } };
  Object.assign(game, { combats: [], paused: false, togglePause: pause });
  game.user.targets = new Set();
  // What a world that used the advanced mode still stores: read by nothing.
  game.settings.get = (scope, key) => ({ reach: 5, advancedTraps: true, trapPause: true })[key];
});

describe("TRP-151 — out of combat, a trap strikes at once", () => {
  for ( const kind of ["zone", "container", "door", "token"] ) it(`${kind}: its activity is used; no combat, no pause, nobody Surprised, no window`, async () => {
    const h = handle(kind);
    expect(await fireTrap(h, hero)).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    expect(h.updates[0]).toMatchObject({ armed: false, "hidden.found": true });
    for ( const fn of [create, pause, surprised, ask] ) expect(fn).not.toHaveBeenCalled();
  });

  it("a combat prepared but not started, or running on another scene, is not a running combat here", async () => {
    game.combats = [{ ...running(), started: false }, { ...running(), scene: { id: "other" } }];
    expect(await fireTrap(handle("zone"), hero)).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("TRP-166 — in a running combat too", () => {
  for ( const kind of ["zone", "container", "door", "token"] ) it(`${kind}: struck at once, no window; the combat gets no line and keeps its turn`, async () => {
    const combat = running();
    game.combats = [combat];
    expect(await fireTrap(handle(kind), hero)).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    for ( const fn of [ask, create, pause, surprised, combat.nextTurn, combat.createEmbeddedDocuments] ) expect(fn).not.toHaveBeenCalled();
  });

  it("set off by nobody in particular (a lever pulled with no token): not by hand, struck at once", async () => {
    game.combats = [running()];
    expect(await fireTrap(handle("zone"), null)).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("TRP-32 — set off by hand by a GM: the GM's window, in a combat or not", () => {
  const byHand = h => { game.user.isGM = true; game.users.activeGM = game.user; return gmFire(h); };

  for ( const fighting of [false, true] ) it(`${fighting ? "in a combat" : "out of combat"}: strikes when the GM launches it, on the creatures picked`, async () => {
    const combat = running();
    game.combats = fighting ? [combat] : [];
    let launch;
    ask.mockImplementationOnce(() => new Promise(resolve => { launch = () => resolve({ fire: true, activity: "a", targets: [], modes: {} }); }));
    expect(await byHand(handle("zone"))).toBe(true);
    await tick(10);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(used).not.toHaveBeenCalled();
    launch();
    await tick(10);
    expect(used).toHaveBeenCalledTimes(1);
    for ( const fn of [create, pause, surprised, combat.nextTurn, combat.createEmbeddedDocuments] ) expect(fn).not.toHaveBeenCalled();
  });

  it("an attack's own area the GM has just aimed (TRP-163): the aim was the choice, struck at once, no window", async () => {
    const h = { ...handle("token"), aimed: { shapes: [] } };
    expect(await fireTrap(h, null, { gm: true })).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
  });

  it("cancelled by the GM: it went off, nothing strikes", async () => {
    ask.mockResolvedValueOnce({ fire: false });
    const h = handle("zone");
    expect(await byHand(h)).toBe(true);
    await tick(10);
    expect(h.updates[0]).toMatchObject({ armed: false });
    expect(used).not.toHaveBeenCalled();
  });
});
