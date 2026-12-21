import { describe, it, expect } from "vitest";
import { objectLook, trapState, viewTraps, objectKind, baseKind, mergeTraps, normalizeColors, outlinesFromStored, DEFAULT_COLORS, SHAPES,
  OBJECT_KINDS as K }
  from "../module/scripts/core/object-look.mjs";

const C = DEFAULT_COLORS;

describe("object look: colour by kind (OBJ-19)", () => {
  it("a pile is light green, a container gold, both on a rounded card", () => {
    expect(objectLook({ kind: K.pile, placed: true })).toEqual({ shape: SHAPES.card, stroke: C.pile, picto: null });
    expect(objectLook({ kind: K.container, placed: true })).toEqual({ shape: SHAPES.card, stroke: C.container, picto: null });
  });
  it("a container whose trap is spotted is red with a pictogram (OBJ-22)", () => {
    const look = objectLook({ kind: K.container, placed: true, trap: { state: "known" } });
    expect(look).toEqual({ shape: SHAPES.card, stroke: C.trap, picto: "spotted" });
  });
  it("disarmed, or spent and never rearming, is orange with its own pictogram", () => {
    const look = objectLook({ kind: K.container, trap: { state: "disarmed" } });
    expect(look.stroke).toBe(C.disarmed);
    expect(look.picto).toBe("disarmed");
  });
  it("a hazard is red with the hazard pictogram (TRP-53)", () => {
    expect(objectLook({ kind: K.trap, trap: { state: "known", hazard: true } }).picto).toBe("hazard");
  });
  it("trap state: disarmed wins, then spotted", () => {
    expect(trapState({ spotted: true, disarmed: true })).toBe("disarmed");
    expect(trapState({ spotted: true })).toBe("known");
    expect(trapState({})).toBe("concealed");
  });
  it("another zone's image has no colour of its own, only a trap's", () => {
    expect(objectLook({ kind: K.zone }).stroke).toBeNull();
    expect(objectLook({ kind: K.zone, trap: { state: "known" } }).stroke).toBe(C.trap);
  });
});

describe("object look: secrecy of an unspotted trap (OBJ-21)", () => {
  it("a player sees exactly the look of the same chest without a trap", () => {
    const plain = objectLook({ kind: K.container, placed: true });
    expect(objectLook({ kind: K.container, placed: true, trap: { state: "concealed" } })).toEqual(plain);
    const mapChest = objectLook({ kind: K.container });
    expect(objectLook({ kind: K.container, trap: { state: "concealed" } })).toEqual(mapChest);
  });
  it("the GM sees the same colour plus the « to discover » pictogram, never red", () => {
    const look = objectLook({ kind: K.container, placed: true, isGM: true, trap: { state: "concealed" } });
    expect(look).toEqual({ shape: SHAPES.card, stroke: C.container, picto: "concealed" });
  });
  it("a trap's own image still to discover tells a player nothing", () => {
    expect(objectLook({ kind: K.trap, trap: { state: "concealed" } })).toEqual({ shape: SHAPES.plain, stroke: null, picto: null });
    expect(objectLook({ kind: K.trap, isGM: true, trap: { state: "concealed" } }).picto).toBe("concealed");
  });
  it("a masked trap does not exist for a player, even spotted", () => {
    const plain = objectLook({ kind: K.container, placed: true });
    expect(objectLook({ kind: K.container, placed: true, trap: { state: "known", masked: true } })).toEqual(plain);
    expect(objectLook({ kind: K.container, placed: true, isGM: true, trap: { state: "known", masked: true } }).stroke).toBe(C.trap);
  });
});

describe("object look: shape and switches (OBJ-20, OBJ-23)", () => {
  it("a map image follows its own outline; what the module places keeps the card", () => {
    expect(objectLook({ kind: K.container }).shape).toBe(SHAPES.follow);
    expect(objectLook({ kind: K.container, placed: true }).shape).toBe(SHAPES.card);
  });
  it("the GM's shape for one object wins", () => {
    expect(objectLook({ kind: K.container, shape: SHAPES.card }).shape).toBe(SHAPES.card);
    expect(objectLook({ kind: K.pile, placed: true, shape: SHAPES.follow }).shape).toBe(SHAPES.follow);
  });
  it("an outline switched off draws no line, but a spotted trap stays red and pictograms stay", () => {
    expect(objectLook({ kind: K.container, placed: true, outlineOff: true }).stroke).toBeNull();
    const map = objectLook({ kind: K.container, outlineOff: true });
    expect(map).toEqual({ shape: SHAPES.plain, stroke: null, picto: null });
    const known = objectLook({ kind: K.container, outlineOff: true, trap: { state: "known" } });
    expect(known.stroke).toBe(C.trap);
    expect(known.picto).toBe("spotted");
    const disarmed = objectLook({ kind: K.container, placed: true, outlineOff: true, trap: { state: "disarmed" } });
    expect(disarmed.stroke).toBeNull();
    expect(disarmed.picto).toBe("disarmed");
  });
});

describe("object look: world colours (OBJ-24)", () => {
  it("uses the GM's colour for a kind, the original for anything invalid", () => {
    const colors = normalizeColors({ pile: "#112233", container: "gold", trap: 12 });
    expect(colors).toEqual({ ...C, pile: "#112233" });
    expect(objectLook({ kind: K.pile, placed: true, colors }).stroke).toBe("#112233");
  });
  it("pictograms stay whatever the colours", () => {
    expect(objectLook({ kind: K.container, trap: { state: "known" }, colors: { trap: "#00ff00" } }))
      .toEqual({ shape: SHAPES.follow, stroke: "#00ff00", picto: "spotted" });
  });
});

