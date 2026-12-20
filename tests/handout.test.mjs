/**
 * The ambience image of an object (lot 2, OBJ-35 to OBJ-39): the rules (core/handout.mjs), then showing it and its menu entries
 * (runtime/handout.mjs) on the fake Foundry. The image window, the dialog and the settings forms are played on the bench
 * (tools/scenarios/ambience-image.mjs).
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { installFakeFoundry, FakeCollection, settings, chat } from "./fake-foundry.mjs";
import { handoutMessage, handoutMode, handoutRecipients } from "../module/scripts/core/handout.mjs";

installFakeFoundry();
const { registerHandoutInit, registerHandout, showHandout } = await import("../module/scripts/runtime/handout.mjs");

const IMAGE = { src: "art/door.webp", caption: "A door of black oak" };
const sent = [], windows = [], sounds = [], notes = [];
const user = (id, { isGM=false, active=true, answer=true }={}) => ({ id, name: id, isGM, active,
  query: async (name, data) => { sent.push({ to: id, name, data }); if ( answer instanceof Error ) throw answer; return answer; } });
const carrier = (handout, data={}) => ({ ...data, getFlag: (_scope, key) => ((key === "handout") ? handout : data.flags?.[key]) });
const request = (data, from) => CONFIG.queries["darsh-loot.handoutShow"](data, { user: from });
const menu = (hook, context) => { const entries = []; Hooks.callAll(`dnd5e-combat.${hook}`, entries, context); return entries; };

beforeAll(() => {
  foundry.applications.apps.ImagePopout = class { constructor(options) { windows.push(options); } render() { return this; } };
  foundry.audio.AudioHelper.play = (data, broadcast) => { sounds.push({ src: data.src, broadcast }); };
  foundry.helpers.media.VideoHelper.hasVideoExtension = src => /\.(webm|mp4)$/.test(src);
  registerHandoutInit();
  registerHandout();
});
beforeEach(() => {
  for ( const list of [sent, windows, sounds, notes, chat] ) list.length = 0;
  game.user = { id: "gm", isGM: true, name: "GM" };
  game.users.splice(0, game.users.length, user("gm", { isGM: true }), user("ana"), user("bob"), user("zoe", { active: false }));
  settings.handoutMode = "screen";
  ui.notifications = { info: text => notes.push(["info", text]), warn: text => notes.push(["warn", text]) };
});

describe("rules", () => {
  it("no image: nothing to show, and nothing stands in for it", () => {
    for ( const raw of [undefined, null, {}, { caption: "alone" }, { src: "  " }, { src: 3 }] ) expect(handoutMessage(raw)).toBe(null);
  });
  it("only the image and the caption leave the GM's client", () => {
    expect(handoutMessage({ ...IMAGE, name: "Trapped chest", uuid: "Scene.x", dc: 15 })).toEqual(IMAGE);
    expect(handoutMessage({ src: "a.webp" })).toEqual({ src: "a.webp", caption: "" });
  });
  it("an unknown mode falls back; recipients are connected players only", () => {
    expect([handoutMode("chat"), handoutMode("shout"), handoutMode(undefined, "chat")]).toEqual(["chat", "screen", "chat"]);
    expect(handoutRecipients(game.users).map(u => u.id)).toEqual(["ana", "bob"]);
    expect(handoutRecipients(game.users, ["bob", "zoe", "gm"]).map(u => u.id)).toEqual(["bob"]);
  });
});

describe("showing on screen", () => {
  it("every connected player receives it; the GM is told, and sees nothing unless asked", async () => {
    expect(await showHandout(carrier(IMAGE))).toBe(2);
    expect(sent).toEqual(["ana", "bob"].map(to => ({ to, name: "darsh-loot.handoutShow", data: IMAGE })));
    expect([windows.length, chat.length, notes[0][0]]).toEqual([0, 0, "info"]);
    await showHandout(carrier(IMAGE), { self: true });
    expect(windows).toEqual([{ src: IMAGE.src, window: { title: IMAGE.caption } }]);
  });
  it("only the ticked player receives it", async () => {
    expect(await showHandout(carrier(IMAGE), { users: ["bob"] })).toBe(1);
    expect(sent.map(s => s.to)).toEqual(["bob"]);
  });
  it("a client that does not answer is named to the GM and not counted", async () => {
    game.users.splice(1, 1, user("ana", { answer: new Error("timeout") }));
    expect(await showHandout(carrier(IMAGE))).toBe(1);
    expect(notes.map(n => n[0])).toEqual(["info", "warn"]);
  });
  it("nobody connected, or no image: a warning, nothing sent", async () => {
    expect(await showHandout(carrier(undefined))).toBe(0);
    game.users.splice(1, 2);
    expect(await showHandout(carrier(IMAGE))).toBe(0);
    expect([sent.length, chat.length, notes.map(n => n[0])]).toEqual([0, 0, ["warn", "warn"]]);
  });
  it("from a player's client: refused, nothing sent", async () => {
    game.user = { id: "ana", isGM: false };
    expect(await showHandout(carrier(IMAGE))).toBe(0);
    expect(await showHandout(carrier(IMAGE), { mode: "chat" })).toBe(0);
    expect([sent.length, chat.length, windows.length]).toEqual([0, 0, 0]);
  });
});

describe("receiving it", () => {
  it("from a GM: the image window, titled with the caption, and a sound on this client alone", () => {
    expect(request(IMAGE, { isGM: true })).toBe(true);
    expect(windows).toEqual([{ src: IMAGE.src, window: { title: IMAGE.caption } }]);
    expect(sounds.map(s => s.broadcast)).toEqual([false]);
  });
  it("without a caption: « Illustration », never the object's name", () => {
    request({ src: "a.webp", name: "Trapped chest" }, { isGM: true });
    expect(windows[0].window.title).toBe("DLO.Handout.Untitled");
  });
  it("from a player, or without an image: refused", () => {
    expect(request(IMAGE, { isGM: false })).toBe(false);
    expect(request(IMAGE, undefined)).toBe(false);
    expect(request({ caption: "x" }, { isGM: true })).toBe(false);
    expect([windows.length, sounds.length]).toEqual([0, 0]);
  });
});

describe("showing in the chat", () => {
  it("the world setting is the default; everyone: a public card", async () => {
    settings.handoutMode = "chat";
    await showHandout(carrier(IMAGE));
    expect(chat).toHaveLength(1);
    expect(chat[0].whisper).toEqual([]);
    expect(chat[0].flags).toEqual({ "darsh-loot": { handout: true } });
    expect(chat[0].content).toContain(IMAGE.src);
    expect(sent).toEqual([]);
  });
  it("some players: whispered to them; nobody left: nothing, not a public card", async () => {
    await showHandout(carrier(IMAGE), { mode: "chat", users: ["bob"] });
    expect(chat[0].whisper).toEqual(["bob"]);
    expect(await showHandout(carrier(IMAGE), { mode: "chat", users: [] })).toBe(0);
    expect(await showHandout(carrier(IMAGE), { mode: "chat", users: ["zoe"] })).toBe(0);
    expect(chat).toHaveLength(1);
  });
  it("the card makes a sound only where it can be read, and only when fresh", () => {
    const card = data => ({ getFlag: (_s, key) => key === "handout", visible: true, timestamp: Date.now(), ...data });
    Hooks.callAll("createChatMessage", card({ visible: false }));
    Hooks.callAll("createChatMessage", card({ timestamp: Date.now() - 60000 }));
    expect(sounds).toEqual([]);
    Hooks.callAll("createChatMessage", card({}));
    expect(sounds).toHaveLength(1);
  });
});

describe("right-click menu", () => {
  const behavior = (type, handout, data={}) => carrier(handout, { type: `darsh-loot.${type}`, documentName: "RegionBehavior", system: {}, ...data });
  const region = (behaviors, inside=true) => ({ documentName: "Region", viewed: true, polygonTree: { testPoint: () => inside }, behaviors });
  const cell = (...regions) => { canvas.scene = { regions, walls: [], tokens: new FakeCollection() }; return menu("groundMenu", { token: null, point: { x: 1, y: 1 } }); };
  const door = handout => menu("doorMenu", { token: null, wall: { document: carrier(handout, { documentName: "Wall", door: 1 }) } });
  const token = (handout, enabled) => menu("tokenMenu", { token: null, target: { document: carrier(handout, { documentName: "Token", flags: { trap: { enabled } } }) } });

  it("a cell, a door, a trap token with an image: one entry, with no token in hand", () => {
    expect(cell(region([behavior("container", IMAGE)]))).toHaveLength(1);
    expect(door(IMAGE)).toHaveLength(1);
    expect(token(IMAGE, true)).toHaveLength(1);
  });
  it("without an image: no entry", () => {
    expect([cell(region([behavior("container")])), door(undefined), token({ src: "" }, true)]).toEqual([[], [], []]);
  });
  it("elsewhere, switched off, or not a trap token: no entry", () => {
    expect(cell(region([behavior("container", IMAGE)], false), region([behavior("container", IMAGE, { disabled: true })]))).toEqual([]);
    expect(token(IMAGE, false)).toEqual([]);
  });
  it("two images on one cell: two entries, told apart by name", () => {
    expect(cell(region([behavior("container", IMAGE)]), region([behavior("container", IMAGE)])).map(e => e.label))
      .toEqual(["DLO.Handout.MenuNamed", "DLO.Handout.MenuNamed"]);
  });
  it("a player: never", () => {
    game.user = { id: "ana", isGM: false };
    expect([cell(region([behavior("container", IMAGE)])), door(IMAGE), token(IMAGE, true)]).toEqual([[], [], []]);
  });
});
