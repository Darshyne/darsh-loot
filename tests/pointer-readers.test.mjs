/**
 * Option 1 of the coherence audit of 2026-12-23: the one reader of tokens and the one test of a region (adapter/under.mjs), and what
 * the menus offer from them — a trapped lever not spotted has a lever's portrait (ruling 2), a spotted trap the GM put out of play
 * offers no « Disarm the trap » (defect 6).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry, FakeActor } from "./fake-foundry.mjs";
import { put, square, world, DAS } from "./fake-trap-scene.mjs";

installFakeFoundry();
const { tokenHolds, tokensAt, regionUnder } = await import("../module/scripts/adapter/under.mjs");
const { trapHandle, anyKnown, disarmOffered } = await import("../module/scripts/adapter/trapped.mjs");
const { onPointTargets } = await import("../module/scripts/runtime/point-targets.mjs");
const { receiverAt } = await import("../module/scripts/runtime/give.mjs");

/** A regular hexagon of a hex grid in rows, in the token's own coordinates: a 100 px wide cell is 115 px tall, its corners cut. */
const hexagon = { contains: (x, y) => (x >= 0) && (x <= 100) && (y >= 0) && (y <= 115) && (Math.abs(y - 57.5) <= 57.5 - (Math.abs(x - 50) * 0.575)) };
const token = (id, more={}) => ({ visible: true, renderable: true, interactive: true, x: 100, y: 100, bounds: { contains: (x, y) => (x >= 100) && (x < 200) && (y >= 100) && (y < 200) },
  document: { id, isSecret: false, actor: new FakeActor({ id: `a-${id}`, name: id, type: "npc" }) }, ...more });
const ids = list => list.map(t => t.document.id);

beforeEach(() => {
  game.user = { id: "player", isGM: false, character: null };
  globalThis.canvas = { ready: true, tokens: { placeables: [] }, visibility: { tokenVision: false }, tiles: { placeables: [] } };
});

describe("the tokens under a point (adapter/under.mjs)", () => {
  it("a token holds a point by its shape, in its own coordinates — the corner of its rectangle is not in its hexagon", () => {
    const hex = token("hex", { hitArea: hexagon });
    expect(tokenHolds(hex, { x: 150, y: 157 })).toBe(true);
    expect(tokenHolds(hex, { x: 103, y: 103 })).toBe(false);
    // A token not drawn yet has no shape: its rectangle.
    expect(tokenHolds(token("bare"), { x: 103, y: 103 })).toBe(true);
  });

  it("the one Foundry draws on top comes first: the layer's order, read from its end", () => {
    canvas.tokens.placeables = [token("bottom"), token("middle"), token("top")];
    expect(ids(tokensAt({ x: 150, y: 150 }))).toEqual(["top", "middle", "bottom"]);
    expect(ids(tokensAt({ x: 950, y: 150 }))).toEqual([]);
  });

  it("the Core's filter: not visible, not drawn, not interactive or of « secret » disposition — not there; a secret merchant stays", () => {
    const keeper = token("keeper");
    keeper.document.isSecret = true;
    Object.assign(keeper, { interactive: false, layer: { active: true } });   // Foundry: a secret token is never interactive
    keeper.document.actor = new FakeActor({ id: "a-keeper", name: "keeper", type: "npc", flags: { [DAS]: { merchant: { enabled: true } } } });
    const secret = token("secret");
    secret.document.isSecret = true;
    canvas.tokens.placeables = [token("hidden", { visible: false }), token("culled", { renderable: false }), token("inert", { interactive: false }), secret, keeper, token("plain")];
    expect(ids(tokensAt({ x: 150, y: 150 }))).toEqual(["plain", "keeper"]);
    // The GM's own tool reads every token.
    expect(tokensAt({ x: 150, y: 150 }, () => true)).toHaveLength(6);
  });

  it("an item dropped on a pile goes to the top token that may receive it, read by its shape", () => {
    const scene = { id: "s" };
    canvas.scene = scene;
    const giver = { parent: scene, actor: { isOwner: true, type: "character" } };
    const friend = id => token(id, { hitArea: hexagon, document: { id, isSecret: false, actor: { type: "character", hasPlayerOwner: true } } });
    canvas.tokens.placeables = [friend("under"), friend("over")];
    game.settings.get = () => "free";
    expect(receiverAt(giver, { x: 150, y: 157 })?.id).toBe("over");
    expect(receiverAt(giver, { x: 103, y: 103 })).toBe(null);   // inside both rectangles, outside both hexagons
  });

  it("review: an item dropped on a friend's token is given whatever the chosen tool — the ruler makes every token not interactive, not unseen", () => {
    const scene = {};
    const giver = { parent: scene, actor: { isOwner: true, type: "character" } };
    canvas.scene = scene;
    game.settings.get = () => "free";
    const friend = token("friend", { interactive: false, document: { id: "friend", isSecret: false, actor: { type: "character", hasPlayerOwner: true } } });
    canvas.tokens.placeables = [friend];
    expect(receiverAt(giver, { x: 150, y: 150 })?.id).toBe("friend");
    friend.visible = false;
    expect(receiverAt(giver, { x: 150, y: 150 })).toBe(null);
  });
});