describe("world outlines setting replaces the pile card (OBJ-25)", () => {
  it("a world that never touched the pile card gets outlines on, nothing written", () => {
    expect(outlinesFromStored({})).toEqual({ outlines: true, legacyPlain: false });
  });
  it("card « gold »: outlines on, nothing written", () => {
    expect(outlinesFromStored({ pileFrame: "gold" })).toEqual({ outlines: true, legacyPlain: false });
  });
  it("card « rounded »: outlines off, the rounded card kept without a line", () => {
    const s = outlinesFromStored({ pileFrame: "rounded" });
    expect(s).toEqual({ outlines: false, legacyPlain: false });
    expect(objectLook({ kind: K.pile, placed: true, outlines: s.outlines, legacyPlain: s.legacyPlain }))
      .toEqual({ shape: SHAPES.card, stroke: null, picto: null });
  });
  it("card « off »: outlines off and the plain square icons kept", () => {
    const s = outlinesFromStored({ pileFrame: "off" });
    expect(s).toEqual({ outlines: false, legacyPlain: true });
    expect(objectLook({ kind: K.pile, placed: true, outlines: s.outlines, legacyPlain: s.legacyPlain }))
      .toEqual({ shape: SHAPES.plain, stroke: null, picto: null });
    expect(objectLook({ kind: K.container, placed: true, outlines: false, legacyPlain: true }).shape).toBe(SHAPES.plain);
  });
  it("once stored, the new setting wins over the old one, which is never rewritten", () => {
    expect(outlinesFromStored({ outlines: true, pileFrame: "off" })).toEqual({ outlines: true, legacyPlain: true });
    expect(outlinesFromStored({ outlines: false, pileFrame: "gold" })).toEqual({ outlines: false, legacyPlain: false });
  });
  it("outlines off: a map image is left as it is", () => {
    expect(objectLook({ kind: K.container, outlines: false })).toEqual({ shape: SHAPES.plain, stroke: null, picto: null });
  });
});

describe("object look: a disarmed trap the table never found (OBJ-21)", () => {
  const chest = { kind: K.container, placed: true };
  const lookFor = (raw, isGM) => objectLook({ ...chest, isGM, trap: mergeTraps(viewTraps([raw], isGM), isGM) });
  it("player, disarmed and spotted: orange with the disarmed pictogram", () => {
    expect(lookFor({ spotted: true, disarmed: true }, false)).toEqual({ shape: SHAPES.card, stroke: C.disarmed, picto: "disarmed" });
  });
  it("player, disarmed but never found: the gold of a chest without a trap", () => {
    expect(lookFor({ spotted: false, disarmed: true }, false)).toEqual(objectLook(chest));
  });
  it("GM, disarmed and spotted: orange", () => {
    expect(lookFor({ spotted: true, disarmed: true }, true)).toEqual({ shape: SHAPES.card, stroke: C.disarmed, picto: "disarmed" });
  });
  it("GM, disarmed but never found: still the true state, orange", () => {
    expect(lookFor({ spotted: false, disarmed: true }, true)).toEqual({ shape: SHAPES.card, stroke: C.disarmed, picto: "disarmed" });
  });
});

describe("object kind as each viewer sees it (OBJ-19, OBJ-30)", () => {
  it("a trap's own image whose only trap is out of play is nothing of ours for a player", () => {
    const raw = [{ spotted: true, image: true, masked: true }];
    expect(objectKind(null, viewTraps(raw, false))).toBeNull();
    expect(objectKind(null, viewTraps(raw, true))).toBe(K.trap);
  });
  it("a zone's image stays a zone when its trap is out of play; a pile or a container stays itself", () => {
    const raw = [{ spotted: true, image: true, masked: true }];
    expect(objectKind(K.zone, viewTraps(raw, false))).toBe(K.zone);
    expect(objectKind(K.container, viewTraps(raw, false))).toBe(K.container);
    expect(objectKind(K.pile, viewTraps([{ image: true }], false))).toBe(K.pile);
  });
  it("a trap zone's own image, its trap out of play: nothing of ours for a player, a trap for the GM", () => {
    const base = baseKind({ behaviors: ["trap"] });
    expect(base).toBeNull();
    const raw = [{ spotted: true, image: true, masked: true }];
    expect(objectKind(base, viewTraps(raw, false))).toBeNull();
    expect(objectKind(base, viewTraps(raw, true))).toBe(K.trap);
    expect(baseKind({ behaviors: ["trap", "zone"] })).toBe(K.zone);
    expect(baseKind({ pile: true, behaviors: ["container"] })).toBe(K.pile);
    expect(baseKind({ behaviors: ["zone", "container"] })).toBe(K.container);
  });
  it("viewTraps drops masked traps for players only", () => {
    const raw = [{ spotted: true, masked: true }, { spotted: false }];
    expect(viewTraps(raw, false)).toEqual([{ state: "concealed", hazard: false, masked: false, image: false }]);
    expect(viewTraps(raw, true).map(t => t.state)).toEqual(["known", "concealed"]);
  });
});

describe("several traps on one object", () => {
  it("a spotted trap wins; the GM then sees one still to discover, a player a disarmed one", () => {
    const traps = [{ state: "disarmed" }, { state: "concealed" }];
    expect(mergeTraps(traps, true).state).toBe("concealed");
    expect(mergeTraps(traps, false).state).toBe("disarmed");
    expect(mergeTraps([...traps, { state: "known", hazard: true }], false)).toEqual({ state: "known", hazard: true, masked: false });
  });
  it("a player's look never depends on a masked trap", () => {
    expect(mergeTraps([{ state: "known", masked: true }], false)).toBeNull();
    expect(mergeTraps([{ state: "known", masked: true }], true)).toEqual({ state: "known", hazard: false, masked: true });
    expect(mergeTraps([], true)).toBeNull();
  });
});
