/** TRP-207: « Save » of « Edit the trap » writes what the GM touched on the trap as it is now — never the one the window opened on. */
import { beforeEach, describe, expect, it } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { setCreatorValue, startCreator } from "../module/scripts/core/trap-creator.mjs";
import { fromTrap } from "../module/scripts/core/trap-creator-source.mjs";
import { simpleItem } from "../module/scripts/core/simple-trap.mjs";
import { MODEL_VALUES, modelTrap } from "../module/scripts/core/simple-trap-model.mjs";

installFakeFoundry();
CONFIG.DND5E = { ...CONFIG.DND5E, abilities: { dex: { label: "Dexterity" }, con: { label: "Constitution" } }, damageTypes: { piercing: { label: "Piercing" }, fire: { label: "Fire" } }, conditionTypes: {} };
const { readTrap, saveTrap } = await import("../module/scripts/adapter/trap-source.mjs");

const at = (object, path) => path.split(".").reduce((o, k) => o?.[k], object);
const put = (object, path, value) => { const keys = path.split("."), last = keys.pop(); keys.reduce((o, k) => (o[k] ??= {}), object)[last] = value; };
let writes, actor, refuse;

/** An actor of one feature, as far as the window reads and writes it. */
function world() {
  const data = { name: "Pit", img: "p.webp", system: { details: { type: { value: "custom", custom: "Trap" }, biography: { value: "" } }, attributes: { hp: { value: 0, max: 0 }, ac: {} }, traits: {} },
    prototypeToken: { name: "Pit", texture: { src: "p.webp" }, flags: { "darsh-loot": { trap: { ...modelTrap(), hidden: { enabled: true, skill: "prc", dc: 12, radius: 30 } }, trapChecksFrom: "Actor.a" } } } };
  const blow = { _id: "i", ...simpleItem(MODEL_VALUES, { name: "Pit", img: "p.webp", activity: "act", effect: "e", condition: null }) };
  const write = (target, what) => async changes => { if ( refuse?.(changes) ) throw new Error("refused"); for ( const [path, v] of Object.entries(changes) ) { writes.push(`${what}:${path}`); put(target, path, v); } };
  const item = Object.assign(blow, { toObject: () => JSON.parse(JSON.stringify({ ...blow, toObject: undefined, update: undefined })) });
  Object.defineProperty(item, "update", { value: write(blow, "item") });
  const items = Object.assign([item], { contents: [item], get: id => (id === "i") ? item : undefined });
  const made = Object.assign(data, { documentName: "Actor", type: "npc", uuid: "Actor.a", id: "a", pack: null, _stats: {}, isToken: false, items, flags: {}, getFlag: (_, key) => (key === "simpleTrap") || undefined });
  Object.defineProperty(made, "_source", { get: () => made });
  Object.defineProperty(made, "update", { value: write(made, "actor") });
  return made;
}
const open = changes => Object.entries(changes).reduce((s, [k, v]) => setCreatorValue(s, k, v), fromTrap(readTrap(actor), { state: startCreator(), edit: true }));
const values = () => readTrap(actor).values;
const trap = () => actor.prototypeToken.flags["darsh-loot"].trap;
const act = (path, v) => put(actor.items[0].system.activities.act, path, v);

beforeEach(() => { writes = []; refuse = null; actor = world(); globalThis.fromUuid = async () => actor; });

describe("« Save »", () => {
  it("nothing touched: nothing is written", async () => {
    await saveTrap(open({}));
    expect(writes).toEqual([]);
  });
  it("only the name touched: the DC, the damage and the settings changed elsewhere meanwhile stay", async () => {
    const draft = open({ name: "Chasm" });
    act("save.dc.formula", "19");
    trap().disarmDc = 20;
    await saveTrap(draft);
    expect([actor.name, actor.prototypeToken.name, actor.items[0].name, values().dc, trap().disarmDc]).toEqual(["Chasm", "Chasm", "Chasm", "19", 20]);
    expect(writes.every(w => w.endsWith("name"))).toBe(true);
  });
  it("one field touched on each side: both stay, in the blow as in the settings", async () => {
    const draft = open({ dc: "17", spotDc: "15" });
    act("save.ability", ["con"]);
    Object.assign(trap(), { disarmDc: 20, hidden: { ...trap().hidden, radius: 60 } });
    await saveTrap(draft);
    expect(values()).toMatchObject({ dc: "17", ability: "con" });
    expect(trap()).toMatchObject({ disarmDc: 20, hidden: { dc: 15, radius: 60 } });
  });
  it("its sheet does more than the form now: refused for that reason when the blow was touched, else saved", async () => {
    const draft = open({ dc: "17" }), other = open({ name: "Chasm" });
    act("save.bonus", "1");
    act("damage.critical", { bonus: "1d6" });
    await expect(saveTrap(draft)).rejects.toThrow("no longer a simple trap");
    expect(writes).toEqual([]);
    await saveTrap(other);
    expect(actor.name).toBe("Chasm");
  });
  it("its text is written from what is saved, not from what the window opened on; the same one is not written again", async () => {
    const draft = open({ name: "Chasm" }), text = state => `${state.name} ${state.values.dc}`;
    act("save.dc.formula", "19");
    await saveTrap(draft, text);
    expect(actor.system.details.biography.value).toBe("Chasm 19");
    writes = [];
    await saveTrap(open({}), text);
    expect(writes).toEqual([]);
  });
  it("its images: those changed here, on those it has now; a video never goes to the sheet", async () => {
    const draft = open({ sprung: "fire.webm", img: "pit.webm" });
    trap().images = { sprung: "", disarmed: "off.webp", destroyed: "" };
    await saveTrap(draft);
    expect(trap().images).toEqual({ sprung: "fire.webm", disarmed: "off.webp", destroyed: "" });
    expect([actor.img, at(actor, "prototypeToken.texture.src"), actor.items[0].img]).toEqual(["p.webp", "pit.webm", "p.webp"]);
  });
  it("its effects: a file chosen on those it has now; « once » is written, or Foundry's merge would keep the loop", async () => {
    Object.assign(trap(), { sound: { mode: "pick", src: "a.ogg", loop: true }, onTrap: { animation: { mode: "pick", src: "b.webm", loop: true } } });
    const draft = open({ zoneVisual: "c.webp", loop: "false" });
    trap().sound.src = "new.ogg";
    await saveTrap(draft);
    expect(writes.every(path => /\.(animation|sound|onTrap)\b/.test(path))).toBe(true);
    expect([trap().animation, trap().sound, trap().onTrap.animation]).toEqual([{ mode: "pick", src: "c.webp", loop: false }, { mode: "pick", src: "new.ogg", loop: false }, { mode: "pick", src: "b.webm", loop: false }]);
  });
  it("a write refused: the earlier ones are put back", async () => {
    refuse = changes => Object.keys(changes).some(path => path.includes(".hidden"));
    await expect(saveTrap(open({ name: "Chasm", spotDc: "15" }))).rejects.toThrow();
    expect([actor.name, at(actor, "prototypeToken.name"), trap().hidden.dc]).toEqual(["Pit", "Pit", 12]);
  });
  it("the trap gone: said, not written", async () => {
    const draft = open({ name: "Chasm" });
    globalThis.fromUuid = async () => null;
    await expect(saveTrap(draft)).rejects.toThrow("no longer there");
  });
});