describe("a region under a point (adapter/under.mjs)", () => {
  const region = (more={}) => ({ viewed: true, elevation: { bottom: 0 }, polygonTree: { testPoint: p => p.x < 200 }, ...more });

  it("its shape on the viewed level; for a player, a point they see", () => {
    expect(regionUnder(region(), { x: 150, y: 150 })).toBe(true);
    expect(regionUnder(region(), { x: 250, y: 150 })).toBe(false);
    expect(regionUnder(region({ viewed: false }), { x: 150, y: 150 })).toBe(false);
    expect(regionUnder(null, { x: 150, y: 150 })).toBe(false);
    canvas.visibility = { tokenVision: true, testVisibility: () => false };   // behind a wall, in the fog
    expect(regionUnder(region(), { x: 150, y: 150 })).toBe(false);
    expect(regionUnder(region(), { x: 150, y: 150 }, { sight: false })).toBe(true);
    game.user.isGM = true;
    expect(regionUnder(region(), { x: 150, y: 150 })).toBe(true);
  });
});

describe("ruling 2 (owner, 2026-12-23): a trapped lever not spotted looks like a lever everywhere, its portrait included", () => {
  const trap = more => ({ _id: "trap", type: `${DAS}.trap`, name: "SECRET pit", system: { armed: true, activation: "click", hidden: { enabled: true, found: false }, ...more } });
  const portraits = async system => {
    const scene = await world();
    put(scene, "Region", { _id: "handle", name: "SECRET region", viewed: true, elevation: { bottom: 0 }, shapes: square(100, 100), behaviors: [trap(system)] });
    Object.assign(canvas, { scene });
    game.user.isGM = false;
    const hero = { document: { parent: scene }, actor: new FakeActor({ id: "hero", name: "Hero", type: "character" }) };
    const targets = [];
    onPointTargets(targets, { token: hero, point: { x: 150, y: 150 } });
    return targets.map(t => ({ id: t.id.split("#")[1], name: t.name, entries: t.entries().length }));
  };

  it("for a player: one portrait, a lever's, with its « Use » entry — and never the trap's name", async () => {
    const shown = await portraits({});
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ id: "lever", entries: 1 });
    expect(shown[0].name).not.toMatch(/SECRET/);
  });

  it("opposite: the same lever out of play is not there for a player — no portrait", async () => {
    expect(await portraits({ masked: true })).toEqual([]);
  });
});

describe("defect 6: a spotted trap the GM put out of play offers no « Disarm the trap »", () => {
  const handle = async system => {
    const scene = await world();
    const region = put(scene, "Region", { _id: "pit", name: "pit", shapes: square(100, 100),
      behaviors: [{ _id: "trap", type: `${DAS}.trap`, name: "Pit", system: { armed: true, hidden: { enabled: true, found: true }, ...system } }] });
    return trapHandle(region.behaviors.get("trap"));
  };

  it("spotted and in play: offered", async () => {
    const h = await handle({});
    expect([anyKnown(h), disarmOffered(h)]).toEqual([true, true]);
  });

  it("spotted, then out of play: still « known », no longer offered to a player — the GM keeps it", async () => {
    const h = await handle({ masked: true });
    expect([anyKnown(h), disarmOffered(h)]).toEqual([true, false]);
    game.user.isGM = true;
    expect(disarmOffered(h)).toBe(true);
  });

  it("not spotted: never offered", async () => {
    const h = await handle({ hidden: { enabled: true, found: false } });
    game.user.isGM = true;
    expect(disarmOffered(h)).toBe(false);
  });
});

describe("experimental (unfolded stack): a trap away from its trigger is declared as an area", () => {
  const declaredAt = async point => {
    const scene = await world();
    const plate = put(scene, "Region", { _id: "plate", name: "plate", viewed: true, elevation: { bottom: 0 }, shapes: square(6000, 5000) });
    put(scene, "Region", { _id: "blast", name: "blast", viewed: true, elevation: { bottom: 0 }, shapes: square(5000, 5000),
      behaviors: [{ _id: "trap", type: `${DAS}.trap`, name: "Blast", system: { armed: true, triggerRegion: plate.uuid, hidden: { enabled: true, found: true } } }] });
    Object.assign(canvas, { scene });
    game.user.isGM = true;
    const targets = [];
    onPointTargets(targets, { token: null, point });
    return targets.filter(t => t.id.endsWith("#trap")).map(t => ({ name: t.name, area: t.area }));
  };

  it("in its zone of effect, away from its trigger: `area` — the Core's unfolded stack gives it no chip", async () => {
    expect(await declaredAt({ x: 5050, y: 5050 })).toEqual([{ name: "Blast", area: true }]);
  });

  it("opposite: on its trigger it is a thing standing there", async () => {
    expect(await declaredAt({ x: 6050, y: 5050 })).toEqual([{ name: "Blast", area: false }]);
  });
});
