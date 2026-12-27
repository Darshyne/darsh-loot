/** Lot 5d (TRP-52, TRP-57, TRP-106): a trap token becomes a zone trap with nothing lost, and what is not carried is named. */
import { describe, it, expect } from "vitest";
import { convertTrapToken, convertedLinks, actorChanged, retargetTrapActions } from "../module/scripts/core/trap-convert.mjs";
import { toDraft, fieldsFor } from "../module/scripts/core/trap-draft.mjs";

const AUTO = "Scene.s.Region.auto", TRIGGER = "Scene.s.Region.slab", AREA = "Scene.s.Region.hall", ORIGIN = "Scene.s.Tile.statue";
const ACTOR = "Actor.world";
const TEXTURE = { src: "darts.webp", anchorX: 0.5, anchorY: 0.4, fit: "contain", scaleX: -1.2, scaleY: 1.2, tint: "#ff0000", alphaThreshold: 0.75 };
const TOKEN = { name: "Poison Darts", hidden: true, center: { x: 300, y: 500.4 }, width: 200, height: 200, elevation: 10, level: "lvl1",
  rotation: 90, lockRotation: false, alpha: 0.8, texture: TEXTURE };

/** Every setting a token has, each different from its default. */
const RAW = {
  enabled: true, activity: "act1", initiative: 7, minSize: "med", height: 5, rearm: "time", delay: 30, disarmDc: 23, disarmCheck: "arc",
  failure: "nothing", armed: false, disarmed: true, triggeredAt: 1234, linked: false,
  triggerRegion: TRIGGER, effectRegion: AREA,
  hidden: { enabled: true, skill: "inv", dc: 17, passive: 20, radius: 25, found: true, text: "a slab" },
  source: { uuid: ORIGIN, hidden: { enabled: true, skill: "arc", dc: 19, passive: 5, radius: 35, found: false, text: "a statue" } },
  animation: { mode: "file", src: "a.webm" }, sound: { mode: "none", src: "" }
};
const HANDOUT = { src: "hall.webp", caption: "The hall" };

const convert = (raw={}, o={}) => convertTrapToken({ raw, token: TOKEN, actor: ACTOR, ...o, links: { auto: AUTO, ...o.links } });
const get = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);

describe("every setting of a trap token", () => {
  // Where a field goes when it is not copied under its own name.
  const MOVED = {
    enabled: out => expect(out.behavior.system).not.toHaveProperty("enabled"),   // a zone is a trap by being there
    triggerRegion: out => expect(out.behavior.system.triggerRegion).toBe(TRIGGER),
    effectRegion: out => { expect(out.behavior.system.effectRegion).toBeNull(); expect(out.links.area).toBe("named"); },
    "source.uuid": out => expect(out.behavior.system.source.uuid).toBe(ORIGIN),
    // Not settings of a zone: what marks a trap token of section 12, which is never converted to one (TRP-154), and its attack's own area.
    effectOn: out => expect(out.behavior.system).not.toHaveProperty("effectOn"),
    direction: out => expect(out.behavior.system).not.toHaveProperty("direction"),
    noImage: out => expect(out.behavior.system).not.toHaveProperty("noImage"),   // a zone has no token to hide (TRP-148)
    eachRound: out => expect(out.behavior.system).not.toHaveProperty("eachRound"),   // TRP-159: a trap token's only
    handout: out => expect(out.behavior.flags["darsh-loot"].handout).toEqual(HANDOUT)
  };
  const out = convert(RAW, { flags: { handout: HANDOUT }, links: { trigger: TRIGGER, area: AREA, origin: ORIGIN } });
  const before = toDraft("token", RAW), byDefault = toDraft("token", {});
  for ( const field of fieldsFor("token") ) {
    it(field, () => {
      if ( MOVED[field] ) return MOVED[field](out);
      expect(get(before, field)).not.toEqual(get(byDefault, field));   // the test data must say something
      expect(get(out.behavior.system, field)).toEqual(get(before, field));
    });
  }
  it("and what the window does not show: the lock, the name, the world actor", () => {
    expect(out.behavior.system).toMatchObject({ linked: false, label: "Poison Darts", actor: ACTOR, activation: "enter" });
    expect(out.behavior.name).toBe("Poison Darts");
  });
  it("read again as a zone, the settings are the same", () => {
    const again = toDraft("zone", out.behavior.system, { handout: out.behavior.flags["darsh-loot"].handout });
    const { kind, enabled, label, actor, effectRegion, handout, ...same } = before;
    expect(again).toMatchObject(same);
  });
  it("a token with nothing written converts to today's defaults", () => {
    expect(convert(null).behavior.system).toMatchObject({ armed: true, disarmed: false, triggeredAt: null, linked: true, disarmDc: 15,
      triggerRegion: null, effectRegion: null, hidden: { enabled: true, dc: 15, found: false } });
  });
  it("does not touch what it was given", () => {
    const raw = structuredClone(RAW);
    convert(raw).behavior.system.hidden.dc = 1;
    expect(raw).toEqual(RAW);
  });
});

