/**
 * The flight of a thrown item (runtime/drop-fx.mjs) when the scene changes before it lands: the canvas is torn down with its sprites.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";

installFakeFoundry();
const { playDrop } = await import("../module/scripts/runtime/drop-fx.mjs");

let sprites, ticks, sounds, loaded;
const scene = { grid: { size: 100 } }, other = { grid: { size: 100 } };
const doc = { documentName: "Tile", width: 50, parent: scene };
const drop = { from: { x: 0, y: 0 }, to: { x: 100, y: 100 }, img: "a.png", sound: "metal" };
const wait = ms => new Promise(r => setTimeout(r, ms));
/** What Foundry does on a change of scene: every sprite of the canvas is destroyed. */
const changeScene = () => { canvas.scene = other; for ( const s of sprites ) s.destroy(); };

beforeEach(() => {
  sprites = []; ticks = new Set(); sounds = []; loaded = Promise.resolve({ width: 10, height: 10 });
  globalThis.PIXI = { Sprite: class {
    constructor() { this.position = { set() {} }; this.scale = { set() {} }; this.anchor = { set() {} }; this.destroyed = false; }
    destroy() { if ( this.destroyed ) throw new TypeError("destroyed twice"); this.destroyed = true; this.position = this.scale = null; }
  } };
  foundry.canvas = { loadTexture: () => loaded };
  game.audio = { interface: {}, play: src => { sounds.push(src); } };
  game.user.isGM = true;
  globalThis.canvas = { ready: true, scene, interface: { addChild: s => sprites.push(s) }, app: { ticker: { add: f => ticks.add(f), remove: f => ticks.delete(f) } } };
});

describe("a thrown item", () => {
  it("flies, lands, is heard", async () => {
    await playDrop(doc, drop);
    expect([sprites.length, sprites[0].destroyed, ticks.size, sounds.length]).toEqual([1, true, 0, 1]);
  });
  it("the scene changed during the flight: no error, no further frame, no sound", async () => {
    const flight = playDrop(doc, drop);
    await wait(20);
    for ( const tick of ticks ) tick();
    changeScene();
    for ( const tick of [...ticks] ) expect(tick).not.toThrow();
    await flight;
    expect([ticks.size, sounds.length]).toEqual([0, 0]);
  });
  it("the canvas is being drawn again when it lands: no sound", async () => {
    const flight = playDrop(doc, drop);
    await wait(20);
    canvas.ready = false; sprites[0].destroy();
    for ( const tick of [...ticks] ) tick();
    await flight;
    expect([ticks.size, sounds.length]).toEqual([0, 0]);
  });
  it("the scene changed while its picture was loading: nothing flies over the other one", async () => {
    let done; loaded = new Promise(r => { done = r; });
    const flight = playDrop(doc, drop);
    changeScene();
    done({ width: 10, height: 10 });
    await flight;
    expect([sprites.length, sounds.length]).toEqual([0, 0]);
  });
});
