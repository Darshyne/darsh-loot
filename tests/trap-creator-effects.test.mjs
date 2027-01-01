/** TRP-208, TRP-212: the answers of the screen « Its effects », and what they write on the trap. */
import { describe, expect, it } from "vitest";
import { chosenEffects, readEffects, setEffect, trapWithEffects } from "../module/scripts/core/trap-creator-effects.mjs";
import { chosenTrap, setCreatorValue, startCreator } from "../module/scripts/core/trap-creator.mjs";
import { effectFiles, loopsAny } from "../module/scripts/core/trap-effects.mjs";

const pick = (src, loop) => ({ mode: "pick", src, ...(loop === undefined ? {} : { loop }) });
const set = (state, changes) => Object.entries(changes).reduce((s, [k, v]) => setCreatorValue(s, k, v), state);

describe("what is read", () => {
  it("nothing chosen: once, in a loop for a trap that acts each round", () => {
    expect([readEffects().loop, readEffects({ eachRound: true }).loop, chosenEffects(readEffects())]).toEqual([false, true, []]);
  });
  it("the sound chosen before is the zone's, once; choices that differ are neither", () => {
    const old = readEffects({ eachRound: true, sound: pick("a.ogg") });
    expect([chosenEffects(old), old.loop]).toEqual([["zoneSound"], false]);
    expect(readEffects({ sound: pick("a.ogg", true), onTrap: { animation: pick("b.webm") } }).loop).toBe(null);
  });
});

describe("one gesture", () => {
  it("the same answer changes nothing; another field is not an effect", () => {
    const e = readEffects({ sound: pick("a.ogg") });
    expect([setEffect(e, "zoneSound", " a.ogg "), setEffect(e, "loop", "false"), setEffect(e, "trapSound", "")].every(x => x === e)).toBe(true);
    expect(setEffect(e, "name", "x")).toBe(null);
  });
  it("« none » stored before stays until a file is chosen", () => {
    const e = readEffects({ sound: { mode: "none", src: "" } });
    expect(trapWithEffects({}, e).sound).toEqual({ mode: "none", src: "", loop: false });
    expect(setEffect(e, "zoneSound", "b.ogg").zoneSound).toEqual({ mode: "pick", src: "b.ogg" });
  });
});

describe("what the trap is born with", () => {
  it("nothing of it when nothing was chosen, whatever was answered on how long", () => {
    expect(Object.keys(chosenTrap(set(startCreator(), { loop: "true" })))).toEqual(Object.keys(chosenTrap(startCreator())));
  });
  it("each file in its place, all once or all in a loop", () => {
    const files = { trapVisual: "a.webm", trapSound: "a.ogg", zoneVisual: "b.webp", zoneSound: "b.ogg" }, where = { trap: { visual: "a.webm", sound: "a.ogg" }, zone: { visual: "b.webp", sound: "b.ogg" } };
    const once = chosenTrap(set(startCreator(), files)), loop = chosenTrap(set(startCreator(), { ...files, loop: "true" }));
    expect([effectFiles(once, { loop: false }), loopsAny(once)]).toEqual([where, false]);
    expect(effectFiles(loop, { loop: true })).toEqual(where);
  });
  it("choices that differ: each keeps its own, a new one is played once", () => {
    const e = setEffect(readEffects({ sound: pick("a.ogg", true), onTrap: { animation: pick("b.webm") } }), "trapSound", "c.ogg"), t = trapWithEffects({}, e);
    expect([t.sound.loop, t.onTrap.animation.loop, t.onTrap.sound.loop]).toEqual([true, false, false]);
  });
});
