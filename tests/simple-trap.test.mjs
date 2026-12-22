/** TRP-117: the simple trap's form (core/simple-trap.mjs) — its values, what is wrong with them, the dnd5e item they make — and its « Save ». */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { emptySimple, setSimpleValue, plainFormula, simpleProblems, simpleItem, SIMPLE_IDENTIFIER } from "../module/scripts/core/simple-trap.mjs";

const LISTS = { abilities: ["str", "dex", "con"], types: ["piercing", "poison"], conditions: ["poisoned", "prone"] };
const values = v => ({ ...emptySimple(), ...v });
const DART = values({ kind: "attack", bonus: "+8", formula: "2d10", type: "piercing" });
const GAS = values({ kind: "save", ability: "con", dc: "13", condition: "poisoned" });
const problems = v => simpleProblems(v, LISTS);
const GIVEN = { name: "Trap", img: "trap.svg", activity: "a".repeat(16), effect: "e".repeat(16), condition: { label: "Poisoned", img: "p.svg" } };
const activityOf = item => item.system.activities[GIVEN.activity];

describe("the formula", () => {
  it("dice and numbers, written plainly", () => {
    for ( const [text, plain] of [["2d10", "2d10"], [" 2D10+3 ", "2d10 + 3"], ["d6", "1d6"], ["10", "10"], ["1d8 + 2d6 - 1", "1d8 + 2d6 - 1"], ["2d6 − 1", "2d6 - 1"]] ) {
      expect(plainFormula(text)).toBe(plain);
    }
  });
  it("anything else is refused", () => {
    for ( const text of ["", null, "abc", "2d", "2d10 +", "+", "-2", "@mod", "2d10 + @prof", "2d6[fire]", "0", "0d6", "2d1", "1d6 * 2", "2d6kh1", "1e3"] ) {
      expect(plainFormula(text), String(text)).toBe(null);
    }
  });
});

describe("the checks", () => {
  it("the dart and the gas are complete", () => {
    expect(problems(DART)).toEqual({});
    expect(problems(GAS)).toEqual({});
  });
  it("an empty form says what each kind needs", () => {
    expect(problems(emptySimple())).toEqual({ bonus: "bonus", formula: "noDamage" });
    expect(problems(values({ kind: "damage" }))).toEqual({ formula: "noDamage" });
    expect(problems(values({ kind: "save" }))).toEqual({ ability: "ability", dc: "dc", formula: "nothing" });
  });
  it("numbers out of bounds or not whole", () => {
    for ( const bonus of ["8.5", "x", "31", "-11"] ) expect(problems({ ...DART, bonus })).toEqual({ bonus: "bonus" });
    for ( const bonus of ["0", "-1", "30"] ) expect(problems({ ...DART, bonus })).toEqual({});
    for ( const dc of ["0", "41", "13.5", ""] ) expect(problems({ ...GAS, dc })).toEqual({ dc: "dc" });
  });
  it("a bad formula, damage without a type, a condition dnd5e does not have", () => {
    expect(problems({ ...DART, formula: "2x10" })).toEqual({ formula: "formula" });
    expect(problems({ ...DART, type: "" })).toEqual({ type: "type" });
    expect(problems({ ...GAS, condition: "bored" })).toEqual({ condition: "condition" });
  });
  it("what another kind left in the form is not judged", () => {
    expect(problems({ ...DART, dc: "99", ability: "" })).toEqual({});
  });
});

describe("the form's fields", () => {
  it("are set one by one, trimmed; an unknown field or kind changes nothing", () => {
    expect(setSimpleValue(emptySimple(), "bonus", " 8 ").bonus).toBe("8");
    expect(setSimpleValue(emptySimple(), "half", true).half).toBe(true);
    expect(setSimpleValue(DART, "kind", "summon")).toBe(DART);
    expect(setSimpleValue(DART, "uuid", "x")).toBe(DART);
  });
});

