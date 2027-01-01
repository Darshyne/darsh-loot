/** TRP-208, TRP-212: the answers of the screen « Its effects », and what they write on the trap. */
import { describe, expect, it } from "vitest";
import { SILENCE, chosenEffects, readEffects, rebasedEffects, sameEffects, setEffect, silentEffects, trapWithEffects } from "../module/scripts/core/trap-creator-effects.mjs";
import { chosenTrap, setCreatorValue, startCreator } from "../module/scripts/core/trap-creator.mjs";
import { effectFiles, loopsAny } from "../module/scripts/core/trap-effects.mjs";
import { draftChanges, toDraft } from "../module/scripts/core/trap-draft.mjs";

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

describe("how long, and nothing to last", () => {
  it("not answered while no file is chosen; no difference either", () => {
    const e = readEffects();
    expect(setEffect(e, "loop", "true")).toBe(e);
    expect(sameEffects(e, { ...e, loop: true })).toBe(true);
    const a = readEffects({ sound: pick("a.ogg") });
    expect(sameEffects(a, setEffect(a, "loop", "true"))).toBe(false);
  });
});

describe("on a trap that holds more, or that changed meanwhile", () => {
  it("what this screen does not know stays", () => {
    const trap = { sound: { ...pick("a.ogg"), volume: 0.4 }, onTrap: { more: 1 } }, t = trapWithEffects(trap, setEffect(readEffects(trap), "trapSound", "b.ogg"));
    expect([t.sound, t.onTrap.more, t.onTrap.sound.src]).toEqual([{ mode: "pick", src: "a.ogg", volume: 0.4, loop: false }, 1, "b.ogg"]);
  });
  it("its only looping file removed elsewhere: the one added here goes on, as shown when it was chosen", () => {
    const was = readEffects({ sound: pick("a.ogg", true) }), mine = setEffect(was, "trapVisual", "b.webm"), out = rebasedEffects(was, mine, readEffects());
    expect([chosenEffects(out), trapWithEffects({}, out).onTrap.animation.loop]).toEqual([["trapVisual"], true]);
  });
  it("« once » chosen elsewhere for what is there leads; nothing touched here, nothing kept", () => {
    const was = readEffects({ sound: pick("a.ogg", true) }), now = readEffects({ sound: pick("a.ogg", false) });
    expect([rebasedEffects(was, setEffect(was, "trapVisual", "b.webm"), now).loop, rebasedEffects(was, was, now)]).toEqual([false, now]);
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

describe("« None », where DAS · Animations plays its own (TRP-213)", () => {
  it("in the zone only, given up for « default » or for a file", () => {
    const e = readEffects(), none = setEffect(e, "zoneVisual", SILENCE);
    expect([none.zoneVisual.mode, silentEffects(none), chosenEffects(none)]).toEqual(["none", ["zoneVisual"], []]);
    expect([setEffect(none, "zoneVisual", SILENCE) === none, setEffect(e, "trapVisual", SILENCE) === e]).toEqual([true, true]);
    expect([setEffect(none, "zoneVisual", "").zoneVisual.mode, setEffect(none, "zoneVisual", "a.webm").zoneVisual.mode]).toEqual(["auto", "pick"]);
    expect(sameEffects(e, none)).toBe(false);
  });
  it("a trap is born with it, though no file is chosen", () => {
    const trap = chosenTrap(set(startCreator({ name: "x" }), { zoneSound: SILENCE }));
    expect([trap.sound.mode, trap.animation.mode, loopsAny(trap)]).toEqual(["none", "auto", false]);
  });
});

describe("a file chosen in a placed trap's own window (TRP-212)", () => {
  const change = (raw, key, src) => { const a = toDraft("token", raw); return draftChanges("token", a, { ...a, [key]: { ...a[key], mode: "pick", src } }); };
  const loop = key => `flags.darsh-loot.trap.${key}.loop`;
  it("lasts as long as the others, when these agree", () => {
    const raw = { onTrap: { animation: pick("a.webm", true), sound: pick("a.ogg", true) } };
    expect([change(raw, "sound", "b.ogg")[loop("sound")], change(raw, "animation", "b.webp")[loop("animation")]]).toEqual([true, true]);
    expect(change({ sound: pick("a.ogg", true), onTrap: { animation: pick("a.webm", false) } }, "sound", "b.ogg")[loop("sound")]).toBe(false);
  });
  it("nothing written when there are none, when they differ, or for another change", () => {
    const mixed = { animation: pick("z.webm", true), onTrap: { sound: pick("a.ogg", false) } };
    expect([change({}, "sound", "b.ogg"), change(mixed, "sound", "b.ogg")].some(c => loop("sound") in c)).toBe(false);
    const a = toDraft("token", { sound: pick("a.ogg"), onTrap: { animation: pick("a.webm", true) } });
    expect(draftChanges("token", a, { ...a, delay: 7 })).toEqual({ "flags.darsh-loot.trap.delay": 7 });
  });
  it("a chest's has nothing that goes on", () => {
    const a = toDraft("container", { animation: pick("a.webm") });
    expect(Object.keys(draftChanges("container", a, { ...a, sound: pick("b.ogg") }))).toEqual(["system.trap.sound.mode", "system.trap.sound.src"]);
  });
});
