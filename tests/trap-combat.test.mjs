/**
 * TRP-151, TRP-166, TRP-172: a trap strikes at once, out of combat and in one, set off by a creature or by hand — no window, no combat
 * created, no pause, nobody Surprised, whatever the two retired settings hold in the world; the turn order is untouched. By hand: who is
 * struck, the creature to click, Advantage or Disadvantage by the keys. Before 2026-12-27 this file
 * held TRP-59 (the end of the combat a trap had started): a trap starts none any more.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { installFakeFoundry, chat } from "./fake-foundry.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";

const pick = vi.fn();
vi.mock("../module/scripts/runtime/pick.mjs", async original => ({ ...(await original()), pickCreature: pick }));
installFakeFoundry();
const { fireTrap, gmFire } = await import("../module/scripts/runtime/traps.mjs");
const { asksWho, favourOf, playsOnNobody, targetModes } = await import("../module/scripts/core/trap-by-hand.mjs");

const used = vi.fn(async () => null), create = vi.fn(), pause = vi.fn(), surprised = vi.fn();
const activity = { id: "a", name: "Dart", type: "damage", use: used };
const item = { name: "Dart", system: { activities: Object.assign(new Map([["a", activity]]), { contents: [activity] }) } };
activity.item = item;
activity.actor = { items: [item] };

let scene, hero, count = 0;
/** A trap's handle on each of the four carriers. */
const handle = kind => ({ kind, doc: {}, uuid: `Scene.s.X.${++count}`, name: "Darts", scene, trap: { ...normalizeTrap({ enabled: true, rearm: "gm" }), actor: "Actor.trap" },
  hidden: { enabled: true, found: false }, source: { doc: null, hidden: {} }, updates: [], async update(changes) { this.updates.push(changes); } });
const running = () => ({ id: "c", started: true, round: 2, turn: 0, scene, nextTurn: vi.fn(), createEmbeddedDocuments: vi.fn() });

beforeEach(() => {
  for ( const fn of [pick, used, create, pause, surprised] ) fn.mockReset();
  activity.type = "damage";
  chat.length = chat.modes.length = 0;
  globalThis.fromUuid = async uuid => ((uuid === "Actor.trap") ? activity.actor : null);
  scene = { id: "s", tokens: [], regions: [], grid: { isGridless: true } };
  hero = { id: "t", uuid: "Scene.s.Token.t", name: "Ann", parent: scene, actor: { uuid: "Actor.ann", type: "character", hasPlayerOwner: true, statuses: new Set(), toggleStatusEffect: surprised, system: { traits: { size: "med" } } },
    _source: { x: 0, y: 0, width: 1, height: 1, elevation: 0 }, getFlag: () => undefined };
  scene.tokens = [hero];
  foundry.documents.Combat = { implementation: { create } };
  Object.assign(game, { combats: [], paused: false, togglePause: pause });
  game.user.targets = new Set();
  // What a world that used the advanced mode still stores: read by nothing.
  game.settings.get = (scope, key) => ({ reach: 5, advancedTraps: true, trapPause: true })[key];
});

describe("TRP-151 — out of combat, a trap strikes at once", () => {
  for ( const kind of ["zone", "container", "door", "token"] ) it(`${kind}: its activity is used; no combat, no pause, nobody Surprised, no window`, async () => {
    const h = handle(kind);
    expect(await fireTrap(h, hero)).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    expect(h.updates[0]).toMatchObject({ armed: false, "hidden.found": true });
    for ( const fn of [create, pause, surprised, pick] ) expect(fn).not.toHaveBeenCalled();
  });

  it("a combat prepared but not started, or running on another scene, is not a running combat here", async () => {
    game.combats = [{ ...running(), started: false }, { ...running(), scene: { id: "other" } }];
    expect(await fireTrap(handle("zone"), hero)).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
  });
});

