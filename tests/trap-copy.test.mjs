/**
 * TRP-111, TRP-112: the world copy of a compendium trap actor (adapter/trap-actor.mjs) and what a trap plays (runtime/trap-ready.mjs).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry, documents, chat } from "./fake-foundry.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";

installFakeFoundry();
const { trapActivity } = await import("../module/scripts/runtime/trap-ready.mjs");

const activity = { id: "a", name: "Dart" };
const item = { system: { activities: Object.assign(new Map([["a", activity]]), { contents: [activity] }) } };
let actors, folders, created;
CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE = 0;
const actor = ({ id, source=null, items=[item], copy=false, pack=null }) => ({ id, uuid: pack ? `Compendium.${pack}.Actor.${id}` : `Actor.${id}`, pack, items,
  _stats: { compendiumSource: source }, getFlag: (_m, key) => ((key === "trapCopy") ? copy : undefined) });
const trap = uuid => ({ trap: { ...normalizeTrap({ enabled: true }), actor: uuid } });
const later = () => new Promise(r => setTimeout(r, 5));

beforeEach(() => {
  documents.clear();
  chat.length = 0;
  actors = [];
  folders = [];
  created = [];
  game.actors = { filter: f => actors.filter(f), find: f => actors.find(f), fromCompendium: a => ({ from: a, ownership: { default: 2, someone: 3 } }) };
  game.folders = folders;
  game.users.activeGM = { isSelf: true };
  foundry.utils.mergeObject = Object.assign;
  globalThis.Folder = { create: async data => { await later(); const f = { id: `f${folders.length}`, ...data, getFlag: (_m, key) => data.flags["darsh-loot"][key] }; folders.push(f); return f; } };
  Actor.implementation = { create: async data => {
    created.push(data);
    await later();
    const made = actor({ id: `copy${actors.length}`, source: data.from.uuid, items: data.from.items, copy: true });
    actors.push(made);
    documents.set(made.uuid, made);
    return made;
  } };
});
const inPack = (id, items) => { const a = actor({ id, items, pack: "p.traps" }); documents.set(a.uuid, a); return a; };

describe("a trap actor in a compendium", () => {
  it("with nothing to play: never copied, however many times the trap is set off", async () => {
    const empty = inPack("empty", []);
    for ( let i = 0; i < 3; i++ ) expect(await trapActivity(trap(empty.uuid))).toEqual({ activity: null, reason: "empty" });
    expect(actors).toHaveLength(0);
  });

  it("is copied once, two traps at once included", async () => {
    const dart = inPack("dart");
    const both = await Promise.all([trapActivity(trap(dart.uuid)), trapActivity(trap(dart.uuid))]);
    expect(both.every(r => r.activity === activity)).toBe(true);
    await trapActivity(trap(dart.uuid));
    expect(actors).toHaveLength(1);
  });

  it("the copy gives the players no right, whatever the compendium's actor gave", async () => {
    await trapActivity(trap(inPack("dart").uuid));
    expect(created[0].ownership).toEqual({ default: 0 });
  });

  it("our copy emptied by the GM: said empty, no second copy", async () => {
    const dart = inPack("dart");
    actors.push(actor({ id: "c", source: dart.uuid, items: [], copy: true }));
    expect((await trapActivity(trap(dart.uuid))).reason).toBe("empty");
    expect(actors).toHaveLength(1);
  });

  it("imported by hand and renamed, or changed: reused; both, it is another trap, and a copy is made", async () => {
    const dart = Object.assign(inPack("dart"), { name: "Darts", toObject: () => ({ items: [], system: { attributes: { hp: { max: 10 } } } }) });
    game.actors.fromCompendium = a => ({ from: a, ownership: {}, ...a.toObject() });
    const byHand = (name, max) => Object.assign(actor({ id: name, source: dart.uuid }), { name, toObject: () => ({ items: [], system: { attributes: { hp: { max } } } }) });
    for ( const [name, max, made] of [["Mine", 10, 0], ["Darts", 30, 0], ["Spears", 30, 1]] ) {
      actors = [byHand(name, max)]; created = [];
      await trapActivity(trap(dart.uuid));
      expect([name, created.length]).toEqual([name, made]);
    }
  });

  it("two different actors at once: one folder", async () => {
    await Promise.all([inPack("one"), inPack("two")].map(a => trapActivity(trap(a.uuid))));
    expect(actors).toHaveLength(2);
    expect(folders).toHaveLength(1);
  });

  it("its module turned off: the world copy still plays; with none, « gone »", async () => {
    const uuid = "Compendium.off.traps.Actor.dart";
    expect(await trapActivity(trap(uuid))).toEqual({ activity: null, reason: "gone" });
    actors.push(actor({ id: "c", source: uuid, copy: true }));
    expect((await trapActivity(trap(uuid))).activity).toBe(activity);
  });
});