describe("DCs set by hand", () => {
  it("stay, marked as already read from the actor it now names", () => {
    const out = convert({ disarmDc: 23, hidden: { dc: 21 } }, { flags: { trapChecksFrom: "Scene.s.Token.t.Actor.world" } });
    expect(out.behavior.system).toMatchObject({ disarmDc: 23, hidden: { dc: 21 } });
    expect(out.behavior.flags["darsh-loot"].checksFrom).toBe(ACTOR);
  });
  it("no world actor: refused", () => expect(() => convert({}, { actor: null })).toThrow());
});

describe("trigger, area and origin", () => {
  const cases = [
    // trigger, area, origin → area, trigger named, origin, one detection, the region under the token kept
    [null, null, null, "auto", null, "tile", true],
    [TRIGGER, null, null, "auto", TRIGGER, "tile", false],
    [null, AREA, null, "named", AUTO, "tile", true],
    [null, null, ORIGIN, "auto", null, "named", false],
    [TRIGGER, AREA, null, "named", TRIGGER, "tile", false],
    [TRIGGER, null, ORIGIN, "auto", TRIGGER, "named", false],
    [null, AREA, ORIGIN, "named", AUTO, "named", false],
    [TRIGGER, AREA, ORIGIN, "named", TRIGGER, "named", false],
    [AREA, AREA, null, "named", null, "tile", false],      // the same region for both
    [AUTO, AUTO, null, "auto", null, "tile", false]         // the token's own region, named by hand
  ];
  it.each(cases)("%s / %s / %s", (trigger, area, origin, place, named, source, oneDetection) => {
    expect(convertedLinks({ auto: AUTO, trigger, area, origin })).toEqual({ area: place, trigger: named, origin: source, oneDetection });
    const out = convert({}, { links: { trigger, area, origin } });
    expect(out.behavior.system.triggerRegion).toBe(named);
    expect(!!out.tile).toBe(source === "tile");
    expect(out.behavior.system.source.uuid).toBe(origin);
  });

  it("an area hidden: a new region of its shape, the trigger named even when it is that area", () => {
    const links = { auto: AUTO, trigger: null, area: AREA };
    expect(convertedLinks(links, { areaHidden: true })).toMatchObject({ area: "copy", trigger: AUTO });
    expect(convertedLinks({ ...links, trigger: AREA }, { areaHidden: true })).toMatchObject({ area: "copy", trigger: AREA });
  });
  it("an area hidden with its whole trap, out of play, is taken as it is", () => {
    expect(convertedLinks({ auto: AUTO, area: AREA }, { masked: true, areaHidden: true }).area).toBe("named");
  });
});

describe("detection", () => {
  const raw = { hidden: { dc: 12, found: true, text: "wire" }, source: { hidden: { dc: 30, found: false } } };
  const flags = { trapTried: ["a"], sourceTried: ["b"] };
  it("one detection only: the image takes the trigger's, its tries too", () => {
    for ( const links of [{}, { area: AREA }] ) {
      const { behavior } = convert(raw, { flags, links });
      expect(behavior.system.source.hidden).toEqual(behavior.system.hidden);
      expect(behavior.flags["darsh-loot"]).toMatchObject({ tried: ["a"], sourceTried: ["a"] });
    }
  });
  it("a trigger elsewhere, or a named origin: each keeps its own", () => {
    for ( const links of [{ trigger: TRIGGER }, { origin: ORIGIN }] ) {
      const { behavior } = convert(raw, { flags, links });
      expect(behavior.system.hidden).toMatchObject({ dc: 12, found: true });
      expect(behavior.system.source.hidden).toMatchObject({ dc: 30, found: false });
      expect(behavior.flags["darsh-loot"]).toMatchObject({ tried: ["a"], sourceTried: ["b"] });
    }
  });
  it("no try, no handout: no empty flag", () => expect(convert({}).behavior.flags["darsh-loot"]).toEqual({ checksFrom: ACTOR }));
});

