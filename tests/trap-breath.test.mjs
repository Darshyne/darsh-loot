/** TRP-225 to TRP-227: a trap's sound that goes on — its fade and its silence, how loud it is, and that it is no longer cut once rearmed. */
import { normalizeTrap } from "../module/scripts/core/traps.mjs";
import { describe, expect, it } from "vitest";
import { breathOf } from "../module/scripts/core/trap-breath.mjs";
import { normalizeFx, volumeOf } from "../module/scripts/core/trap-fx.mjs";
import { SILENCE, levelsDiffer, readEffects, sameEffects, setEffect, trapWithEffects } from "../module/scripts/core/trap-creator-effects.mjs";
import { bornTrap, copiedTrap } from "../module/scripts/core/trap-token.mjs";
import { valueFits } from "../module/scripts/core/trap-export.mjs";
import { draftChanges, setDraftValue, toDraft } from "../module/scripts/core/trap-draft.mjs";

const pick = (src, more) => ({ mode: "pick", src, ...more });

describe("the breath", () => {
  it("a second to come and to go, a quarter of a short file, then the silence", () => {
    expect(breathOf(10, 5)).toEqual({ fade: 1, out: 9, rest: 5 });
    expect(breathOf(2, 3)).toEqual({ fade: 0.5, out: 1.5, rest: 3 });
  });
  it("no silence, or a file with no known length: round and round", () => {
    expect([breathOf(10, 0), breathOf(10, undefined), breathOf(Infinity, 5), breathOf(NaN, 5), breathOf(0, 5)]).toEqual([null, null, null, null, null]);
  });
});

describe("what a sound's settings say", () => {
  it("nothing for a trap made before; kept within bounds", () => {
    expect([normalizeFx(pick("a.ogg")), volumeOf(pick("a.ogg")), volumeOf(pick("a.ogg", { volume: null })), volumeOf(pick("a.ogg", { volume: 0 }))]).toEqual([pick("a.ogg"), 0.8, 0.8, 0]);
    expect(normalizeFx(pick("a.ogg", { volume: 3, pause: 500 }))).toEqual(pick("a.ogg", { volume: 1, pause: 60 }));
    expect(normalizeFx(pick("a.ogg", { pause: -2 }))).toEqual(pick("a.ogg"));
  });
});

describe("the two sliders", () => {
  it("a new sound that goes on: five seconds; one that went on before keeps going round", () => {
    const made = setEffect(readEffects({ eachRound: true }), "zoneSound", "a.ogg"), old = { sound: pick("a.ogg", { loop: true }) };
    expect([made.pause, made.volume, trapWithEffects({}, made).sound]).toEqual([5, 0.8, pick("a.ogg", { loop: true, pause: 5 })]);
    expect([readEffects(old).pause, sameEffects(readEffects(old), readEffects(old)), trapWithEffects(old, readEffects(old)).sound]).toEqual([0, true, pick("a.ogg", { loop: true })]);
  });
  it("once until now, going on from now: five seconds", () => {
    expect(setEffect(readEffects({ sound: pick("a.ogg") }), "loop", "true").pause).toBe(5);
  });
  it("one answer for both sounds; written down again, default or none included", () => {
    let e = readEffects({ sound: pick("a.ogg", { loop: true }), onTrap: { sound: pick("b.ogg", { loop: true }) } });
    e = setEffect(setEffect(e, "volume", "35"), "pause", "12");
    const trap = trapWithEffects({}, e);
    expect([trap.sound, trap.onTrap.sound]).toEqual([pick("a.ogg", { loop: true, volume: 0.35, pause: 12 }), pick("b.ogg", { loop: true, volume: 0.35, pause: 12 })]);
    const back = trapWithEffects(trap, setEffect(setEffect(readEffects(trap), "volume", "80"), "pause", "0")).sound;
    expect([back.volume, back.pause]).toEqual([0.8, 0]);
  });
  it("sounds that differ keep their own until the slider is moved", () => {
    const trap = { sound: pick("a.ogg", { volume: 0.2 }), onTrap: { sound: pick("b.ogg") } }, e = readEffects(trap);
    expect([e.volume, trapWithEffects(trap, e).sound.volume, "volume" in trapWithEffects(trap, e).onTrap.sound]).toEqual([null, 0.2, false]);
  });
  it("nothing to answer without a sound, nor a silence for one played once; no number, nothing", () => {
    const none = readEffects(), once = readEffects({ sound: pick("a.ogg") });
    expect([setEffect(none, "volume", "10") === none, setEffect(once, "pause", "10") === once, setEffect(once, "volume", "x") === once, setEffect(once, "volume", "250").volume]).toEqual([true, true, true, 1]);
  });
});

describe("elsewhere", () => {
  it("a trap pasted or placed is not born with its sound cut; nothing is said of it otherwise", () => {
    expect([copiedTrap({ soundCut: true }).soundCut, bornTrap({ soundCut: true }).soundCut, "soundCut" in bornTrap({})]).toEqual([false, false, false]);
  });
  it("the trap window of a chest, in percents; what a file may bring", () => {
    const draft = setDraftValue(toDraft("container", { sound: pick("a.ogg") }, {}), "sound.volume", "40");
    expect(draft.sound).toEqual(pick("a.ogg", { volume: 0.4 }));
    expect([valueFits("sound.volume", 0.4), valueFits("sound.volume", 2), valueFits("sound.volume", "1")]).toEqual([true, false, false]);
  });
});

describe("what the trap keeps of it", () => {
  it("its cut is read back, off unless written (TRP-226)", () => {
    expect([normalizeTrap({ soundCut: true }).soundCut, normalizeTrap({}).soundCut]).toEqual([true, false]);
  });
  it("a sound chosen in the window of a trap whose effects go on has a silence (TRP-225)", () => {
    const pause = onTrap => { const a = toDraft("token", { onTrap }); return draftChanges("token", a, { ...a, sound: { ...a.sound, mode: "pick", src: "b.ogg" } })["flags.darsh-loot.trap.sound.pause"]; };
    const file = (src, more) => ({ mode: "pick", src, loop: true, ...more });
    expect([pause({ animation: file("a.webm") }), pause({ sound: file("a.ogg", { pause: 9 }) }), pause({ sound: file("a.ogg") })]).toEqual([5, 9, undefined]);
  });
  it("two sounds set apart: said so while both are chosen, and both go on for the silence", () => {
    const e = readEffects({ sound: pick("a.ogg", { loop: true, volume: 0.2, pause: 3 }), onTrap: { sound: pick("b.ogg", { loop: true, volume: 0.6, pause: 9 }) } });
    const said = effects => ["volume", "pause"].map(field => levelsDiffer(effects, field));
    expect([said(e), said(setEffect(e, "zoneSound", "")), said(setEffect(e, "trapSound", "")), said(setEffect(e, "zoneSound", SILENCE))]).toEqual([[true, true], [false, false], [false, false], [false, false]]);
    expect([said(setEffect(e, "volume", "50")), said(setEffect(e, "loop", "false"))]).toEqual([[false, true], [true, false]]);
  });

  it("the volume moved in its window is written, and only it (TRP-227)", () => {
    const a = toDraft("container", { sound: { mode: "pick", src: "a.ogg", volume: null } });
    expect(draftChanges("container", a, setDraftValue(a, "sound.volume", 40))).toEqual({ "system.trap.sound.volume": 0.4 });
    expect(draftChanges("container", a, a)).toEqual({});
  });
});
