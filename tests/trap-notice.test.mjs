/**
 * Lot 5d (TRP-102): the one message about trap tokens (runtime/trap-notice.mjs) — once per world, from the active GM, to the GMs only;
 * nothing sent nor remembered wrongly when there is nothing to say or when the message fails.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { installFakeFoundry, FakeCollection, chat } from "./fake-foundry.mjs";

installFakeFoundry();
const { tellTrapTokens } = await import("../module/scripts/runtime/trap-notice.mjs");
const DAS = "darsh-loot";

const token = (id, trap) => ({ id, documentName: "Token", actor: null, getFlag: (_s, key) => ({ trap: trap ? { enabled: true } : undefined })[key], flags: {} });
const scene = (name, traps, copies={}) => ({ id: name, name, regions: [], getFlag: (_s, key) => ({ trapBackups: copies })[key],
  tokens: [...Array(traps)].map((_, i) => token(`t${i}`, true)).concat(token("npc", false)) });
const copy = name => ({ version: 1, name, x: 0, y: 0, token: JSON.stringify({ _id: "old" }), region: null, made: {}, named: [], pending: null });
const world = (...scenes) => { game.scenes = new FakeCollection(scenes.map(s => [s.id, s])); };
const told = () => game.settings.get(DAS, "trapTokensTold");

beforeEach(async () => {
  chat.length = 0;
  await game.settings.set(DAS, "trapTokensTold", false);
  game.users.length = 0;
  game.users.push({ id: "gm", isGM: true }, { id: "p1", isGM: false }, { id: "gm2", isGM: true });
  game.users.activeGM = { isSelf: true };
  game.i18n.format = (key, data) => `${key} ${JSON.stringify(data ?? {})}`;
});

describe("the message about trap tokens", () => {
  it("counts them scene by scene, to the GMs only, once", async () => {
    world(scene("Crypt", 2), scene("Hall", 0), scene("Mill", 1));
    expect(await tellTrapTokens()).toBe(true);
    expect(chat).toHaveLength(1);
    expect(chat[0].whisper).toEqual(["gm", "gm2"]);
    expect(chat[0].content).toContain('TrapNotice.Count {"count":3}');
    expect(chat[0].content).toContain('{"name":"Crypt","count":2}');
    expect(chat[0].content).toContain('{"name":"Mill","count":1}');
    expect(chat[0].content).not.toContain("Hall");
    expect(chat[0].content).not.toContain("TrapNotice.Copies");
    expect(await tellTrapTokens()).toBe(false);
    expect(chat).toHaveLength(1);
  });
  it("names the copies kept", async () => {
    world(scene("Crypt", 0, { z1: copy("Darts") }));
    expect(await tellTrapTokens()).toBe(true);
    expect(chat[0].content).toContain('TrapNotice.Copy {"name":"Darts","scene":"Crypt"}');
    expect(chat[0].content).not.toContain("TrapNotice.Count");
  });
  it("no trap token: no message, and none later", async () => {
    world(scene("Hall", 0));
    expect(await tellTrapTokens()).toBe(false);
    expect([chat.length, told()]).toEqual([0, true]);
    world(scene("Hall", 1));
    expect(await tellTrapTokens()).toBe(false);
  });
  it("sent by a GM who left before noting it: noted, not sent again", async () => {
    world(scene("Crypt", 1));
    game.messages.set("m", { getFlag: (_s, key) => ((key === "trapNotice") ? true : undefined) });
    expect(await tellTrapTokens()).toBe(false);
    expect([chat.length, told()]).toEqual([0, true]);
    game.messages.clear();
  });
  it("not the active GM: nothing sent, nothing remembered", async () => {
    world(scene("Crypt", 1));
    game.users.activeGM = { isSelf: false };
    expect(await tellTrapTokens()).toBe(false);
    expect([chat.length, told()]).toEqual([0, false]);
  });
  it("a message that fails is tried again at the next load", async () => {
    world(scene("Crypt", 1));
    const spy = vi.spyOn(ChatMessage.implementation, "create").mockRejectedValueOnce(new Error("offline"));
    await expect(tellTrapTokens()).rejects.toThrow("offline");
    expect(told()).toBe(false);
    spy.mockRestore();
    expect(await tellTrapTokens()).toBe(true);
  });
});
