/**
 * Lot 5d (TRP-102): the one notice about trap tokens (runtime/trap-notice.mjs) — once per world, from the active GM, to the GMs only, never in
 * the chat; nothing sent nor remembered wrongly when there is nothing to say.
 */
import { describe, it, expect, beforeEach } from "vitest";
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

const notes = [], asked = [];
beforeEach(async () => {
  chat.length = notes.length = asked.length = 0;
  ui.notifications.info = (text, options) => notes.push({ text, permanent: options?.permanent });
  game.user.isGM = true;
  await game.settings.set(DAS, "trapTokensTold", false);
  game.users.length = 0;
  game.users.push(...[["gm", true, true], ["p1", false], ["gm2", true]].map(([id, isGM, isSelf=false]) =>
    ({ id, isGM, isSelf, active: true, query: async (_name, data) => { asked.push([id, data]); } })));
  game.users.activeGM = { isSelf: true };
  game.i18n.format = (key, data) => `${key} ${JSON.stringify(data ?? {})}`;
});

describe("the message about trap tokens", () => {
  it("counts them scene by scene, to the GMs only, once", async () => {
    world(scene("Crypt", 2), scene("Hall", 0), scene("Mill", 1));
    expect(await tellTrapTokens()).toBe(true);
    expect([notes.length, notes[0].permanent, asked.map(([id]) => id), asked[0][1].permanent, chat.length]).toEqual([1, true, ["gm2"], true, 0]);
    const { text } = asked[0][1];
    expect(text).toContain('TrapNotice.Count {"count":3}');
    expect(text).toContain('{"name":"Crypt","count":2}');
    expect(text).toContain('{"name":"Mill","count":1}');
    expect(text).not.toContain("Hall");
    expect(text).not.toContain("TrapNotice.Copies");
    expect(await tellTrapTokens()).toBe(false);
    expect(notes).toHaveLength(1);
  });
  it("names the copies kept", async () => {
    world(scene("Crypt", 0, { z1: copy("Darts") }));
    expect(await tellTrapTokens()).toBe(true);
    expect(asked[0][1].text).toContain('TrapNotice.Copy {"name":"Darts","scene":"Crypt"}');
    expect(asked[0][1].text).not.toContain("TrapNotice.Count");
  });
  it("no trap token: no message, and none later", async () => {
    world(scene("Hall", 0));
    expect(await tellTrapTokens()).toBe(false);
    expect([notes.length, told()]).toEqual([0, true]);
    world(scene("Hall", 1));
    expect(await tellTrapTokens()).toBe(false);
  });
  it("not the active GM: nothing sent, nothing remembered", async () => {
    world(scene("Crypt", 1));
    game.users.activeGM = { isSelf: false };
    expect(await tellTrapTokens()).toBe(false);
    expect([notes.length, told()]).toEqual([0, false]);
  });
});
