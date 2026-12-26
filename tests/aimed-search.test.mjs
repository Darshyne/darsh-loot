/**
 * « Search for traps » (TRP-114) at the GM's (runtime/hidden.mjs `handleSearch` with `aim`), on doors of the fake Foundry: only the door
 * aimed at is judged, its one try is shared with « Search the surroundings », and nothing found answers the same whatever the reason.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry, FakeActor, FakeCollection, chat, documents, settings, tick } from "./fake-foundry.mjs";

installFakeFoundry();
const hooks = {};
Hooks.on = (name, fn) => { (hooks[name] ??= []).push(fn); };
const call = (name, ...args) => (hooks[name] ?? []).forEach(fn => fn(...args));
const { registerHiddenInit, requestSearch } = await import("../module/scripts/runtime/hidden.mjs");
const { aimable } = await import("../module/scripts/runtime/search-aim.mjs");

const { registerSearchMerged } = await import("../module/scripts/runtime/search-merged.mjs");
registerSearchMerged();

const GM = { id: "gm", isGM: true, name: "MJ" };
let scene, token, rolls, marks, total;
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
  rolls = []; marks = []; total = 5;
  game.users.length = 0;
  game.users.push(Object.assign(game.user, { active: true, isGM: true }));
  const actor = new FakeActor({ id: "pj", name: "Clerc" });
  actor.rollSkill = async ({ skill, rolls: [config] }, dialog, message) => { marks.push(config.options["dnd5e-combat"].hidden); rolls.push((message?.create === false) ? `${skill} silent` : skill); await tick(); return [{ total }]; };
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
    expect(rolls).toEqual(["prc silent", "prc silent", "prc silent"]);
  });

  it("a trap asking for Arcana: the players get the same card, the GMs alone read both rolls (OBJ-55 to OBJ-57)", async () => {
    const plain = door("b", 200), a = door("a", 100, trapped("arc"));
    total = 7;
    const said = async aim => { chat.length = 0; await search(aim); return { players: chat.filter(m => !m.whisper), gms: chat.filter(m => m.whisper) }; };
    const without = await said(plain), missed = await said(a);
    expect(rolls).toEqual(["prc silent", "prc silent", "arc silent"]);
    expect(marks).toEqual([true, true, true]);
    expect(missed.players).toEqual(without.players);
    expect(missed.players.filter(m => m.flags["darsh-loot"].searchRoll)).toHaveLength(1);
    expect(JSON.stringify([missed.players, without.players])).not.toMatch(/7|Skill|"rolls"/);
    expect(missed.gms).toHaveLength(1);
    expect(missed.gms[0].whisper).toEqual(["gm"]);
    expect(missed.gms[0]).not.toHaveProperty("rolls");   // with a roll in it, Foundry would show the message to everyone
    expect(missed.gms[0].content.match(/Report\.Roll/g)).toHaveLength(2);
    expect(missed.gms[0].content).toContain("Report.Thing");
    expect(without.gms[0].content).toContain("Report.NoneAimed");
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

});

describe("« One Search »: the aim travels with the use", () => {
  /** The engine's Search item: its `use` keeps the configuration, as the engine does for « do it anyway ». */
  let uses;
  const post = config => call("dnd5e.postUseActivity", { actor: token.actor, item: { flags: { "dnd5e-combat": { basicAction: "search" } } } }, config);
  const searched = async total => { call("dnd5e-combat.searched", { actor: token.actor, token, total }); await tick(120); };
  beforeEach(() => {
    settings.searchMerge = true;
    game.users.activeGM = game.user;
    token.actor.isOwner = true;
    uses = [];
    token.actor.items.set("search", { id: "search", flags: { "dnd5e-combat": { basicAction: "search" } }, use: async config => { uses.push(config); } });
  });

  it("refused, then done anyway: still aimed, the trap beside keeps its try", async () => {
    const a = door("a", 100, trapped()), b = door("b", 200, trapped());
    await requestSearch(token, { aim: a });   // the engine asks first: nothing used yet
    expect(uses).toHaveLength(1);
    post(uses[0]);
    await searched(5);
    expect([tried(a), tried(b)]).toEqual([["pj"], []]);
  });

  it("a second click refused in the meantime does not lose it; the next Search is not aimed", async () => {
    const a = door("a", 100, trapped()), b = door("b", 200, trapped());
    await requestSearch(token, { aim: a });
    post(uses[0]);
    await requestSearch(token, {});   // refused: never used
    await searched(5);
    expect([tried(a), tried(b)]).toEqual([["pj"], []]);
    post(uses[1]);
    await searched(30);
    expect([found(a), found(b)]).toEqual([false, true]);
  });

  /** The engine as of 0.308.0: the use, the neighbours' waits, then the roll unless one said false. Resolves to whether it rolled. */
  async function engineSearch(config, total, { postFirst=true }={}) {
    const waits = [];
    const before = () => call("dnd5e-combat.beforeSearch", { actor: token.actor, token, waits });
    if ( postFirst ) { post(config); before(); } else { before(); post(config); }
    if ( (await Promise.all(waits)).includes(false) ) return false;
    await searched(total);
    return true;
  }

  it.each([true, false])("the bar before the roll, the aim kept whatever the order of the listeners (%s)", async postFirst => {
    const a = door("a", 100, trapped()), b = door("b", 200, trapped());
    settings.searchDuration = 0.3;
    await requestSearch(token, { aim: a });
    const began = Date.now(), said = chat.length;
    expect(await engineSearch(uses[0], 30, { postFirst })).toBe(true);
    expect(Date.now() - began).toBeGreaterThanOrEqual(300);
    expect([found(a), found(b)]).toEqual([true, false]);
    expect(chat.slice(said).filter(m => m.content.includes("DLO.Hidden.SearchingTraps"))).toHaveLength(1);
  });

  it("moved while the dice roll, once the bar is over: judged on where the search was made", async () => {
    for ( const aimedAt of [true, false] ) {
      const a = door(`a${aimedAt}`, 100, trapped());
      token._source.x = 100;
      if ( aimedAt ) await requestSearch(token, { aim: a });
      const waits = [];
      post(aimedAt ? uses.at(-1) : {});
      call("dnd5e-combat.beforeSearch", { actor: token.actor, token, waits });
      expect(await Promise.all(waits)).toEqual([true]);
      token._source.x = 3000;
      await searched(5);
      expect([aimedAt, tried(a)]).toEqual([aimedAt, ["pj"]]);
    }
  });

  it("moved during the bar: no roll, nothing tried, no delay", async () => {
    const a = door("a", 100, trapped());
    settings.searchDuration = 0.5;
    setTimeout(() => { token._source.x = 0; }, 150);
    expect(await engineSearch({}, 5)).toBe(false);
    expect([tried(a), token.actor.getFlag("darsh-loot", "lastSearch")]).toEqual([[], undefined]);
  });

  it("an older engine rolls first: moving away once the total is known keeps the misses as tries", async () => {
    const a = door("a", 100, trapped()), arcane = door("b", 200, trapped("arc"));
    settings.searchDuration = 0.5;
    setTimeout(() => { token._source.x = 3000; }, 150);
    post({});
    await searched(5); await tick(500);
    expect([tried(a), tried(arcane)]).toEqual([["pj"], []]);
    expect(token.actor.getFlag("darsh-loot", "lastSearch")).toBeTruthy();
  });

  it("the engine is told whether this search found something, so that it does not say « finds nothing »", async () => {
    const answers = async total => {
      const alsoFound = [];
      post({});
      call("dnd5e-combat.searched", { actor: token.actor, token, total, alsoFound });
      return Promise.all(alsoFound);
    };
    expect(await answers(30)).toEqual([false]);   // nothing hidden at all
    door("a", 100, trapped());
    expect(await answers(5)).toEqual([false]);    // missed: the same answer
    door("b", 200, trapped());
    expect(await answers(30)).toEqual([true]);
    settings.searchMerge = false;
    expect(await answers(30)).toEqual([]);
  });

  it("the engine rolled Perception: no card of Loot's own, only the other skill is rolled, the GMs read both (OBJ-59)", async () => {
    door("a", 100, trapped("inv")); door("b", 200, trapped());
    chat.length = 0; total = 9;
    post({});
    await searched(30);
    expect(rolls).toEqual(["inv silent"]);
    expect(chat.some(m => m.flags?.["darsh-loot"]?.searchRoll)).toBe(false);
    const reports = chat.filter(m => m.flags?.["darsh-loot"]?.searchReport);
    expect(reports).toHaveLength(1);
    expect(reports[0].content.match(/Report\.Roll/g)).toHaveLength(2);
    expect(reports[0].content.match(/Report\.Thing/g)).toHaveLength(2);
  });

  it("the object is gone meanwhile: nothing around is searched instead", async () => {
    const a = door("a", 100, trapped()), b = door("b", 200, trapped());
    await requestSearch(token, { aim: a });
    post(uses[0]);
    documents.delete(a.uuid);
    await searched(5);
    expect(tried(b)).toEqual([]);
  });
});
