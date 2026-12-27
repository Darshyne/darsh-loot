/** TRP-157, TRP-165: the attack's own area of a trap token (core/trap-attack-area.mjs) and the engine's « attacker » left out. */
import { describe, it, expect, afterEach } from "vitest";
import { attackShape, directionOf, muzzleOf, strikesWithArea, attackEffectOf, shotDirection, effectAtDrop, atTheMouth, shotArrow, shapeOfTemplate,
  isDirectional, asksAim } from "../module/scripts/core/trap-attack-area.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";
import { toDraft, fromDraft, setDraftValue } from "../module/scripts/core/trap-draft.mjs";
import { exportTrap } from "../module/scripts/core/trap-export.mjs";
import { layoutRule } from "../module/scripts/core/trap-layouts.mjs";
import { engineForgetAttacker } from "../module/scripts/adapter/engine.mjs";

const S = 100;
const box = (col, row, n=1) => ({ x: col * S, y: row * S, width: n * S, height: n * S, cols: n, rows: n, shape: 4 });
const cell = (col, row) => ({ x: (col + 0.5) * S, y: (row + 0.5) * S });
const LINE = { shape: "line", size: 20 * S, width: S, self: true };

describe("set off by the GM's hand (TRP-163)", () => {
  const trap = { effectOn: "attack" };
  it("a line, a cone, an area at a distance and a cube are aimed", () => {
    for ( const shape of ["line", "cone", "rectangle"] ) expect(asksAim(trap, { shape, self: true })).toBe(true);
    for ( const shape of ["circle", "rectangle", "ring"] ) expect(asksAim(trap, { shape, self: false })).toBe(true);
  });
  it("not with a stored direction — a line or a cone only —, nor around the token", () => {
    expect(asksAim({ ...trap, direction: 0 }, { shape: "line", self: true })).toBe(false);
    expect(asksAim({ ...trap, direction: 0 }, { shape: "circle", self: false })).toBe(true);
    for ( const shape of ["circle", "emanation"] ) expect(asksAim(trap, { shape, self: true })).toBe(false);
  });
  it("not a trap with another effect, nor an attack without an area", () => {
    expect(asksAim({ effectOn: "opener" }, { shape: "line", self: true })).toBe(false);
    expect(asksAim({ ...trap, effectRegion: "Scene.a.Region.b" }, { shape: "line", self: true })).toBe(false);
    expect(asksAim(trap, null)).toBe(false);
  });
});

describe("where the area goes", () => {
  it("a line starts at the edge of the token and points at who set the trap off", () => {
    expect(attackShape(LINE, { box: box(2, 5), point: cell(8, 5) })).toEqual({ type: "line", x: 302, y: 550, rotation: 0, length: 2000, width: 100 });
    expect(attackShape(LINE, { box: box(2, 5), point: cell(2, 1) })).toMatchObject({ x: 250, y: 498, rotation: 270 });
    expect(directionOf({ box: box(2, 5), point: cell(6, 9) })).toBeCloseTo(45);
  });
  it("a Large trap fires from the edge of its squares, along its middle", () => {
    expect(muzzleOf(box(2, 5, 2), 0)).toEqual({ x: 402, y: 600 });
    expect(muzzleOf(box(2, 5, 2), 180)).toEqual({ x: 198, y: 600 });
  });
  it("a cone has dnd5e's angle and its length as radius", () => {
    expect(attackShape({ shape: "cone", size: 300, width: 0, angle: 53.13 }, { box: box(2, 5), point: cell(2, 8) }))
      .toEqual({ type: "cone", x: 250, y: 602, rotation: 90, radius: 300, angle: 53.13 });
  });
  it("a stored direction wins, whoever steps where", () => {
    for ( const point of [cell(8, 5), cell(2, 1), null] ) {
      expect(attackShape(LINE, { box: box(2, 5), direction: 90, point })).toMatchObject({ x: 250, y: 602, rotation: 90 });
    }
  });
  it("nobody to aim at, or someone on the token's very middle: no direction, no line", () => {
    for ( const point of [null, cell(2, 5)] ) {
      expect(directionOf({ box: box(2, 5), point })).toBeNull();
      expect(attackShape(LINE, { box: box(2, 5), point })).toBeNull();
    }
  });
  it("a sphere or a cube with a range is centred on who set it off, one around its user on the token", () => {
    const sphere = { shape: "circle", size: 400, self: false }, at = { box: box(2, 5), point: cell(8, 5) };
    expect(attackShape(sphere, at)).toEqual({ type: "circle", x: 850, y: 550, radius: 400 });
    expect(attackShape({ ...sphere, self: true }, at)).toMatchObject({ x: 250, y: 550 });
    expect(attackShape(sphere, { box: box(2, 5) })).toMatchObject({ x: 250, y: 550 });
    expect(attackShape({ shape: "rectangle", size: 300, self: false }, at)).toMatchObject({ x: 850, y: 550, width: 300, height: 300, anchorX: 0.5, anchorY: 0.5 });
    expect(attackShape({ shape: "emanation", size: 200, self: true }, at)).toEqual({ type: "emanation", radius: 200, base: { type: "token", x: 200, y: 500, width: 1, height: 1, shape: 4 } });
  });
  it("nothing without a size; the template types of dnd5e", () => {
    expect(attackShape({ ...LINE, size: 0 }, { box: box(0, 0) })).toBeNull();
    expect(attackShape(null, { box: box(0, 0) })).toBeNull();
    expect(["circle", "cone", "emanation", "ray", "rect", "ring", undefined].map(shapeOfTemplate)).toEqual(["circle", "cone", "emanation", "line", "rectangle", "ring", null]);
    expect(["line", "cone", "circle", "rectangle"].map(isDirectional)).toEqual([true, true, false, false]);
  });
  it("someone standing on the trap itself is at the mouth of its line, not of its sphere", () => {
    expect(atTheMouth(LINE, box(2, 5), cell(2, 5))).toBe(true);
    expect(atTheMouth(LINE, box(2, 5), cell(3, 5))).toBe(false);
    expect(atTheMouth({ shape: "circle" }, box(2, 5), cell(2, 5))).toBe(false);
  });
  it("the arrow leaves the token's edge towards the direction", () => {
    const points = shotArrow(box(2, 5), 0);
    expect(points).toHaveLength(6);
    expect(points[2]).toBeCloseTo(337);   // its tip, a third of a square out
    expect(points[3]).toBeCloseTo(550);
  });
});

