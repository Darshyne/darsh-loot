// Lot 4d (pilot's review §1): « Save » after an import creates the file's hand-made actor first; when the save then fails, that
// actor is removed again — no orphan actor is left in the world. Foundry globals are stubbed: only what saveDraft touches.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { saveDraft } from "../module/scripts/runtime/trap-export.mjs";
import { toDraft } from "../module/scripts/core/trap-draft.mjs";

const PENDING = { name: "My darts", type: "npc", system: { details: { type: { value: "trap" } } }, items: [] };
let world;

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  world = new Map();
  let n = 0;
  globalThis.game = {
    user: { isGM: true },
    folders: { find: () => ({ id: "fold1" }) },
    i18n: { localize: k => k, format: k => k }
  };
  globalThis.Actor = { implementation: { create: async data => {
    const uuid = `Actor.new${++n}`;
    const doc = { ...data, uuid, documentName: "Actor", pack: null, delete: async () => world.delete(uuid) };
    world.set(uuid, doc);
    return doc;
  } } };
  globalThis.fromUuidSync = uuid => world.get(uuid) ?? null;
});

const run = save => {
  const carrier = { kind: "zone" };
  const initial = toDraft("zone", {});
  return saveDraft(carrier, initial, structuredClone(initial), { pending: PENDING, imported: true }, save);
};

describe("trap-export: « Save » after an import leaves no orphan actor", () => {
  it("a save that succeeds keeps the new actor and puts it in « Which trap »", async () => {
    let written = null;
    expect(await run(async changes => { written = changes; return true; })).toBe(true);
    expect(world.size).toBe(1);
    const [uuid] = world.keys();
    expect(Object.values(written)).toContain(uuid);
    expect(world.get(uuid).folder).toBe("fold1");
  });

  it("a save that returns false removes the actor it created", async () => {
    expect(await run(async () => false)).toBe(false);
    expect(world.size).toBe(0);
  });

  it("a save that throws removes the actor it created, and the error still reaches the window", async () => {
    await expect(run(async () => { throw new Error("no right"); })).rejects.toThrow("no right");
    expect(world.size).toBe(0);
  });

  it("not a GM: nothing is created and nothing is written", async () => {
    game.user.isGM = false;
    const save = vi.fn(async () => true);
    expect(await run(save)).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(world.size).toBe(0);
  });
});
