/**
 * The private messages about a deleted trap (runtime/gm-message.mjs): what is stored gives no name, the GM's client writes the names and
 * the buttons when the message is drawn — also after a reload, when Foundry draws the chat before "ready".
 */
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { installFakeFoundry, FakeCollection, chat } from "./fake-foundry.mjs";

installFakeFoundry();
const DAS = "darsh-loot", store = new Map();
globalThis.sessionStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => { store.set(key, value); }, removeItem: key => { store.delete(key); } };
const hooks = {};
Hooks.on = (name, fn) => { (hooks[name] ??= []).push(fn); };
const { fillMessage, sendBare } = await import("../module/scripts/runtime/gm-message.mjs");
const { registerTrapDeleteInit } = await import("../module/scripts/runtime/trap-delete.mjs");
const { registerTrapCopiesInit, tellCopies } = await import("../module/scripts/runtime/trap-copies.mjs");
registerTrapDeleteInit();
registerTrapCopiesInit();

/** A drawn message, as far as these hooks read it: its content, and the buttons found in it. */
function drawn(content="<p>bare</p>") {
  const box = { innerHTML: content }, found = new Map();
  const all = selector => {
    const name = selector.split(".").at(-1);
    return [...box.innerHTML.matchAll(/<button[^>]*class="([^"]+)"(?: data-do="(\w+)")?/g)].filter(m => m[1] === name).map(m => {
      if ( !found.has(m[0]) ) found.set(m[0], { dataset: { do: m[2] }, disabled: false, addEventListener() {} });
      return found.get(m[0]);
    });
  };
  return { box, querySelector: s => ((s === ".message-content") ? box : (all(s)[0] ?? null)), querySelectorAll: all };
}
const draw = (flags, html=drawn()) => {
  for ( const fn of hooks.renderChatMessageHTML ) fn({ getFlag: (scope, key) => ((scope === DAS) ? flags[key] : undefined) }, html);
  return html;
};
const copy = { version: 1, name: "SECRET darts", x: 0, y: 0, token: JSON.stringify({ _id: "old" }), region: null, made: {}, named: [], pending: null };
const scene = copies => ({ id: "crypt", name: "Crypt", regions: [], tokens: [], getFlag: (_s, key) => ({ trapBackups: copies })[key] });

beforeEach(() => {
  chat.length = 0;
  store.clear();
  game.user.isGM = true;
  game.i18n.format = (key, data) => `${key} ${JSON.stringify(data ?? {})}`;
  game.scenes = new FakeCollection([["crypt", scene({ z1: copy })]]);
});

describe("a message with buttons, filled on the GM's screen", () => {
  it("details and buttons; the details lost: the bare sentence stays; an earlier version's message: left as it is", () => {
    const html = drawn();
    fillMessage(html, "button.x", "Deleted: A", '<button class="x">');
    expect(html.box.innerHTML).toBe('<p>Deleted: A</p><button class="x">');
    const lost = drawn();
    fillMessage(lost, "button.x", null, "why");
    expect(lost.box.innerHTML).toBe("<p>bare</p>why");
    const old = drawn('<p>Deleted: B</p><button type="button" class="x">');
    fillMessage(old, "button.x", "Deleted: A", "why");
    expect(old.box.innerHTML).toBe('<p>Deleted: B</p><button type="button" class="x">');
  });
  it("what is stored: the bare sentence and the ids, to this GM alone", async () => {
    await sendBare({ some: { id: "z1" } });
    expect([chat[0].whisper, chat[0].flags[DAS], chat[0].content]).toEqual([[game.user.id], { some: { id: "z1" } }, "<p>DLO.TrapDelete.MessageBare</p>"]);
  });
  it("both hooks are there from \"init\" on: the chat is drawn before \"ready\"", () => {
    const main = readFileSync(new URL("../module/scripts/darsh-loot.mjs", import.meta.url), "utf8");
    const init = main.slice(main.indexOf('Hooks.once("init"'), main.indexOf('Hooks.once("setup"'));
    expect([init.includes("registerTrapDeleteInit();"), init.includes("registerTrapCopiesInit();")]).toEqual([true, true]);
  });
});