describe("TRP-166 — in a running combat too", () => {
  for ( const kind of ["zone", "container", "door", "token"] ) it(`${kind}: struck at once, no window; the combat gets no line and keeps its turn`, async () => {
    const combat = running();
    game.combats = [combat];
    expect(await fireTrap(handle(kind), hero)).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    for ( const fn of [pick, create, pause, surprised, combat.nextTurn, combat.createEmbeddedDocuments] ) expect(fn).not.toHaveBeenCalled();
  });

  it("set off by nobody in particular (a lever pulled with no token): not by hand, at once, on nobody — the chat says so (TRP-197)", async () => {
    game.combats = [running()];
    expect(await fireTrap(handle("zone"), null)).toBe(true);
    expect(used).not.toHaveBeenCalled();
    expect(chat).toHaveLength(1);
    expect(pick).not.toHaveBeenCalled();
  });
});

describe("TRP-197 — going off on nobody, whatever set it off: the chat says so", () => {
  /** A trap whose effect area is empty: whoever set it off stands elsewhere. */
  const elsewhere = kind => {
    scene.grid.size = 100;
    return { ...handle(kind), effectRegion: { parent: scene, polygonTree: { testPoint: () => false } } };
  };

  for ( const kind of ["zone", "container", "door", "token"] ) it(`${kind}: set off by a creature standing elsewhere: one line, no roll for no one`, async () => {
    const h = elsewhere(kind);
    expect(await fireTrap(h, hero)).toBe(true);
    expect(h.updates[0]).toMatchObject({ armed: false, "hidden.found": true });
    expect(used).not.toHaveBeenCalled();
    expect(chat.map(m => m.content.includes("DLO.TrapByHand.Nobody"))).toEqual([true]);
  });

  it("somebody hit: the card, never the line", async () => {
    expect(await fireTrap(handle("token"), hero)).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    expect(chat).toHaveLength(0);
  });

  it("a trap that does something without a target still does it; by the GM's hand, the line alone", async () => {
    activity.type = "summon";
    expect(await fireTrap(elsewhere("token"), hero)).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    expect(chat).toHaveLength(1);
    expect(["attack", "check", "damage", "heal", "save"].some(type => playsOnNobody(type, false))).toBe(false);
    expect(["cast", "summon", "utility"].map(type => playsOnNobody(type, false))).toEqual([true, true, true]);
    expect(playsOnNobody("summon", true)).toBe(false);
  });

  for ( const mode of ["gm", "blind", "self"] ) it(`the GM's chat mode is « ${mode} »: the line is public all the same, whatever set the trap off`, async () => {
    const roll = CONFIG.Dice.BasicRoll, own = roll.getMessageMode, get = game.settings.get;
    roll.getMessageMode = () => mode;
    game.settings.get = (scope, key) => ((key === "messageMode") ? mode : get(scope, key));
    try {
      for ( const kind of ["zone", "container", "door", "token"] ) await fireTrap(elsewhere(kind), hero);
      await fireTrap(handle("zone"), null);                       // a lever pulled with no token
      await fireTrap(elsewhere("token"), null, { gm: true });     // the GM's own « Set off »
    } finally {
      roll.getMessageMode = own;
      game.settings.get = get;
    }
    expect(chat.modes).toEqual(Array(6).fill("public"));
    for ( const m of chat ) expect([m.whisper, m.blind]).toEqual([undefined, undefined]);
  });
});

