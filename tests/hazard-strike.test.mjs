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
const { registerHazards, turnStartStrike } = await import("../module/scripts/runtime/hazards.mjs");

const struck = [];
registerHazards(async (h, triggerer, choice) => { struck.push({ kind: h.kind, triggerer, targets: choice?.targets }); return true; });

/** A hazard zone handle, without actor: only its writes and the strikes count here. */
function hazard(extra={}) {
  const scene = { id: "s", tokens: [] };
  const region = { elevation: { bottom: 0 }, parent: scene };
  const trap = { ...normalizeTrap({ enabled: true }), variant: "hazard", disarmable: false, hazardHits: { turn: "", ids: [] }, ...extra };
  const doc = { system: { hazardHits: trap.hazardHits } };
  return { kind: "zone", doc, uuid: "Scene.s.Region.r.RegionBehavior.h", name: "Brown mould", scene, region, triggerRegion: region,
    trap: { ...trap }, hidden: { enabled: false, found: true }, source: { doc: null, hidden: {} },
    updates: [],
    // Like a document: the write lands a tick later, and a handle made before it still holds the old memory.
    async update(changes) {
      this.updates.push(changes);
      await new Promise(r => setTimeout(r, 5));
      if ( changes.hazardHits ) doc.system.hazardHits = changes.hazardHits;
    } };
}
const token = (id="t1", extra={}) => ({ id, uuid: `Scene.s.Token.${id}`, name: `Creature ${id}`,
  actor: { name: "x", system: { traits: { size: "med" } } }, _source: { elevation: 0, width: 1 }, ...extra });
/** A second handle on the same hazard, read before any write: what a parallel event would hold. */
const sameHazard = h => ({ ...h, trap: { ...h.trap } });

beforeEach(() => {
  struck.length = 0;
  chat.length = 0;
  game.combats = [];
});

describe("a hazard strikes", () => {
  it("with nothing to play (TRP-111): no card, no memory, nobody struck", async () => {
    const strike = async (h, triggerer, choice) => { struck.push({ kind: h.kind, triggerer, targets: choice?.targets }); return true; };
    registerHazards(strike, async () => false);
    const h = hazard();
    expect(await fireTrap(h, token())).toBe(false);
    expect([struck, chat, h.updates]).toEqual([[], [], []]);
    registerHazards(strike, async () => true);
  });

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

describe("two strikes at once (lot 3d review, points 3 and 4)", () => {
  it("two creatures entering together: struck one after the other, once each, and neither again on re-entering", async () => {
    const combat = { id: "c1", started: true, round: 1, turn: 0, scene: { id: "s" } };
    game.combats = [combat];
    const h = hazard();
    const [a, b] = [token("t1"), token("t2")];
    const order = [];
    registerHazards(async (hh, triggerer) => {
      order.push(`start ${triggerer.id}`);
      await new Promise(r => setTimeout(r, 5));
      order.push(`end ${triggerer.id}`);
      struck.push({ kind: hh.kind, triggerer });
      return true;
    });
    try {
      await Promise.all([fireTrap(h, a), fireTrap(sameHazard(h), b)]);
      expect(order).toEqual(["start t1", "end t1", "start t2", "end t2"]);
      expect(h.doc.system.hazardHits).toEqual({ turn: "c1:1:0", ids: ["t1", "t2"] });
      await Promise.all([fireTrap(sameHazard(h), a), fireTrap(sameHazard(h), b)]);
      expect(struck).toHaveLength(2);
    } finally {
      registerHazards(async (hh, triggerer, choice) => { struck.push({ kind: hh.kind, triggerer, targets: choice?.targets }); return true; });
    }
  });
});

describe("turn start (lot 3d review, points 1 and 5)", () => {
  const combat = { id: "c1", started: true, round: 2, turn: 1, scene: { id: "s" } };
  const event = (t, extra={}) => ({ data: { token: t, combat, round: 2, turn: 1, ...extra } });
  beforeEach(() => { game.combats = [combat]; });

  it("a creature starting its turn inside is struck once for that turn", async () => {
    const h = hazard();
    const t = token();
    expect(await turnStartStrike(h, h.region, event(t))).toBe(true);
    expect(await turnStartStrike(sameHazard(h), h.region, event(t))).toBe(false);
    expect(struck).toHaveLength(1);
  });

  it("a turn passed over (skipped) strikes nobody", async () => {
    expect(await turnStartStrike(hazard(), hazard().region, event(token(), { skipped: true }))).toBe(false);
    expect(struck).toEqual([]);
  });

  it("the same checks as on entry: a creature flying above or too small passes, at turn start as on entry", async () => {
    const flying = token("t1", { _source: { elevation: 30, width: 1 } });
    const tiny = token("t2", { actor: { name: "rat", system: { traits: { size: "tiny" } } } });
    for ( const t of [flying, tiny] ) {
      const h = hazard({ minSize: "sm" });
      expect(await turnStartStrike(h, h.region, event(t))).toBe(false);
    }
    expect(struck).toEqual([]);
  });

  it("a region that is not the hazard's own area: nothing", async () => {
    const h = hazard();
    expect(await turnStartStrike(h, { elevation: { bottom: 0 } }, event(token()))).toBe(false);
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