describe("the item made", () => {
  it("the dart: +8 is the whole bonus, 2d10 piercing, no condition", () => {
    const item = simpleItem(DART, GIVEN);
    expect(item.type).toBe("feat");
    expect(item.effects).toEqual([]);
    expect(Object.keys(item.system.activities)).toEqual([GIVEN.activity]);
    expect(activityOf(item)).toMatchObject({ _id: GIVEN.activity, type: "attack", attack: { flat: true, bonus: "8", ability: "none" },
      damage: { includeBase: false, parts: [{ custom: { enabled: true, formula: "2d10" }, types: ["piercing"] }] }, effects: [] });
  });
  it("the gas: a fixed DC 13 Constitution save, Poisoned with no duration, no damage", () => {
    const item = simpleItem(GAS, GIVEN);
    expect(activityOf(item)).toMatchObject({ type: "save", save: { ability: ["con"], dc: { calculation: "", formula: "13" } },
      damage: { onSave: "none", parts: [] }, effects: [{ _id: GIVEN.effect }] });
    expect(item.effects).toEqual([{ _id: GIVEN.effect, name: "Poisoned", img: "p.svg", transfer: false, disabled: false, statuses: ["poisoned"] }]);
  });
  it("half damage only when ticked", () => {
    const save = v => activityOf(simpleItem({ ...GAS, formula: "4d6", type: "poison", ...v }, GIVEN)).damage.onSave;
    expect([save({ half: true }), save({ half: false })]).toEqual(["half", "none"]);
  });
  it("damage only: nothing to roll but the damage, the condition for each creature", () => {
    const item = simpleItem(values({ kind: "damage", formula: "1d6", type: "piercing", condition: "prone", bonus: "8", dc: "13" }), GIVEN);
    expect(activityOf(item)).toEqual({ _id: GIVEN.activity, type: "damage", effects: [{ _id: GIVEN.effect }],
      damage: { parts: [{ custom: { enabled: true, formula: "1d6" }, types: ["piercing"] }] } });
  });
  it("has an identifier of its own: a trap named « Fireball » takes no spell's rules", () => {
    expect(simpleItem(DART, { ...GIVEN, name: "Fireball" }).system.identifier).toBe(SIMPLE_IDENTIFIER);
  });
});

describe("« Save »", async () => {
  installFakeFoundry();
  const { dropBorn, saveSimple } = await import("../module/scripts/runtime/trap-simple.mjs");
  let made, deleted, told;
  const simple = { values: GAS, name: "Gas", made: uuid => told.push(uuid) };
  const draft = { kind: "zone", actor: null, activity: "old", label: "" };
  beforeEach(() => {
    made = []; deleted = []; told = [];
    game.user.isGM = true;
    CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE = 0;
    CONFIG.DND5E = { conditionTypes: { poisoned: { name: "Poisoned", img: "p.svg" } } };
    game.folders = [{ id: "f", type: "Actor", getFlag: () => true }];
    Actor.implementation = { create: async data => { made.push(data); return { uuid: "Actor.new", delete: async () => { deleted.push("Actor.new"); } }; } };
  });
  it("nothing to make: the usual « Save », the draft as it is", async () => {
    expect(await saveSimple(null, draft, async d => d === draft)).toBe(true);
    expect(made).toHaveLength(0);
  });
  it("makes the actor, chosen by the trap, hidden from the players, in the folder", async () => {
    let saved = null;
    expect(await saveSimple(simple, draft, async d => { saved = d; return true; })).toBe(true);
    expect(saved).toMatchObject({ actor: "Actor.new", activity: "" });
    expect(made[0]).toMatchObject({ name: "Gas", type: "npc", folder: "f", ownership: { default: 0 }, flags: { "darsh-loot": { simpleTrap: true } },
      system: { details: { type: { value: "custom", custom: "Trap" } } } });
    expect(made[0].items).toHaveLength(1);
    expect(told).toEqual(["Actor.new"]);
    expect(deleted).toHaveLength(0);
  });
  it("a « Save » refused or broken takes the actor away", async () => {
    expect(await saveSimple(simple, draft, async () => false)).toBe(false);
    await expect(saveSimple(simple, draft, async () => { throw new Error("server"); })).rejects.toThrow("server");
    expect(deleted).toHaveLength(2);
    expect(told).toHaveLength(0);
  });
  it("a creation cancelled later takes the actor of its window away", async () => {
    const born = [];
    await saveSimple(simple, draft, async () => false, born);
    expect(born).toEqual([]);
    await saveSimple(simple, draft, async () => true, born);
    expect(born).toEqual(["Actor.new"]);
    deleted = [];
    const before = [globalThis.fromUuidSync, game.scenes];
    globalThis.fromUuidSync = uuid => ({ uuid, id: "new", delete: async () => { deleted.push(uuid); } });
    game.scenes = [];
    await dropBorn(born);
    expect(deleted).toEqual(["Actor.new"]);
    expect(born).toEqual([]);
    [globalThis.fromUuidSync, game.scenes] = before;
  });
  it("a player makes nothing", async () => {
    game.user.isGM = false;
    expect(await saveSimple(simple, draft, async () => true)).toBe(false);
    expect(made).toHaveLength(0);
  });
});