describe("TRP-172 — set off by hand by a GM: no window, in a combat or not", () => {
  const ALT = { altKey: true }, CTRL = { ctrlKey: true };
  /** A trap with a zone holding these creatures. */
  const zoned = tokens => {
    scene.grid.size = 100;
    scene.tokens = tokens;
    return { ...handle("zone"), effectRegion: { parent: scene, polygonTree: { testPoint: () => true } } };
  };
  /** A trap that hits whoever sets it off; the handle is read again once the GM has chosen. */
  const opener = (kind="token") => { const h = handle(kind); h.doc = { flags: {} }; return h; };
  const targeted = () => canvas.tokens.setTargets.mock.calls.at(0)[0];
  const modes = () => used.mock.calls.at(-1)[2]?.data?.flags?.["dnd5e-combat"]?.targetModes;

  beforeEach(() => {
    game.user.isGM = true;
    game.users.activeGM = game.user;
    globalThis.canvas = { ready: true, scene, tokens: { get: () => null, setTargets: vi.fn() } };
  });

  for ( const fighting of [false, true] ) it(`${fighting ? "in a combat" : "out of combat"}: a zone strikes at once whoever is there`, async () => {
    const combat = running();
    game.combats = fighting ? [combat] : [];
    expect(await fireTrap(zoned([hero]), null, { gm: true })).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    expect(targeted()).toEqual(["t"]);
    for ( const fn of [pick, create, pause, surprised, combat.nextTurn, combat.createEmbeddedDocuments] ) expect(fn).not.toHaveBeenCalled();
  });

  it("nobody there: it goes off on nobody, its state changes and the chat says so, without a card", async () => {
    const h = zoned([]);
    expect(await fireTrap(h, null, { gm: true })).toBe(true);
    expect(h.updates[0]).toMatchObject({ armed: false, "hidden.found": true });
    expect(used).not.toHaveBeenCalled();
    expect(chat).toHaveLength(1);
    expect(chat[0].content).toContain("DLO.TrapByHand.Nobody");
  });

  it("the GM's favour is on the trap's attack: the engine inverts a target's own mode, and a save gets none", async () => {
    activity.type = "attack";
    await fireTrap(zoned([hero]), null, { gm: true, choice: { favour: "advantage" } });
    expect(modes()).toEqual([{ token: hero.uuid, mode: "disadvantage" }]);
    await fireTrap(zoned([hero]), null, { gm: true, choice: { favour: "disadvantage" } });
    expect(modes()).toEqual([{ token: hero.uuid, mode: "advantage" }]);
    activity.type = "save";
    await fireTrap(zoned([hero]), null, { gm: true, choice: { favour: "advantage" } });
    expect(modes()).toBeUndefined();
  });

  it("the keys: Alt for Advantage, Ctrl or Cmd for Disadvantage, both or none for neither", () => {
    expect([ALT, CTRL, { metaKey: true }, { ...ALT, ...CTRL }, {}, null].map(favourOf)).toEqual(["advantage", "disadvantage", "disadvantage", null, null, null]);
    expect(targetModes(null, "attack", ["a"])).toEqual({});
  });

  it("who has to be pointed at: only for a trap that hits whoever sets it off", () => {
    const none = { hazard: false, zone: false, area: false, around: false };
    expect(asksWho(none)).toBe(true);
    for ( const key of Object.keys(none) ) expect(asksWho({ ...none, [key]: true }), key).toBe(false);
  });

  it("the GM's targets are struck with no question; without any, the creature clicked; given up, nothing goes off", async () => {
    const { victimsByHand } = await import("../module/scripts/runtime/trap-by-hand.mjs");
    game.user.targets = new Set([{ document: hero }]);
    expect(await victimsByHand(opener())).toEqual([hero]);
    expect(pick).not.toHaveBeenCalled();
    game.user.targets = new Set();
    pick.mockResolvedValueOnce({ document: hero });
    expect(await victimsByHand(opener("door"))).toEqual([hero]);
    pick.mockResolvedValueOnce(null);
    const h = opener("container");
    expect(await gmFire(h)).toBe(false);
    expect(h.updates).toEqual([]);
    expect(used).not.toHaveBeenCalled();
  });

  it("nothing to ask: a trap with its own zone, or with no trap chosen; nobody to point at on another scene", async () => {
    const { victimsByHand } = await import("../module/scripts/runtime/trap-by-hand.mjs");
    expect(await victimsByHand(zoned([hero]))).toBeUndefined();
    const narrated = opener();
    narrated.trap.actor = null;
    expect(await victimsByHand(narrated)).toBeUndefined();
    canvas.scene = { id: "elsewhere" };
    expect(await victimsByHand(opener())).toEqual([]);
    expect(pick).not.toHaveBeenCalled();
  });
});
