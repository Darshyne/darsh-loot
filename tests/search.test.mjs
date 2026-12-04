/**
 * « Fouiller les environs » chez le MJ (runtime/hidden.mjs `handleSearch`), sur le faux Foundry de tests/fake-foundry.mjs :
 * une fouille à la fois par personnage.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { installFakeFoundry, FakeActor, FakeCollection, documents, settings, tick } from "./fake-foundry.mjs";

installFakeFoundry();
const { registerHiddenInit } = await import("../module/scripts/runtime/hidden.mjs");

const GM = { id: "gm", isGM: true, name: "MJ" };
const search = token => CONFIG.queries["darsh-loot.search"]({ token: token.uuid, delayMs: 0 }, { user: GM });

/** Un personnage sur une scène vide, dont chaque jet de compétence est compté et met un instant à revenir. */
function searcher() {
  const actor = new FakeActor({ id: "pj", name: "Clerc" });
  const rolls = [];
  actor.rollSkill = async ({ skill }) => { rolls.push(skill); await tick(); return [{ total: 12 }]; };
  actor.setFlag = async (scope, key, value) => { await tick(); ((actor.flags[scope] ??= {})[key] = value); };
  const scene = { grid: { size: 100, distance: 5, units: "ft" },
    regions: new FakeCollection(), walls: new FakeCollection(), tokens: new FakeCollection(), tiles: new FakeCollection() };
  const token = { id: "t1", uuid: "Scene.s.Token.t1", name: "Clerc", parent: scene, actor,
    _source: { x: 0, y: 0, elevation: 0, width: 1, height: 1 } };
  scene.tokens.set(token.id, token);
  documents.set(token.uuid, token);
  return { token, actor, rolls };
}

beforeAll(() => {
  Object.assign(settings, { searchRadius: 30, searchCooldown: 0, searchDuration: 0 });
  globalThis.document = { hidden: false };
  game.messages = new FakeCollection();
  registerHiddenInit();
});

describe("fouille active, chez le MJ", () => {
  it("deux demandes de suite pour le même personnage (double clic) : une seule fouille, un seul jet", async () => {
    const { token, rolls } = searcher();
    const results = await Promise.allSettled([search(token), search(token)]);
    expect(results.map(r => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(results[0].value).toEqual({ found: 0 });
    expect(results[1].reason.message).toBe("DLO.Hidden.Searching");
    expect(rolls).toEqual(["prc"]);
  });

  it("la fouille finie (ou échouée), le personnage peut fouiller de nouveau", async () => {
    const { token, actor, rolls } = searcher();
    await search(token);
    await search(token);
    expect(rolls).toEqual(["prc", "prc"]);
    actor.rollSkill = async () => { throw new Error("jet annulé"); };
    await expect(search(token)).rejects.toThrow("jet annulé");
    actor.rollSkill = async ({ skill }) => { rolls.push(skill); return [{ total: 12 }]; };
    await expect(search(token)).resolves.toEqual({ found: 0 });
  });
});

describe("macro « Fouiller les environs » (raccourci de barre)", () => {
  it("créée une seule fois par le MJ actif, seulement si le réglage est coché", async () => {
    const { publishSearchMacro } = await import("../module/scripts/runtime/hidden.mjs");
    const created = [];
    game.macros = Object.assign([], { find(fn) { return Array.prototype.find.call(this, fn); } });
    globalThis.Macro = { implementation: { create: async data => {
      await tick();
      const macro = { ...data, getFlag: (scope, key) => data.flags?.[scope]?.[key] };
      created.push(macro);
      game.macros.push(macro);
      return macro;
    } } };
    game.users.activeGM = { isSelf: false };
    settings.searchMacro = true;
    expect(await publishSearchMacro()).toBeNull();
    settings.searchMacro = false;
    expect(await publishSearchMacro()).toBeNull();
    game.users.activeGM = { isSelf: true };
    settings.searchMacro = true;
    const [first, second] = await Promise.all([publishSearchMacro(), publishSearchMacro()]);
    expect(second).toBe(first);
    expect(created).toHaveLength(1);
    expect(first).toMatchObject({ type: "script", flags: { "darsh-loot": { searchMacro: true } } });
  });

  it("la macro fouille avec le token contrôlé du personnage passé par la barre", async () => {
    const { SEARCH_MACRO_COMMAND } = await import("../module/scripts/runtime/hidden.mjs");
    const run = new (async () => {}).constructor("actor", "token", SEARCH_MACRO_COMMAND);
    const searched = [];
    const hero = { getActiveTokens: () => [{ id: "on-scene" }] };
    const other = { id: "other", actor: {} };
    const mine = { id: "mine", actor: hero };
    game.modules = { get: () => ({ api: { search: t => { searched.push(t?.id ?? null); } } }) };
    canvas.tokens = { controlled: [other, mine] };
    await run(hero, null);
    canvas.tokens = { controlled: [other] };
    await run(hero, null);
    expect(searched).toEqual(["mine", "on-scene"]);
  });
});
