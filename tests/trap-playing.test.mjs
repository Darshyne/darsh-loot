/**
 * TRP-113: what holds a chest closed while its trap is being played (runtime/trap-playing.mjs), and the pass of a trap that rearms at once.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";

installFakeFoundry();
const { startRun, trapPlaying, releaseTrap, waitForTurn, givePass, usePass, refuseWhilePlaying } = await import("../module/scripts/runtime/trap-playing.mjs");

const UUID = "Scene.s.Region.r.RegionBehavior.c";
const handle = (trap={}) => ({ kind: "container", uuid: UUID, trap: { ...normalizeTrap({ enabled: true, rearm: "time" }), delay: 0, triggeredAt: 60, ...trap } });
const ann = { uuid: "Token.a" }, bob = { uuid: "Token.b" };

// Whatever the last test left is given up; going off anew forgets that a GM let the chest open.
beforeEach(() => { releaseTrap(UUID); startRun("fire", UUID)(); game.combats = new Map(); });

describe("a trap being played", () => {
  it("is playing from its start to its end, once at a time", () => {
    const end = startRun("fire", UUID);
    expect(trapPlaying(handle())).toBe(true);
    expect(startRun("fire", UUID)).toBe(null);
    end();
    expect(trapPlaying(handle())).toBe(false);
  });

  it("taken out of play meanwhile, it holds nothing closed any more", () => {
    const end = startRun("judge", UUID);
    expect(trapPlaying(handle())).toBe(true);
    expect(trapPlaying(handle({ masked: true }))).toBe(false);
    end();
  });

  it("given up, then played again: the first run's late end does not end the second", () => {
    const first = startRun("fire", UUID);
    releaseTrap(UUID);
    expect(trapPlaying(handle())).toBe(false);
    const second = startRun("fire", UUID);
    first();
    expect(trapPlaying(handle())).toBe(true);
    second();
    expect(trapPlaying(handle())).toBe(false);
  });

  it("waits for its turn until its round is over, or its combat is gone", () => {
    const combat = { id: "c", round: 1 };
    game.combats.set("c", combat);
    waitForTurn(UUID, combat);
    expect(trapPlaying(handle())).toBe(true);
    combat.round = 2;
    expect(trapPlaying(handle())).toBe(false);
    combat.round = 1;
    waitForTurn(UUID, combat);
    game.combats.delete("c");
    expect(trapPlaying(handle())).toBe(false);
  });

  it("released while it waits for its turn: that turn does not close the chest again, the next time it goes off does", () => {
    const combat = { id: "c", round: 1 };
    game.combats.set("c", combat);
    startRun("fire", UUID)();
    waitForTurn(UUID, combat);
    releaseTrap(UUID);
    const judged = startRun("judge", UUID);   // its turn has come, the GM's window is open
    expect(judged).toBeInstanceOf(Function);
    expect(trapPlaying(handle())).toBe(false);
    judged();
    const again = startRun("fire", UUID);
    expect(trapPlaying(handle())).toBe(true);
    again();
  });

  it("nothing is taken by a player meanwhile; a GM may", () => {
    const region = { name: "Chest", parent: {} };
    const doc = { uuid: UUID, documentName: "RegionBehavior", type: "darsh-loot.container", region, parent: region,
      system: { trap: { ...normalizeTrap({ enabled: true }) } }, getFlag: () => undefined };
    const source = { kind: "container", doc, name: "Chest" };
    const end = startRun("judge", UUID);
    expect(() => refuseWhilePlaying(source, { isGM: false })).toThrow("DLO.TrappedTrap.StillPlaying");
    expect(() => refuseWhilePlaying(source, { isGM: true })).not.toThrow();
    expect(() => refuseWhilePlaying({ kind: "corpse", doc }, { isGM: false })).not.toThrow();
    end();
    expect(() => refuseWhilePlaying(source, { isGM: false })).not.toThrow();
  });
});

describe("the pass of a trap that rearms at once", () => {
  it("is used once, by whoever set it off", () => {
    givePass(handle(), ann);
    expect(usePass(handle(), bob)).toBe(false);
    expect(usePass(handle(), ann)).toBe(true);
    expect(usePass(handle(), ann)).toBe(false);
  });

  it("is worth nothing after a reset, a delay set, or another way to rearm — and does not come back", () => {
    for ( const change of [{ triggeredAt: null }, { delay: 5 }, { rearm: "gm" }] ) {
      givePass(handle(), ann);
      expect(usePass(handle(change), ann)).toBe(false);
      expect(usePass(handle(), ann)).toBe(false);
    }
  });

  it("is replaced by the next one to set it off, even nobody (a lever, the GM)", () => {
    givePass(handle(), ann);
    givePass(handle(), bob);
    expect(usePass(handle(), ann)).toBe(false);
    givePass(handle(), ann);
    givePass(handle(), null);
    expect(usePass(handle(), ann)).toBe(false);
  });
});
