/**
 * Lot 3d — a hazard at the table (runtime/hazards.mjs through runtime/traps.mjs), on the fake Foundry of tests/fake-foundry.mjs: it
 * strikes only the creature, writes no « fired » state (no `armed: false`, TRP-54), strikes once per combat turn, and a hazard whose box
 * is not ticked refuses disarming before any roll (TRP-56).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry, chat } from "./fake-foundry.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";

installFakeFoundry();
const { fireTrap, requestDisarm } = await import("../module/scripts/runtime/traps.mjs");
const { registerHazards } = await import("../module/scripts/runtime/hazards.mjs");

const struck = [];
registerHazards(async (h, triggerer, choice) => { struck.push({ kind: h.kind, triggerer, targets: choice?.targets }); return true; });

/** A hazard zone handle, without actor: only its writes and the strikes count here. */
function hazard(extra={}) {
  const scene = { id: "s", tokens: [] };
  return { kind: "zone", doc: {}, uuid: "Scene.s.Region.r.RegionBehavior.h", name: "Brown mould", scene, region: {}, triggerRegion: {},
    trap: { ...normalizeTrap({ enabled: true }), variant: "hazard", disarmable: false, hazardHits: { turn: "", ids: [] }, ...extra },
    hidden: { enabled: false, found: true }, source: { doc: null, hidden: {} },
    updates: [], async update(changes) { this.updates.push(changes); } };
}
const token = (id="t1") => ({ id, uuid: `Scene.s.Token.${id}`, name: `Creature ${id}`, actor: { name: "x" } });

beforeEach(() => {
  struck.length = 0;
  chat.length = 0;
  game.combats = [];
});

describe("a hazard strikes", () => {
  it("out of combat: the creature alone, no pause and nothing « fired » written (TRP-54, TRP-55, TRP-87)", async () => {
    const h = hazard();
    const t = token();
    expect(await fireTrap(h, t)).toBe(true);
    expect(struck).toEqual([{ kind: "hazard", triggerer: t, targets: [t] }]);
    expect(h.updates).toEqual([]);
    expect(chat).toHaveLength(1);
  });

  it("out of combat, each entry counts", async () => {
    const h = hazard();
    const t = token();
    await fireTrap(h, t);
    await fireTrap(h, t);
    expect(struck).toHaveLength(2);
  });

  it("in combat: once per turn for the same creature, again at the next turn", async () => {
    const combat = { id: "c1", started: true, round: 1, turn: 0, scene: { id: "s" } };
    game.combats = [combat];
    const h = hazard();
    const t = token();
    await fireTrap(h, t);
    expect(h.updates).toEqual([{ hazardHits: { turn: "c1:1:0", ids: ["t1"] } }]);
    await fireTrap(h, t);
    expect(struck).toHaveLength(1);
    await fireTrap(h, token("t2"));
    expect(struck).toHaveLength(2);
    combat.turn = 1;
    await fireTrap(h, t);
    expect(struck).toHaveLength(3);
  });

  it("a disarmed hazard strikes nobody", async () => {
    const h = hazard({ disarmed: true, armed: false });
    expect(await fireTrap(h, token())).toBe(false);
    expect(struck).toEqual([]);
  });

  it("a lever or anything that is not the GM, without a creature: nothing", async () => {
    expect(await fireTrap(hazard(), null)).toBe(false);
    expect(struck).toEqual([]);
  });
});

describe("disarming a hazard (TRP-56)", () => {
  it("its box not ticked: refused before any roll", async () => {
    const h = hazard();
    const looter = { ...token(), actor: { rollToolCheck() { throw new Error("no roll expected"); } } };
    expect(await requestDisarm(h, looter, { confirm: false })).toBe(null);
  });
});
