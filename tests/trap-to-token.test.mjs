/** TRP-154: a zone trap becomes a trap token with nothing lost — the pure mapping, its levers, and the whole change on a fake scene. */
import { describe, it, expect } from "vitest";
import { tokenFlags, originFate, refusal, waiting, pictureToken, ZONE_ONLY } from "../module/scripts/core/trap-to-token.mjs";
import { retargetTrapActions } from "../module/scripts/core/trap-convert.mjs";
import { toDraft, fieldsFor } from "../module/scripts/core/trap-draft.mjs";
import { trapStateOf } from "../module/scripts/core/trap-token-state.mjs";
import { armedAt, normalizeTrap } from "../module/scripts/core/traps.mjs";

const HALL = "Scene.s.Region.hall", SLAB = "Scene.s.Region.slab", STATUE = "Scene.s.Tile.statue", ACTOR = "Actor.world";
/** Every field of a zone trap (adapter/trap-behavior.mjs), each different from its default. */
const SYSTEM = {
  label: "Poison Darts", actor: "Compendium.dnd-dungeon-masters-guide.actors.Actor.x", activity: "act1", triggerRegion: SLAB, activation: "enter", minSize: "med", height: 5,
  source: { uuid: STATUE, likeTrigger: false, hidden: { enabled: true, skill: "arc", dc: 19, passive: 5, radius: 35, found: false, text: "a statue" } },
  initiative: 7, effectRegion: null, armed: false, rearm: "time", delay: 30, triggeredAt: 1234, disarmDc: 23, disarmCheck: "arc", failure: "nothing", disarmed: true,
  linked: false, masked: true, variant: "trap", disarmable: false, animation: { mode: "file", src: "a.webm" }, sound: { mode: "none", src: "" },
  hazardHits: { turn: "", ids: [] }, hidden: { enabled: true, skill: "inv", dc: 17, passive: 20, radius: 25, found: true, text: "a slab" }
};
const FLAGS = { checksFrom: "x", tried: ["a1"], sourceTried: ["a2"], handout: { src: "hall.webp", caption: "The hall" } };
const convert = (system={}, o={}) => tokenFlags({ system: { ...SYSTEM, ...system }, flags: FLAGS, actor: ACTOR, fate: "stays", masked: true,
  links: { trigger: SLAB, area: HALL, origin: STATUE }, ...o });
const get = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);

describe("every setting of a zone trap", () => {
  const out = convert(), before = toDraft("zone", SYSTEM, { handout: FLAGS.handout }), after = toDraft("token", out.trap, { handout: out.handout });
  const byDefault = toDraft("zone", {});
  for ( const field of fieldsFor("zone") ) {
    if ( ZONE_ONLY.includes(field) ) continue;   // the token's name and actor, always on entry
    it(field, () => {
      expect(get(before, field)).not.toEqual(get(byDefault, field));   // the test data must say something
      expect(get(after, field)).toEqual(get(before, field));
    });
  }
  it("stored as it was, field by field, but the area and what only a zone has", () => {
    for ( const key of Object.keys(SYSTEM).filter(k => !ZONE_ONLY.includes(k)) ) expect(out.trap[key], key).toEqual(SYSTEM[key]);
    for ( const key of ZONE_ONLY.filter(k => k !== "effectRegion") ) expect(out.trap).not.toHaveProperty(key);
    expect(out.trap.effectRegion).toBe(HALL);
  });
  it("a field added to a zone later goes along", () => expect(convert({ later: { a: 1 } }).trap.later).toEqual({ a: 1 }));
  it("and what is beside the settings: tries, handout, DCs never read again", () => {
    expect(out).toMatchObject({ trapTried: ["a1"], sourceTried: ["a2"], handout: FLAGS.handout, trapChecksFrom: ACTOR, trapObject: true });
  });
  it("the same state to the players and the GM", () => {
    for ( const [system, masked, state] of [[{ armed: true, disarmed: false, triggeredAt: null }, false, "spotted"],
      [{ armed: true, disarmed: false, triggeredAt: null, hidden: { ...SYSTEM.hidden, found: false } }, false, "hidden"],
      [{ armed: false, disarmed: false, rearm: "gm" }, false, "sprung"], [{ triggeredAt: null }, false, "disarmed"], [{}, true, "out"]] ) {
      const { trap, trapShown } = convert(system, { masked }), t = normalizeTrap(trap);
      expect(trapStateOf({ masked: t.masked, known: trapShown, armed: armedAt(t, 1300), trap: t })).toBe(state);
    }
  });
});