describe("the other hook of a drawn message", () => {
  it("an ambience image card enlarges from \"init\" on too", () => {
    const main = readFileSync(new URL("../module/scripts/runtime/handout.mjs", import.meta.url), "utf8");
    const init = main.slice(main.indexOf("function registerHandoutInit"), main.indexOf("export function registerHandout("));
    expect(init).toContain('route("renderChatMessageHTML"');
  });
});

describe("notices of one group (feedback.mjs tellGMs)", () => {
  it("added to the one still shown, once each; a closed one is not reopened; without a group, one each", async () => {
    const { tellGMs } = await import("../module/scripts/runtime/feedback.mjs");
    const was = ui.notifications, shown = [];
    ui.notifications = { info: (text, options) => { const n = { text, options }; shown.push(n); return n; }, has: n => shown.includes(n), update: (n, { message }) => { n.text = message; } };
    Object.assign(game.user, { isSelf: true, active: true });
    if ( !game.users.includes(game.user) ) game.users.push(game.user);
    try {
      for ( const text of ["A", "B", "A"] ) tellGMs(text, { permanent: true, group: "x" });
      expect(shown.map(n => n.text)).toEqual(["A<br>B"]);
      shown.length = 0;
      for ( const [text, key] of [["A", "one"], ["A", "two"], ["A", "one"], ["B", "three"], ["C", "three"]] ) tellGMs(text, { permanent: true, group: "x", key });
      expect(shown.map(n => n.text), "two traps with the same words are counted, one told again is not").toEqual(["A (×2)<br>C"]);
      shown.length = 0;
      tellGMs("C", { permanent: true, group: "x" });
      tellGMs("D", { permanent: true });
      expect(shown).toEqual([{ text: "C", options: { permanent: true } }, { text: "D", options: { permanent: true } }]);
    } finally { ui.notifications = was; }
  });
});

describe("the kept copy of a converted trap", () => {
  it("stored without its name; drawn with it and its two buttons", async () => {
    await tellCopies(game.scenes.get("crypt"), [{ id: "z1", name: copy.name }]);
    expect(JSON.stringify(chat)).not.toMatch(/SECRET|trap(?!Delete)/i);
    const html = draw(chat[0].flags[DAS]);
    expect(html.box.innerHTML).toContain("SECRET darts");
    expect(html.querySelectorAll("button.dlo-trap-copy").map(b => [b.dataset.do, b.disabled])).toEqual([["back", false], ["forget", false]]);
  });
  it("written by an earlier version, under its former key: its buttons work", () => {
    const html = draw({ trapCopy: { scene: "crypt", id: "z1" } }, drawn('<p>A</p><button type="button" class="dlo-trap-copy" data-do="back">'));
    expect(html.querySelectorAll("button.dlo-trap-copy").map(b => b.disabled)).toEqual([false]);
  });
  it("the copy gone since: no dead button, the reason; not a GM: nothing written", async () => {
    await tellCopies(game.scenes.get("crypt"), [{ id: "z1" }]);
    const flags = chat[0].flags[DAS];
    game.user.isGM = false;
    expect(draw(flags).box.innerHTML).toBe("<p>bare</p>");
    game.user.isGM = true;
    game.scenes = new FakeCollection([["crypt", scene({})]]);
    const html = draw(flags);
    expect([html.querySelector("button.dlo-trap-copy"), html.box.innerHTML]).toEqual([null, expect.stringMatching(/bare.*TrapConvert.NoCopy/)]);
  });
});

describe("a deletion that could be restored, after a reload", () => {
  const flags = { deletion: { id: "1-1", until: Date.now() + 60000 } };
  it("named, and said to be past restoring: no dead button", () => {
    store.set(`${DAS}.deleted.1-1`, JSON.stringify(["SECRET pit"]));
    const html = draw(flags);
    expect(html.box.innerHTML).toContain("SECRET pit");
    expect(html.box.innerHTML).toContain("TrapDelete.Expired");
    expect(html.querySelector("button.dlo-trap-restore")).toBe(null);
  });
  it("on another browser: the bare sentence, the same reason", () => {
    expect(draw(flags).box.innerHTML).toMatch(/^<p>bare<\/p>.*TrapDelete.Expired/);
  });
});