describe("the choice, on the token", () => {
  it("read from the settings; an effect region wins", () => {
    expect(normalizeTrap({ effectOn: "attack", direction: -90 })).toMatchObject({ effectOn: "attack", direction: 270 });
    expect(normalizeTrap({ direction: "up" })).toMatchObject({ effectOn: null, direction: null });
    expect(strikesWithArea(normalizeTrap({ effectOn: "attack" }))).toBe(true);
    expect(strikesWithArea(normalizeTrap({ effectOn: "attack", effectRegion: "Scene.a.Region.b" }))).toBe(false);
    expect(strikesWithArea(normalizeTrap({}))).toBe(false);
    expect([attackEffectOf(null), shotDirection(null), shotDirection(""), shotDirection(0)]).toEqual([null, null, null, 0]);
  });
  it("the draft writes them for a token only", () => {
    const next = setDraftValue(setDraftValue(toDraft("token", {}), "effectOn", "attack"), "direction", 45);
    expect(fromDraft("token", next)).toMatchObject({ "flags.darsh-loot.trap.effectOn": "attack", "flags.darsh-loot.trap.direction": 45 });
    expect(Object.keys(fromDraft("door", toDraft("door", {}))).some(k => /effectOn|direction$/.test(k))).toBe(false);
    expect(setDraftValue(next, "direction", null).direction).toBeNull();
  });
  it("no region to write for it, and nothing of it in an exported file", () => {
    expect(layoutRule("attack")).toBe("attack");
    const file = exportTrap(toDraft("token", { effectOn: "attack", direction: 45 }), { area: "custom" });
    expect([file.settings.effectOn, file.settings.direction, file.left]).toEqual([undefined, undefined, ["area"]]);
  });
  it("at the drop: the default of an attack with an area, never over a choice, a copy or an effect region", () => {
    const fresh = { known: false, hasArea: true };
    expect(effectAtDrop({}, null, fresh)).toBe("attack");
    expect(effectAtDrop({ effectOn: "opener" }, {}, fresh)).toBe("attack");   // written by the drop itself, not by a GM
    expect(effectAtDrop({ effectOn: "opener" }, { effectOn: "opener" }, fresh)).toBeNull();
    expect(effectAtDrop({}, null, { known: true, hasArea: true })).toBeNull();
    expect(effectAtDrop({}, null, { known: false, hasArea: false })).toBeNull();
    expect(effectAtDrop({ effectRegion: "Scene.a.Region.b" }, null, fresh)).toBeNull();
  });
});

describe("the trap token is not an attacker like another", () => {
  const before = globalThis.game;
  afterEach(() => { globalThis.game = before; });
  const attack = (flags, options={}, targetModes=[]) => {
    globalThis.game = { messages: new Map([["m", { flags: { "dnd5e-combat": { targetModes } } }]]), user: { targets: new Set([{ document: { uuid: "T" } }]) } };
    const config = { rolls: [{ parts: ["@mod", "2"], options: { ...options } }] };
    const message = { data: { system: { origin: "m" }, flags: { "dnd5e-combat": flags } } };
    engineForgetAttacker(config, message);
    return { roll: config.rolls[0], flags: message.data.flags["dnd5e-combat"] };
  };
  it("the Advantage of its place and the flanking bonus are taken off, with their reasons", () => {
    const { roll, flags } = attack({ modifiers: { agreed: true, advantage: [{ who: "attacker", key: "unseen" }], disadvantage: [] }, bonuses: [{ name: "f", formula: "2" }] }, { advantage: true });
    expect(roll).toEqual({ parts: ["@mod"], options: { advantage: false } });
    expect(flags).toEqual({});
  });
  it("a reaction against the roll and the GM's favour stay", () => {
    const reaction = { who: "reaction", key: "Shield" };
    const a = attack({ modifiers: { agreed: true, advantage: [], disadvantage: [{ who: "attacker", key: "near" }, reaction] } }, { disadvantage: true });
    expect(a.roll.options.disadvantage).toBe(true);
    expect(a.flags.modifiers.disadvantage).toEqual([reaction]);
    const b = attack({ modifiers: { agreed: true, advantage: [{ who: "attacker", key: "unseen" }], disadvantage: [] } }, { advantage: true }, [{ token: "T", mode: "advantage" }]);
    expect(b.roll.options.advantage).toBe(true);
  });
});
