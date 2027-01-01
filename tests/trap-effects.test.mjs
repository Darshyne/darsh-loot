import { describe, it, expect } from "vitest";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";
import { around, effectFiles, layOn, loopsAny, normalizeOnTrap } from "../module/scripts/core/trap-effects.mjs";

const pick = src => ({ mode: "pick", src });
const box = (x, y, width, height) => ({ x, y, width, height });
const quarter = Math.PI / 2;

describe("TRP-212: the files a trap plays, on itself and in its zone", () => {
  it("plays nothing unless a file is chosen", () => {
    const none = { trap: { visual: null, sound: null }, zone: { visual: null, sound: null } };
    expect(effectFiles()).toEqual(none);
    expect(effectFiles({ animation: { mode: "auto" }, sound: { mode: "none" }, onTrap: { animation: { mode: "pick", src: "" } } })).toEqual(none);
  });

  it("reads the sound chosen before these effects as the zone's", () => {
    expect(effectFiles({ sound: pick("a.ogg") })).toEqual({ trap: { visual: null, sound: null }, zone: { visual: null, sound: "a.ogg" } });
  });

  it("keeps the two places apart", () => {
    expect(effectFiles({ animation: pick("z.webm"), sound: pick("z.ogg"), onTrap: { animation: pick("t.webm"), sound: pick("t.ogg") } }))
      .toEqual({ trap: { visual: "t.webm", sound: "t.ogg" }, zone: { visual: "z.webm", sound: "z.ogg" } });
  });

  it("keeps the choices of a trap token and of a trapped door, which are read through its settings", () => {
    const read = normalizeTrap({ sound: pick("a.ogg"), animation: pick("z.webm"), onTrap: { sound: pick("t.ogg") } });
    expect(effectFiles(read)).toEqual({ trap: { visual: null, sound: "t.ogg" }, zone: { visual: "z.webm", sound: "a.ogg" } });
  });

  it("reads back what is stored for the trap itself", () => {
    expect(normalizeOnTrap(undefined)).toEqual({ animation: { mode: "auto", src: "" }, sound: { mode: "auto", src: "" } });
    expect(normalizeOnTrap({ animation: pick(" t.webm ") }).animation).toEqual(pick("t.webm"));
  });
});

describe("TRP-212: how a visual lies on its place", () => {
  it("overflows a token evenly", () => {
    expect(around(box(100, 200, 100, 200))).toEqual(box(75, 150, 150, 300));
  });

  it("is whole on a token, never stretched nor turned", () => {
    expect(layOn({ box: box(0, 0, 100, 300) }, { width: 400, height: 200 })).toEqual({ x: 50, y: 150, width: 100, height: 50, rotation: 0 });
  });

  it("covers a zone it is cut to, never stretched", () => {
    expect(layOn({ box: box(0, 0, 300, 200), cut: true }, { width: 100, height: 100 })).toEqual({ x: 150, y: 100, width: 300, height: 300, rotation: 0 });
  });

  it("turns a long one the way the zone goes from the trap", () => {
    const jet = { width: 600, height: 200 }, trap = box(500, 500, 100, 100);
    const turned = zone => layOn({ box: zone, cut: true, from: trap }, jet).rotation;
    expect(turned(box(600, 500, 300, 100))).toBe(0);
    expect(turned(box(200, 500, 300, 100))).toBe(quarter * 2);
    expect(turned(box(500, 600, 100, 300))).toBe(quarter);
    expect(turned(box(500, 200, 100, 300))).toBe(quarter * 3);
    expect(layOn({ box: box(500, 600, 100, 300), cut: true, from: trap }, jet)).toMatchObject({ x: 550, y: 750, width: 300, height: 100 });
  });

  it("follows the zone's length when the trap is in its middle, or is no token", () => {
    const jet = { width: 600, height: 200 };
    expect(layOn({ box: box(500, 400, 100, 300), cut: true, from: box(500, 500, 100, 100) }, jet).rotation).toBe(quarter);
    expect(layOn({ box: box(0, 0, 300, 100), cut: true }, jet).rotation).toBe(0);
    expect(layOn({ box: box(0, 0, 300, 100), cut: true }, { width: 200, height: 600 }).rotation).toBe(quarter);
    expect(layOn({ box: box(0, 0, 200, 200), cut: true }, jet).rotation).toBe(0);
  });
});

describe("TRP-212: once, or for as long as the trap has gone off", () => {
  const on = src => ({ ...pick(src), loop: true });
  const trap = { animation: on("z.webm"), sound: pick("z.ogg"), onTrap: { animation: pick("t.webm"), sound: on("t.ogg") } };
  it("tells the ones from the others", () => {
    expect(effectFiles(trap, { loop: true })).toEqual({ trap: { visual: null, sound: "t.ogg" }, zone: { visual: "z.webm", sound: null } });
    expect(effectFiles(trap, { loop: false })).toEqual({ trap: { visual: "t.webm", sound: null }, zone: { visual: null, sound: "z.ogg" } });
  });
  it("is once for every choice made before, and survives the reading of the settings", () => {
    expect(loopsAny(normalizeTrap({ sound: pick("a.ogg"), animation: { mode: "pick", src: "a.webm", loop: "yes" } }))).toBe(false);
    expect(effectFiles(normalizeTrap(trap), { loop: true })).toEqual(effectFiles(trap, { loop: true }));
  });
  it("goes on with nothing when no file is chosen", () => {
    expect([null, {}, { animation: { mode: "auto", src: "", loop: true } }, { sound: { mode: "none", src: "a.ogg", loop: true } }, trap].map(loopsAny)).toEqual([false, false, false, false, true]);
  });
});
