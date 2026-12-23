/**
 * The highlight of what can be searched (runtime/highlight.mjs, the « highlight objects » key): a dead creature of « secret »
 * disposition is an empty square for a player (owner's ruling 1 of 2026-12-23) — it gets no ring either.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { installFakeFoundry, FakeActor, FakeCollection, settings } from "./fake-foundry.mjs";

const routes = vi.hoisted(() => ({}));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, name, run) => { routes[hook] = run; } }));

installFakeFoundry();
globalThis.PIXI = {
  Container: class { children = []; removeChildren() { return this.children.splice(0); } addChild(c) { this.children.push(c); c.parent = this; } },
  Graphics: class { lineStyle() { return this; } beginFill() {} endFill() {} drawCircle() {} drawPolygon() {} moveTo() { return this; } lineTo() { return this; } destroy() {} },
  LINE_JOIN: {}, LINE_CAP: {}
};
const { registerHighlight, highlightState } = await import("../module/scripts/runtime/highlight.mjs");

class Docs extends FakeCollection { [Symbol.iterator]() { return this.values(); } }
/** A dead creature with a sword to take, as this user's client draws it. */
const corpse = (id, { isSecret=false, visible=true }={}) => {
  const actor = new FakeActor({ id: `actor-${id}`, name: id, type: "npc",
    items: [{ _id: `sword-${id}`, name: "Sword", type: "weapon", system: { quantity: 1, properties: ["gear"] } }] });
  actor.statuses.add("dead");
  const document = { id, uuid: `Scene.s.Token.${id}`, documentName: "Token", name: id, isSecret, actor, isOwner: false, getFlag: () => undefined,
    _source: { x: 100, y: 100, width: 1, height: 1, elevation: 0 } };
  return { document, actor, visible, center: { x: 150, y: 150 }, w: 100, h: 100 };
};

beforeEach(() => {
  Object.assign(settings, { autoTreasure: false, whoLoots: "all" });
  game.user = { id: "player", isGM: false, character: null };
  game.combat = null;
  const scene = { grid: { size: 100, distance: 5, units: "ft" }, regions: new Docs(), walls: new Docs(), tokens: new Docs(), tiles: new Docs() };
  globalThis.canvas = { ready: true, scene, tokens: { placeables: [] }, interface: { addChild() {} } };
  registerHighlight();
  routes.canvasReady();
});

describe("the highlight of the corpses to search", () => {
  it("a corpse the player sees is ringed; one of « secret » disposition is not, nor one they do not see", () => {
    canvas.tokens.placeables = [corpse("plain"), corpse("secret", { isSecret: true }), corpse("unseen", { visible: false })];
    routes.highlightObjects(true);
    expect(highlightState().corpses).toBe(1);
  });

  it("opposite: for the GM no token is of secret disposition (TokenDocument#isSecret is false) — both are ringed", () => {
    game.user.isGM = true;
    canvas.tokens.placeables = [corpse("plain"), corpse("other")];
    routes.highlightObjects(true);
    expect(highlightState().corpses).toBe(2);
  });
});
