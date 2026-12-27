/**
 * TRP-182 (runtime/highlight.mjs): under a player's mouse, a spotted trap nothing can attack is not framed in red; one that can be attacked
 * keeps the red of the squares to avoid.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeCollection, installFakeFoundry } from "./fake-foundry.mjs";

const { routes, traps } = vi.hoisted(() => ({ routes: {}, traps: { list: [] } }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, name, run) => { routes[hook] = run; } }));
vi.mock("../module/scripts/adapter/trapped.mjs", async original => ({ ...(await original()), allTraps: () => traps.list, isTokenTrap: () => true }));
vi.mock("../module/scripts/adapter/sight.mjs", async original => ({ ...(await original()), placeSeen: () => true, regionSeen: () => true }));
installFakeFoundry();
const strokes = [];
globalThis.PIXI = {
  Container: class { children = []; removeChildren() { return this.children.splice(0); } addChild(c) { this.children.push(c); c.parent = this; } },
  Graphics: class { lineStyle(s) { if ( s.width === 3 ) strokes.push(s.color); return this; } beginFill() { return this; } endFill() {} drawCircle() {} drawPolygon() {} beginHole() {} endHole() {} destroy() {} },
  LINE_JOIN: {}, LINE_CAP: {}
};
const { highlightState, redraw, registerHighlight, setHover } = await import("../module/scripts/runtime/highlight.mjs");
const RED = 0xe0312b;

class Docs extends FakeCollection { [Symbol.iterator]() { return this.values(); } find(f) { return [...this.values()].find(f); } }
/** A spotted trap token on its own square, at column x. */
function trap(id, x, attackable) {
  const region = { id: `r-${id}`, uuid: `Scene.s.Region.${id}`, documentName: "Region", viewed: true, behaviors: [], polygons: [{ points: [x, 0, x + 100, 0, x + 100, 100, x, 100] }],
    getFlag: (scope, key) => ((key === "trapToken") ? id : undefined) };
  const token = { id, uuid: `Scene.s.Token.${id}`, documentName: "Token", parent: canvas.scene, getFlag: () => undefined, flags: attackable ? { "dnd5e-combat": { attackable: true } } : {},
    object: { visible: true, center: { x: x + 50, y: 50 }, w: 100, h: 100 } };
  canvas.scene.regions.set(region.id, region);
  canvas.scene.tokens.set(id, token);
  const known = { enabled: true, found: true };
  traps.list.push({ kind: "token", token, region, triggerRegion: region, effectRegion: region, hidden: known, source: { doc: null, hidden: known }, trap: { armed: true }, uuid: token.uuid });
  return { region, token };
}

let plain, marked;
beforeEach(() => {
  traps.list = [];
  game.user = { id: "player", isGM: false, character: null };
  game.combat = null;
  const scene = { regions: new Docs(), walls: new Docs(), tokens: new Docs(), tiles: new Docs() };
  globalThis.canvas = { ready: true, scene, tokens: { placeables: [] }, interface: { addChild() {} } };
  plain = trap("plain", 0, false);
  marked = trap("marked", 500, true);
  registerHighlight();
  routes.canvasReady();
  strokes.length = 0;
});
const drawn = () => { strokes.length = 0; redraw(); return { red: strokes.filter(c => c === RED).length, neutral: strokes.filter(c => c !== RED).length }; };

describe("the frame of a spotted trap under the mouse", () => {
  it("nothing pointed at: both in red, the squares to avoid", () => {
    expect(drawn()).toEqual({ red: 2, neutral: 0 });
  });
  it("not attackable: its red frame leaves it, the other keeps its own; the mouse gone, it is red again", () => {
    for ( const place of [plain.region, plain.token] ) {
      setHover(place);
      expect(highlightState().harmless).toBe(plain.region.uuid);
      expect(drawn()).toEqual({ red: 1, neutral: 1 });
    }
    setHover(null);
    expect(drawn()).toEqual({ red: 2, neutral: 0 });
  });
  it("attackable: still red", () => {
    setHover(marked.region);
    expect(highlightState().harmless).toBe(null);
    expect(drawn()).toEqual({ red: 2, neutral: 0 });
  });
  it("in a combat, the highlight key held or not, the rule is the same; out of one the key shows everything as it was", () => {
    routes.highlightObjects(true);
    setHover(plain.region);
    expect(highlightState().harmless).toBe(null);
    game.combat = { started: true };
    expect(highlightState().harmless).toBe(plain.region.uuid);
  });
});