describe("the image", () => {
  const memo = (raw, token, o) => convert(raw, { token: { ...TOKEN, ...token }, ...o }).tile.flags["darsh-loot"].concealedTile;
  const FOUND = { hidden: { found: true } };
  it("same picture, size, place, level", () => {
    expect(convert({}).tile).toEqual({ texture: TEXTURE, x: 300, y: 500, width: 200, height: 200, elevation: 10, levels: ["lvl1"],
      rotation: 90, alpha: 0.8, hidden: true, flags: { "darsh-loot": { trapOrigin: true, concealedTile: false } } });
  });
  it("a locked rotation is drawn straight, no level means every one", () => {
    expect(convert({}, { token: { ...TOKEN, lockRotation: true, level: null } }).tile).toMatchObject({ rotation: 0, levels: [] });
  });
  it("shows once found; stays hidden when the GM had hidden a found trap by hand", () => {
    expect(memo({}, { hidden: true })).toBe(false);
    expect(memo(FOUND, { hidden: false })).toBe(false);
    expect(memo(FOUND, { hidden: true })).toBe(true);
    expect(memo({ hidden: { enabled: false } }, { hidden: true })).toBe(true);   // never hidden from players: it was shown
  });
  it("judged on the origin's detection when the token is the origin", () => {
    const links = { trigger: TRIGGER };
    expect(memo(FOUND, { hidden: true }, { links })).toBe(false);
    expect(memo({ source: { hidden: { found: true } } }, { hidden: true }, { links })).toBe(true);
  });
  it("out of play: what the token was before counts, not that it is hidden now", () => {
    expect(memo(FOUND, { hidden: true }, { masked: true, flags: { trapMaskWas: false } })).toBe(false);
    expect(memo(FOUND, { hidden: true }, { masked: true, flags: { trapMaskWas: true } })).toBe(true);
    expect(memo(FOUND, { hidden: true }, { masked: true })).toBe(false);   // no memo: nothing says it was hidden by hand
    expect(convert({}, { masked: true }).masked).toBe(true);
  });
});

describe("what is not carried", () => {
  it("nothing to say for a plain trap", () => {
    expect(convert({}).notCarried).toEqual([]);
    expect(convert({ hidden: { found: true } }, { token: { ...TOKEN, hidden: false } }).notCarried).toEqual([]);
  });
  it("an activity the world actor lacks becomes automatic (a missing one would never go off)", () => {
    const out = convert({ activity: "gone" }, { activityMissing: true });
    expect(out.behavior.system.activity).toBe("");
    expect(out.notCarried).toEqual(["activity"]);
  });
  it("the picture with a named origin, a token shown by hand, a dynamic ring, changes on the token's own actor", () => {
    expect(convert({}, { links: { origin: ORIGIN } }).notCarried).toEqual(["picture"]);
    expect(convert({}, { token: { ...TOKEN, hidden: false } }).notCarried).toEqual(["shownByHand"]);
    expect(convert({}, { token: { ...TOKEN, ring: { enabled: true } } }).notCarried).toEqual(["ring"]);
    expect(convert({}, { delta: { items: [{ _id: "i" }] } }).notCarried).toEqual(["actor"]);
  });
  it("the object immunities the module adds by itself are not the GM's changes", () => {
    expect(actorChanged(null)).toBe(false);
    expect(actorChanged({ items: [], effects: [], system: { traits: { di: { value: ["poison"] }, ci: { value: ["prone"] } } } })).toBe(false);
    expect(actorChanged({ effects: [{ _id: "e" }] })).toBe(true);
    expect(actorChanged({ system: { traits: { di: { value: [] } }, attributes: { ac: { flat: 18 } } } })).toBe(true);
  });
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
