/**
 * « Search for traps » (TRP-114) at the GM's (runtime/hidden.mjs `handleSearch` with `aim`), on doors of the fake Foundry: only the door
 * aimed at is judged, its one try is shared with « Search the surroundings », and nothing found answers the same whatever the reason.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry, FakeActor, FakeCollection, chat, documents, settings, tick } from "./fake-foundry.mjs";

installFakeFoundry();
const { registerHiddenInit } = await import("../module/scripts/runtime/hidden.mjs");
const { aimable, keepAim, takeAim } = await import("../module/scripts/runtime/search-aim.mjs");

const GM = { id: "gm", isGM: true, name: "MJ" };
let scene, token, rolls, total;
const search = aim => CONFIG.queries["darsh-loot.search"]({ token: token.uuid, delayMs: 0, aim: aim?.uuid ?? aim }, { user: GM });

function door(id, x, flags={}, type=1) {
  const wall = { id, uuid: `Scene.s.Wall.${id}`, documentName: "Wall", door: type, ds: 0, c: [x, 0, x, 100], parent: scene, flags: { "darsh-loot": flags },
    getFlag(scope, key) { return this.flags[scope]?.[key]; },
    async setFlag(scope, key, value) { await tick(); (this.flags[scope] ??= {})[key] = value; },
    async update(changes) { await tick(); for ( const [path, value] of Object.entries(changes) ) foundry.utils.setProperty(this, path, value); } };
  scene.walls.push(wall);
  documents.set(wall.uuid, wall);
  return wall;
}
const trapped = (skill="prc") => ({ trap: { enabled: true, armed: true, hidden: { enabled: true, found: false, skill, dc: 15, passive: 0 } } });
const tried = wall => wall.getFlag("darsh-loot", "trapTried") ?? [];
const found = wall => wall.getFlag("darsh-loot", "trap").hidden.found;

beforeEach(() => {
  documents.clear();
  Object.assign(settings, { searchRadius: 30, searchCooldown: 0, searchDuration: 0, reach: 5, searchMerge: false });
  globalThis.document = { hidden: false };
  game.messages = new FakeCollection();
  game.user.isSelf = true;
  ChatMessage.implementation.getWhisperRecipients = () => [GM];
  foundry.documents = { ChatMessage };
  registerHiddenInit();
  rolls = []; total = 5;
  const actor = new FakeActor({ id: "pj", name: "Clerc" });
  actor.rollSkill = async ({ skill }, dialog, message) => { rolls.push((message?.create === false) ? `${skill} silent` : skill); await tick(); return [{ total }]; };
  scene = { uuid: "Scene.s", grid: { size: 100, distance: 5, units: "ft" }, regions: [], walls: [],
    tokens: [], tiles: [] };
  token = { id: "t1", uuid: "Scene.s.Token.t1", name: "Clerc", parent: scene, actor, _source: { x: 100, y: 0, elevation: 0, width: 1, height: 1 } };
  scene.tokens.push(token);
  documents.set(token.uuid, token);
});

describe("aimed at one door", () => {
  it("a miss: the try is noted there only, and used up for both searches", async () => {
    const a = door("a", 100, trapped()), b = door("b", 200, trapped());
    expect(await search(a)).toEqual({ found: 0 });
    expect([tried(a), tried(b)]).toEqual([["pj"], []]);
    total = 30;
    expect(await search(a)).toEqual({ found: 0 });
    expect(await search(null)).toEqual({ found: 1 });
    expect([found(a), found(b)]).toEqual([false, true]);
  });

  it("missed by the search of the surroundings: aimed, it finds nothing", async () => {
    const a = door("a", 100, trapped());
    await search(null);
    total = 30;
    expect(await search(a)).toEqual({ found: 0 });
    expect(found(a)).toBe(false);
  });

  it("no trap, a miss, a try already used: the same answer and the same roll", async () => {
    const a = door("a", 100, trapped()), plain = door("b", 200);
    const answers = [await search(plain), await search(a), await search(a)];
    expect(answers).toEqual([{ found: 0 }, { found: 0 }, { found: 0 }]);
    expect(rolls).toEqual(["prc", "prc", "prc"]);
  });

  it("a trap asking for Arcana: that roll makes no roll message, only a whisper", async () => {
    const a = door("a", 100, trapped("arc"));
    chat.length = 0; total = 30;
    expect(await search(a)).toEqual({ found: 1 });
    expect(rolls).toEqual(["prc", "arc silent"]);
    expect(chat.filter(m => m.content.includes("SilentRoll"))).toMatchObject([{ whisper: ["gm"] }]);
  });

  it("too far, still hidden, or nothing at all: refused before any roll", async () => {
    const far = door("far", 900), secret = door("s", 100, {}, 2), hidden = door("h", 200, { hidden: { enabled: true, found: false } }, 2);
    await expect(search(far)).rejects.toThrow("DLO.Refus.Loin");
    for ( const aim of [secret, hidden, "Scene.s.Wall.none"] ) await expect(search(aim)).rejects.toThrow("DLO.Refus.Introuvable");
    expect(rolls).toEqual([]);
  });
});

describe("what it may be aimed at", () => {
  it("a door known to all, trapped or not; no plain wall, nothing", () => {
    expect([aimable(door("a", 0)), aimable(door("b", 0, trapped()))]).toEqual([true, true]);
    expect([aimable(door("c", 0, {}, 0)), aimable(null)]).toEqual([false, false]);
  });

  it("« One Search »: kept for the next search of that token only, read once", () => {
    const a = door("a", 0);
    keepAim(token, a);
    expect(takeAim({ uuid: "other" })).toBe(null);
    expect([takeAim(token), takeAim(token)]).toEqual([a, null]);
    keepAim(token, a); keepAim(token, null);
    expect(takeAim(token)).toBe(null);
  });
});
