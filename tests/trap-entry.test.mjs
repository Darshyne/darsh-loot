/** TRP-207: the line « Trap » in dnd5e's « Create Actor » dialog — for whom, where, what it stops —, and the window it opens: one at a time, kept when the creation fails. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
installFakeFoundry();
const RENDER_STATES = { ERROR: -3, CLOSING: -2, CLOSED: -1, NONE: 0, RENDERING: 1, RENDERED: 2 };
foundry.applications.api = { DialogV2: {}, HandlebarsApplicationMixin: base => base, ApplicationV2: class {
  static RENDER_STATES = RENDER_STATES;
  state = 0;
  get rendered() { return this.state === 2; }
  async render() { this.state = 2; return this; }
  async close() { this.state = -1; this._onClose({}); return this; }
  bringToFront() {}
  _onClose() {}
} };
CONFIG.DND5E = { ...CONFIG.DND5E, abilities: { dex: { label: "Dexterity" } }, damageTypes: { piercing: { label: "Piercing" } }, conditionTypes: { prone: { name: "Prone" } } };
const { addEditEntry, addTrapLine, openTrapCreator } = await import("../module/scripts/runtime/trap-creator.mjs");
const { CREATOR_STEPS } = await import("../module/scripts/core/trap-creator.mjs");
const { TrapCreator } = await import("../module/scripts/apps/trap-creator.mjs");

/** The dialog as far as the line needs it: a list of labels, one radio chosen, two fields. */
function dialog(labels=["Group", "NPC", "Vehicle"]) {
  const list = { children: labels.map(textContent => ({ textContent })), insertBefore(li, before) {
    const at = before ? this.children.indexOf(before) : this.children.length;
    this.children.splice(at, 0, Object.assign(li, { textContent: "DLO.TrapCreator.Entry" }));
  } };
  const on = {}, fields = { name: { value: "Pit", placeholder: "" }, folder: { value: "f1" } };
  const element = { dataset: {}, chosen: "npc", list, fields, on, addEventListener: (type, fn) => { (on[type] ??= []).push(fn); }, querySelector(sel) {
    if ( sel.includes(":checked") ) return { value: this.chosen };
    if ( sel.includes('value="das-trap"') ) return list.children.some(li => li.innerHTML) ? {} : null;
    if ( sel.includes('"type"') ) return labels.length ? { closest: () => list } : null;
    return sel.includes('"name"') ? fields.name : fields.folder;
  } };
  return element;
}
const app = over => ({ options: { documentType: { documentName: "Actor" }, types: undefined, createOptions: {}, ...over }, close: vi.fn(async () => {}) });
const event = target => ({ target, preventDefault: vi.fn(), stopPropagation: vi.fn() });
const names = el => el.list.children.map(li => li.textContent);

beforeEach(() => {
  TrapCreator.instance = null;
  game.user.isGM = true;
  game.folders = new Map([["f1", { type: "Actor", name: "Traps" }], ["j1", { type: "JournalEntry" }]]);
  globalThis.document = { createElement: () => ({ dataset: {} }) };
  ui.notifications.warn = vi.fn();
  ui.notifications.error = vi.fn();
});

describe("the line", () => {
  it("is put at its alphabetical place, once, even when the dialog is drawn again", () => {
    const el = dialog(["Alpha", "Zeta"]), a = app();
    addTrapLine(a, el);
    addTrapLine(a, el);
    expect(names(el)).toEqual(["Alpha", "DLO.TrapCreator.Entry", "Zeta"]);
    el.list.children = el.list.children.filter(li => !li.innerHTML);   // drawn again: dnd5e's list is new, the listeners are still there
    addTrapLine(a, el);
    expect(names(el)).toHaveLength(3);
    expect([el.on.submit.length, el.on.change.length]).toEqual([1, 1]);
  });
  it.each([["an item's dialog", { documentType: { documentName: "Item" } }], ["a dialog narrowed to some types", { types: ["npc"] }], ["a compendium's", { createOptions: { pack: "world.x" } }],
    ["one made inside another document", { createOptions: { parent: {} } }]])("is not in %s", (what, options) => {
    const el = dialog();
    addTrapLine(app(options), el);
    expect(names(el)).toHaveLength(3);
  });
  it("is the GM's only, and a dialog without a list is left alone", () => {
    expect(() => addTrapLine(app(), dialog([]))).not.toThrow();
    game.user.isGM = false;
    const el = dialog();
    addTrapLine(app(), el);
    expect(names(el)).toHaveLength(3);
    expect(openTrapCreator({ name: "Pit" })).toBe(null);
  });
  it("another type goes on to dnd5e; « Trap » is stopped and opens the window with the name and the folder", async () => {
    const el = dialog(), a = app();
    addTrapLine(a, el);
    const npc = event({ name: "type" });
    el.on.submit[0](npc);
    el.on.change[0](npc);
    expect([npc.preventDefault.mock.calls.length, npc.stopPropagation.mock.calls.length, a.close.mock.calls.length]).toEqual([0, 0, 0]);
    el.chosen = "das-trap";
    const trap = event({ name: "type" });
    el.on.change[0](trap);
    expect([trap.stopPropagation.mock.calls.length, el.fields.name.placeholder]).toEqual([1, "DLO.TrapCreator.Entry"]);
    el.on.submit[0](trap);
    await vi.waitFor(() => expect(TrapCreator.instance?.draft).toMatchObject({ name: "Pit", folder: "f1" }));
    expect([trap.preventDefault.mock.calls.length, a.close.mock.calls.length]).toEqual([1, 1]);
  });
});

