/** Lot 5d (TRP-52, TRP-103): the copy of a converted trap token, exact, one per trap, kept even once the zone trap is deleted. */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";

installFakeFoundry();
const { writeTrapBackup, readTrapBackup, trapBackups, removeTrapBackup } = await import("../module/scripts/adapter/trap-backup.mjs");
const { TRAP_ZONE } = await import("../module/scripts/adapter/trap-behavior.mjs");

/** A scene whose flag writes merge as Foundry's do: dotted keys expanded, `-=` deletes. */
function fakeScene() {
  const merge = (into, key, value) => {
    if ( key.includes(".") ) { const [k, ...rest] = key.split("."); merge(into[k] ??= {}, rest.join("."), value); }
    else if ( key.startsWith("-=") ) delete into[key.slice(2)];
    else if ( value && (typeof value === "object") && !Array.isArray(value) ) { into[key] ??= {}; for ( const [k, v] of Object.entries(value) ) merge(into[key], k, v); }
    else into[key] = value;
  };
  return { name: "S", flags: {}, regions: [], getFlag(scope, key) { return this.flags[scope]?.[key]; },
    async update(changes) { for ( const [k, v] of Object.entries(changes) ) merge(this, k, v); } };
}

const TOKEN = { _id: "tok", name: "Darts", x: 100, y: 200, level: "l1", flags: { "darsh-loot": { trap: { enabled: true, disarmDc: 23 } } },
  delta: { items: [{ _id: "i" }], flags: { "other.module": { "-=gone": null } }, system: {} } };
const REGION = { _id: "auto", shapes: [{ type: "rectangle" }], flags: { "darsh-loot": { trapToken: "tok" } } };
const doc = (data, parent) => ({ parent, name: data.name, _source: data, toObject: () => structuredClone(data) });

let scene;
beforeEach(() => { scene = fakeScene(); });
const write = (id="b1", o={}) => writeTrapBackup(doc(TOKEN, scene), id, { region: doc(REGION, scene), made: { region: "auto", tile: "t1" }, ...o });

describe("the copy of a converted trap token", () => {
  it("gives back the token and its region exactly, whatever their keys", async () => {
    const back = await write("b1", { named: [{ ...doc({ _id: "hall", hidden: true }, scene), documentName: "Region" }] });
    expect(back.token).toEqual(TOKEN);
    expect(back.region).toEqual(REGION);
    expect(back).toMatchObject({ id: "b1", name: "Darts", x: 100, y: 200, level: "l1", made: { region: "auto", tile: "t1", area: null },
      named: [{ type: "Region", data: { _id: "hall", hidden: true } }], pending: null });
  });
  it("one per trap, each forgotten alone", async () => {
    await write("b1");
    await write("b2", { region: null });
    expect(trapBackups(scene).map(b => b.id)).toEqual(["b1", "b2"]);
    expect(await removeTrapBackup(scene, "b1")).toBe(true);
    expect(await removeTrapBackup(scene, "b1")).toBe(false);
    expect(trapBackups(scene).map(b => [b.id, b.region])).toEqual([["b2", null]]);
  });
  it("says which zone trap it belongs to, and stays once that trap is deleted", async () => {
    await write("b1");
    const behavior = { id: "b1", type: TRAP_ZONE };
    scene.regions.push({ behaviors: [behavior] });
    expect(trapBackups(scene)[0].trap).toBe(behavior);
    scene.regions.length = 0;
    expect(trapBackups(scene)[0].trap).toBeNull();
    expect(readTrapBackup(scene, "b1").token).toEqual(TOKEN);
  });
  it("a damaged copy, or one of a later version, is not used and not removed", async () => {
    await write("b1");
    await write("b2");
    await scene.update({ "flags.darsh-loot.trapBackups.b1.token": "{", "flags.darsh-loot.trapBackups.b2.version": 9 });
    expect(trapBackups(scene)).toEqual([]);
    expect(Object.keys(scene.flags["darsh-loot"].trapBackups)).toEqual(["b1", "b2"]);
  });
  it("no copy: null, never an error", () => {
    expect(readTrapBackup(scene, "x")).toBeNull();
    expect(trapBackups(null)).toEqual([]);
  });
});
