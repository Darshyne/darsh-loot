/**
 * The GM's own requests about a trap (TRP-112, TRP-113), at the active GM: a player's is refused and changes nothing; a GM's release is
 * told to every GM, once, and only when it set a rule aside.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry, documents, chat } from "./fake-foundry.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";

installFakeFoundry();
const { registerTrapRelease } = await import("../module/scripts/runtime/trap-release.mjs");
const { registerTrapReady } = await import("../module/scripts/runtime/trap-ready.mjs");
const { startRun, trapPlaying } = await import("../module/scripts/runtime/trap-playing.mjs");
const { trapHandle } = await import("../module/scripts/adapter/trapped.mjs");
registerTrapRelease();
registerTrapReady();

const UUID = "Scene.s.Region.r.RegionBehavior.c";
const query = (name, payload, user) => CONFIG.queries[`darsh-loot.${name}`](payload, { user });
const player = { isGM: false, name: "Ann" }, gm = { isGM: true, name: "Bob" };
let chest;

beforeEach(() => {
  documents.clear();
  chat.length = 0;
  game.combats = new Map();
  const region = { name: "Chest", parent: {} };
  chest = { uuid: UUID, documentName: "RegionBehavior", type: "darsh-loot.container", region, parent: region,
    system: { displayName: "Chest", trap: normalizeTrap({ enabled: true }) }, getFlag: () => undefined };
  documents.set(UUID, chest);
});

describe("a player's request", () => {
  it("to release a chest: refused, still held", async () => {
    const end = startRun("fire", UUID);
    await expect(query("releaseTrap", { target: UUID }, player)).rejects.toThrow("DLO.TrapCreate.GmOnly");
    expect(trapPlaying(trapHandle(chest))).toBe(true);
    expect(chat).toHaveLength(0);
    end();
  });

  it("to copy a compendium trap actor: refused, nothing made", async () => {
    let made = 0;
    Actor.implementation = { create: async () => { made++; } };
    documents.set("Compendium.p.Actor.a", { pack: "p", uuid: "Compendium.p.Actor.a", items: [{ system: { activities: new Map([["a", {}]]) } }] });
    await expect(query("trapActorCopy", { uuid: "Compendium.p.Actor.a" }, player)).rejects.toThrow("DLO.TrapCreate.GmOnly");
    expect(made).toBe(0);
  });
});

describe("a GM's release", () => {
  it("is told to the GMs, outside the chat; not when nothing was held, nor as part of a reset", async () => {
    const notes = [], here = { id: "here", isGM: true, active: true, query: async (_name, { text }) => { notes.push(text); } };
    game.users.push(here);
    await query("releaseTrap", { target: UUID }, gm);
    expect(notes).toHaveLength(0);
    const end = startRun("fire", UUID);
    await query("releaseTrap", { target: UUID }, gm);
    expect(trapPlaying(trapHandle(chest))).toBe(false);
    expect([notes.length, chat.length]).toEqual([1, 0]);
    end();
    const again = startRun("fire", UUID);
    await query("releaseTrap", { target: UUID, reset: true }, gm);
    expect([notes.length, chat.length]).toEqual([1, 0]);
    game.users.splice(game.users.indexOf(here), 1);
    again();
  });
});