describe("its elements", () => {
  it("no trigger of its own: the area is both", () => expect(convert({ triggerRegion: null }, { links: { trigger: HALL, area: HALL, origin: null }, fate: "none" }).trap)
    .toMatchObject({ triggerRegion: HALL, effectRegion: HALL, effectOn: "cells" }));
  it("what becomes of the picture", () => {
    const ours = { exists: true, ours: true, shared: false, like: true };
    expect(originFate(ours)).toBe("token");
    for ( const other of [{ ours: false }, { shared: true }, { like: false }] ) expect(originFate({ ...ours, ...other })).toBe("stays");
    expect(originFate({ exists: false })).toBe("none");
  });
  it("one thing to find when the token stands for the origin; no image for the players when it shows none", () => {
    expect(convert({}, { fate: "token" }).trap).toMatchObject({ noImage: false, source: { uuid: null, likeTrigger: true } });
    expect(convert({}, { fate: "none" }).trap).toMatchObject({ noImage: true, source: { uuid: null, likeTrigger: true } });
    expect(convert().trap).toMatchObject({ noImage: true, source: { uuid: STATUE, likeTrigger: false } });
  });
  it("the picture gives its place, size and look", () => {
    const tile = { x: 450, y: 350, width: 200, height: 100, rotation: 45, elevation: 5, alpha: 0.8,
      texture: { src: "s.webp", anchorX: 0.5, anchorY: 0.5, fit: "contain", scaleX: -1, scaleY: 1, tint: "#ff0000", alphaThreshold: 0.75 } };
    expect(pictureToken(tile, { sizeX: 100, sizeY: 100 })).toMatchObject({ x: 350, y: 300, width: 2, height: 1, rotation: 45, elevation: 5, alpha: 0.8,
      texture: { src: "s.webp", scaleX: -1, tint: "#ff0000", fit: "contain" }, ring: { enabled: false } });
  });
});

describe("refused, never forced", () => {
  const fine = { activation: "enter", chosen: true, actor: true, copy: false };
  it.each([[{}, null], [{ activation: "click" }, "Click"], [{ activation: "both" }, "Click"], [{ chosen: false, actor: false }, "NoTrap"], [{ actor: false }, "ActorGone"],
    [{ copy: true }, "OldCopy"]])("%o: %s", (change, reason) => expect(refusal({ ...fine, ...change })).toBe(reason));
});

it("made out of play, its real state kept for the end", () => {
  const own = convert({ masked: false }, { masked: false });
  expect(waiting(own)).toMatchObject({ trapMaskWas: false, trapShown: true, trap: { masked: true } });
  expect(own.trap.masked).toBe(false);
});

describe("levers", () => {
  const T = "Scene.s.Token.t", B = "Scene.s.Region.auto.RegionBehavior.b";
  const actions = [{ type: "door", target: "Scene.s.Wall.w", mode: "open" }, { type: "trap", target: ` ${T} `, mode: "fire", volume: 0.5 },
    { type: "tile", target: T, mode: "show" }];
  it("only the trap actions on this trap change target, the rest is kept", () => {
    const out = retargetTrapActions(actions, T, B);
    expect(out[1]).toEqual({ ...actions[1], target: B });
    expect([out[0], out[2]]).toEqual([actions[0], actions[2]]);
    expect(actions[1].target).toBe(` ${T} `);
    expect(retargetTrapActions(out, B, T)[1].target).toBe(T);
  });
  it("nothing to write when no action names it", () => {
    expect(retargetTrapActions(actions, "Scene.s.Token.other", B)).toBeNull();
    expect(retargetTrapActions(undefined, T, B)).toBeNull();
  });
});