describe("« Edit the trap »", () => {
  const actor = over => ({ documentName: "Actor", type: "npc", uuid: "Actor.a", id: "a", pack: null, system: { details: { type: { value: "custom", custom: "Trap" } } }, flags: {}, items: [], getFlag: (_, key) => over?.flags?.[key], canUserModify: () => true, ...over });
  const entry = made => {
    const options = [];
    game.actors = new Map([["a", made]]);
    addEditEntry({ collection: game.actors }, options);
    return options[0]?.visible({ closest: () => ({ dataset: { entryId: "a" } }) });
  };
  it("is offered to the GM on a trap actor only", () => {
    expect(entry(actor())).toBe(true);
    expect(entry(actor({ system: { details: { type: { value: "beast" } } } }))).toBe(false);
    expect(entry(actor({ canUserModify: () => false }))).toBe(false);
    game.user.isGM = false;
    expect(entry(actor())).toBe(false);
    expect(openTrapCreator({ actor: actor() })).toBe(null);
  });
  it("is not offered on a premium trap's shared copy, nor on the « Simple trap » model: neither by the window's own API", () => {
    for ( const flags of [{ trapCopy: true }, { simpleModel: true }] ) {
      expect(entry(actor({ flags }))).toBe(false);
      expect(openTrapCreator({ actor: actor({ flags }) })).toBe(null);
    }
  });
  it("is not in another sidebar nor a compendium's window, and the window refuses what is not a trap of this world", () => {
    const options = [];
    for ( const collection of [new Map(), { documentName: "Actor", pack: "x.y" }] ) addEditEntry({ documentName: "Actor", collection }, options);
    expect(options).toEqual([]);
    expect([openTrapCreator({ actor: actor({ type: "character" }) }), openTrapCreator({ actor: actor({ pack: "x.y" }) })]).toEqual([null, null]);
  });
});

describe("the window", () => {
  const submit = window => TrapCreator.DEFAULT_OPTIONS.form.handler.call(window);
  const done = vi.fn();
  let blocked = "";
  const show = (make, given={ name: "Pit" }) => TrapCreator.show({ make, done, noScene: () => blocked, given });
  const place = window => TrapCreator.DEFAULT_OPTIONS.actions.createAndPlace.call(window);

  it("a folder that is not an actors' one, or is gone, is not taken", () => {
    expect(openTrapCreator({ folder: "j1" }).draft.folder).toBe(null);
    TrapCreator.instance = null;
    expect(openTrapCreator({ folder: "gone" }).draft.folder).toBe(null);
  });
  it("asked for again while open or being drawn: the same one, and the GM is told", async () => {
    const first = show(async () => {});
    first.state = RENDER_STATES.RENDERING;
    expect(show(async () => {}, { name: "Other" })).toBe(first);
    first.state = RENDER_STATES.RENDERED;
    expect(show(async () => {}, { name: "Other" }).draft.name).toBe("Pit");
    expect(ui.notifications.warn).toHaveBeenCalledTimes(2);
    first.state = RENDER_STATES.CLOSING;
    expect(show(async () => {})).not.toBe(first);
  });
  it("nothing changed in it and the creation fails: it stays, and « Create » can be pressed again", async () => {
    let fails = true;
    const make = vi.fn(async () => { if ( fails ) throw new Error("refused"); return "the actor"; });
    const window = show(make);
    for ( let k = 1; k < CREATOR_STEPS.length; k++ ) await submit(window);
    expect([window.at, window.touched, make.mock.calls.length]).toEqual(["check", false, 0]);
    await submit(window);
    expect([window.rendered, window.busy, ui.notifications.error.mock.calls.length]).toEqual([true, false, 1]);
    fails = false;
    await submit(window);
    expect([make.mock.calls.length, window.rendered, TrapCreator.instance]).toEqual([2, false, null]);
    expect(done.mock.calls).toEqual([["the actor", false, window.draft]]);
  });
  it("« Create and place »: made once, closed, then placed; nothing is made without a scene", async () => {
    done.mockClear();
    const make = vi.fn(async () => "the actor"), window = show(make);
    blocked = "no scene";
    ui.notifications.warn.mockClear();
    await place(window);
    expect([make.mock.calls.length, ui.notifications.warn.mock.calls]).toEqual([0, [["no scene"]]]);
    blocked = "";
    await Promise.all([place(window), place(window)]);
    expect([make.mock.calls.length, window.rendered, done.mock.calls]).toEqual([1, false, [["the actor", true, window.draft]]]);
  });
});
