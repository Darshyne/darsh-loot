/**
 * Lot 3a: a trap is one block (core/trap-group.mjs, adapter/trap-group.mjs) — its elements read from the four carriers and the 0.16
 * zone, the index of shared elements, and what deleting one element does (TRP-09, TRP-10, TRP-83).
 */
import { describe, it, expect } from "vitest";
import { installFakeFoundry, documents } from "./fake-foundry.mjs";
import { trapElements, elementIndex, trapsTouching, deletionPlan, trapEdges, followSet, groupFollow, addEdge, leaderOf, areaFollows, alsoMoved, cutNames }
  from "../module/scripts/core/trap-group.mjs";

installFakeFoundry();
foundry.utils.deepClone = value => structuredClone(value);
const { describeTrap, sceneTrapGroups, clearTrapGroups, trapsOfElement, outsideUsers } = await import("../module/scripts/adapter/trap-group.mjs");
const { allTraps } = await import("../module/scripts/adapter/trapped.mjs");
const { TRAP_ZONE } = await import("../module/scripts/adapter/trap-behavior.mjs");
const { CONTAINER_TYPE } = await import("../module/scripts/adapter/container-behavior.mjs");
const { MECHANISM_ZONE } = await import("../module/scripts/adapter/zone-behaviors.mjs");

const el = (role, uuid, documentName="Region", extra={}) => ({ role, uuid, documentName, name: uuid, ...extra });
const ids = list => list.map(x => x.uuid).sort();

describe("the elements of one trap", () => {
  it("one-square zone: carrier region, trigger and effect area are one region, listed once with every role", () => {
    const out = trapElements([el("carrier", "B", "RegionBehavior", { parent: "R" }), el("trigger", "R"), el("effect", "R")]);
    expect(out).toHaveLength(2);
    expect(out.find(e => e.uuid === "R").roles).toEqual(["trigger", "effect"]);
  });
  it("drops elements without a uuid and unknown roles", () => {
    expect(trapElements([el("carrier", null), el("weird", "X"), null])).toEqual([]);
  });
  it("a container keeps its mark when another role adds it", () => {
    const out = trapElements([el("carrier", "C", "RegionBehavior", { keep: "container" }), el("trigger", "C")]);
    expect(out[0].keep).toBe("container");
  });
});

describe("the index of elements", () => {
  const t1 = { uuid: "T1", kind: "zone", name: "Darts", elements: trapElements([el("carrier", "B1", "RegionBehavior"), el("effect", "E1"), el("trigger", "S")]) };
  const t2 = { uuid: "T2", kind: "zone", name: "Pit", elements: trapElements([el("carrier", "B2", "RegionBehavior"), el("effect", "E2"), el("trigger", "S")]) };
  it("an element used by two traps is listed under both", () => {
    const index = elementIndex([t1, t2]);
    expect(index.get("S").map(x => x.trap)).toEqual(["T1", "T2"]);
    expect(index.get("E1").map(x => x.trap)).toEqual(["T1"]);
  });
  it("which traps a document belongs to", () => {
    const index = elementIndex([t1, t2]);
    expect([...trapsTouching(["S"], index)]).toEqual(["T1", "T2"]);
    expect([...trapsTouching(["E2"], index)]).toEqual(["T2"]);
    expect(trapsTouching(["nothing"], index).size).toBe(0);
  });
});

describe("deleting one element (TRP-09, TRP-10, TRP-83)", () => {
  const zone = { uuid: "Z", kind: "zone", name: "Darts", elements: trapElements([el("carrier", "ZB", "RegionBehavior", { parent: "ZE" }),
    el("effect", "ZE"), el("trigger", "ZS"), el("origin", "ZO", "Tile")]) };
  const chest = { uuid: "CB", kind: "container", name: "Chest", elements: trapElements([el("carrier", "CB", "RegionBehavior", { parent: "CR", keep: "container" }),
    el("trigger", "CR", "Region", { keep: "container" }), el("image", "CT", "Tile", { keep: "container" }), el("effect", "CE"), el("origin", "CO", "Tile")]) };
  const door = { uuid: "W", kind: "door", name: "", elements: trapElements([el("carrier", "W", "Wall", { keep: "door" }), el("trigger", "W", "Wall", { keep: "door" }),
    el("effect", "WE"), el("origin", "WO", "Tile")]) };
  const token = { uuid: "K", kind: "token", name: "Statue", elements: trapElements([el("carrier", "K", "Token"), el("trigger", "KR"), el("effect", "KE")]) };

  it("a zone: deleting its trigger takes the whole trap; the behavior goes with its region", () => {
    const plan = deletionPlan({ starts: ["ZS"], traps: [zone] });
    expect(ids(plan.remove)).toEqual(["ZE", "ZO", "ZS"]);
    expect(plan.traps.map(t => t.uuid)).toEqual(["Z"]);
    expect(plan.disable).toEqual([]);
  });
  it("a zone whose region carries another zone: the region stays, only the trap behavior goes", () => {
    const plan = deletionPlan({ starts: ["ZS"], traps: [zone], others: new Map([["ZE", [{ uuid: "M", name: "Lever" }]]]) });
    expect(ids(plan.remove)).toEqual(["ZB", "ZO", "ZS"]);
    expect(plan.kept).toEqual([expect.objectContaining({ uuid: "ZE", reason: "used", by: ["Lever"] })]);
  });
  it("a chest: deleting its effect area turns the trap off, the chest, its region and tile stay (TRP-10)", () => {
    const plan = deletionPlan({ starts: ["CE"], traps: [chest] });
    expect(ids(plan.remove)).toEqual(["CE", "CO"]);
    expect(plan.disable).toEqual([{ uuid: "CB", kind: "container", name: "Chest" }]);
    expect(ids(plan.kept)).toEqual(["CB", "CR", "CT"]);
    expect(plan.kept.every(k => k.reason === "container")).toBe(true);
  });
  it("a chest deleted itself: its effect area and origin go too, nothing left to turn off", () => {
    const plan = deletionPlan({ starts: ["CR"], traps: [chest] });
    expect(ids(plan.remove)).toEqual(["CE", "CO", "CR", "CT"]);
    expect(plan.disable).toEqual([]);
  });
  it("a chest deleted by its tile: region, tile and behavior go, as the zone and its tile always did", () => {
    const plan = deletionPlan({ starts: ["CT"], traps: [chest] });
    expect(ids(plan.remove)).toEqual(["CE", "CO", "CR", "CT"]);
  });
  it("only the container behavior removed from its region: the region and its tile stay", () => {
    const plan = deletionPlan({ starts: ["CB"], traps: [chest] });
    expect(ids(plan.remove)).toEqual(["CB", "CE", "CO"]);
    expect(ids(plan.kept)).toEqual(["CR", "CT"]);
    expect(plan.disable).toEqual([]);
  });
  it("a door: deleting its origin turns the trap off, the door stays", () => {
    const plan = deletionPlan({ starts: ["WO"], traps: [door] });
    expect(ids(plan.remove)).toEqual(["WE", "WO"]);
    expect(plan.disable).toEqual([{ uuid: "W", kind: "door", name: "" }]);
    expect(plan.kept).toEqual([expect.objectContaining({ uuid: "W", reason: "door" })]);
  });
  it("a door deleted itself: its effect area and origin go", () => {
    const plan = deletionPlan({ starts: ["W"], traps: [door] });
    expect(ids(plan.remove)).toEqual(["W", "WE", "WO"]);
    expect(plan.disable).toEqual([]);
  });
  it("a trap token: deleting its effect area takes the token and its regions", () => {
    const plan = deletionPlan({ starts: ["KE"], traps: [token] });
    expect(ids(plan.remove)).toEqual(["K", "KE", "KR"]);
  });
  it("an element shared with another trap stays, and the other keeps it (TRP-83)", () => {
    const other = { uuid: "O", kind: "zone", name: "Pit", elements: trapElements([el("carrier", "OB", "RegionBehavior", { parent: "OE" }), el("effect", "OE"), el("trigger", "ZS")]) };
    const plan = deletionPlan({ starts: ["ZE"], traps: [zone, other] });
    expect(plan.traps.map(t => t.uuid)).toEqual(["Z"]);
    expect(ids(plan.remove)).toEqual(["ZE", "ZO"]);
    expect(plan.kept).toEqual([expect.objectContaining({ uuid: "ZS", reason: "shared", by: ["Pit"] })]);
  });
  it("deleting the shared element itself takes both traps", () => {
    const other = { uuid: "O", kind: "zone", name: "Pit", elements: trapElements([el("carrier", "OB", "RegionBehavior", { parent: "OE" }), el("effect", "OE"), el("trigger", "ZS")]) };
    const plan = deletionPlan({ starts: ["ZS"], traps: [zone, other] });
    expect(plan.traps.map(t => t.uuid).sort()).toEqual(["O", "Z"]);
    expect(ids(plan.remove)).toEqual(["OE", "ZE", "ZO", "ZS"]);
  });
  it("a mechanism that fires the trap does not keep it: it is listed as a warning", () => {
    const plan = deletionPlan({ starts: ["ZS"], traps: [zone], others: new Map([["ZB", [{ uuid: "M", name: "Lever" }]]]) });
    expect(plan.warn).toEqual([expect.objectContaining({ uuid: "ZB", by: ["Lever"] })]);
    expect(plan.kept).toEqual([]);
  });
  it("a user that is part of the same block does not keep an element (the tile a trigger was made from)", () => {
    const plan = deletionPlan({ starts: ["ZE"], traps: [zone], others: new Map([["ZO", [{ uuid: "ZS", name: "slab" }]]]) });
    expect(ids(plan.remove)).toContain("ZO");
  });
  it("a block user that stays keeps what it uses: a zone triggered by a chest's region leaves the region and its image", () => {
    const onChest = { uuid: "Y", kind: "zone", name: "Gas", elements: trapElements([el("carrier", "YB", "RegionBehavior", { parent: "YE" }),
      el("effect", "YE"), el("trigger", "CR"), el("image", "CT", "Tile")]) };
    const others = new Map([["CR", [{ uuid: "CC", name: "Chest" }]], ["CT", [{ uuid: "CR", name: "CR" }]]]);
    const plan = deletionPlan({ starts: ["YE"], traps: [onChest], others });
    expect(ids(plan.remove)).toEqual(["YE"]);
    expect(plan.kept).toEqual(expect.arrayContaining([expect.objectContaining({ uuid: "CR", reason: "used", by: ["Chest"] }),
      expect.objectContaining({ uuid: "CT", reason: "used", by: ["CR"] })]));
  });
  it("a trap token kept because another trap uses it (its origin) is turned off, not left armed", () => {
    const fromStatue = { uuid: "Z2", kind: "zone", name: "Beam", elements: trapElements([el("carrier", "Z2B", "RegionBehavior", { parent: "Z2E" }),
      el("effect", "Z2E"), el("origin", "K", "Token")]) };
    const plan = deletionPlan({ starts: ["KE"], traps: [token, fromStatue] });
    expect(plan.kept).toEqual([expect.objectContaining({ uuid: "K", reason: "shared", by: ["Beam"] })]);
    expect(plan.disable).toEqual([{ uuid: "K", kind: "token", name: "Statue" }]);
  });
  it("a document that is no trap's element: no plan", () => {
    expect(deletionPlan({ starts: ["elsewhere"], traps: [zone] })).toBeNull();
  });
});

/* ---- the four carriers on the fake Foundry ---- */

const hidden = { enabled: true, found: false };

function scene() {
  documents.clear();
  const s = { id: "s", regions: [], walls: [], tokens: [], tiles: new Map() };
  const region = id => {
    const doc = { id, uuid: `Scene.s.Region.${id}`, documentName: "Region", name: id, parent: s, behaviors: [], flags: {},
      getFlag(scope, key) { return this.flags[scope]?.[key]; } };
    s.regions.push(doc);
    documents.set(doc.uuid, doc);
    return doc;
  };
  const tile = id => {
    const doc = { id, uuid: `Scene.s.Tile.${id}`, documentName: "Tile", parent: s, texture: { src: `${id}.webp` } };
    s.tiles.set(id, doc);
    documents.set(doc.uuid, doc);
    return doc;
  };
  const behavior = (on, id, type, system) => {
    const doc = { id, uuid: `${on.uuid}.RegionBehavior.${id}`, documentName: "RegionBehavior", type, disabled: false, region: on, parent: on, name: id,
      system: { displayName: "", ...system, toObject: () => structuredClone(system) } };
    on.behaviors.push(doc);
    return doc;
  };
  const trap = (on, data) => behavior(on, `trap-${on.id}`, TRAP_ZONE, { disarmed: false, triggerRegion: null, effectRegion: null,
    source: { uuid: null, hidden }, hidden, activation: "enter", ...data });
  return { s, region, tile, behavior, trap };
}

describe("groups read from the carriers (TRP-50, TRP-51: nothing written)", () => {
  it("a 0.17 zone with a distant trigger and a tile origin", () => {
    const { s, region, tile, trap } = scene();
    const effect = region("effect"); const slab = region("slab"); const statue = tile("statue");
    trap(effect, { triggerRegion: slab.uuid, source: { uuid: statue.uuid, hidden } });
    const [t] = allTraps(s).map(describeTrap);
    expect(t.kind).toBe("zone");
    expect(t.elements.map(e => [e.uuid.split(".").pop(), e.roles.join("+")])).toEqual([
      ["trap-effect", "carrier"], ["slab", "trigger"], ["effect", "effect"], ["statue", "origin"]]);
  });
  it("lot 3c review: a zone made a hazard still lists the trigger kept in its memo; a trap again, only the named one", () => {
    const { s, region, tile, trap } = scene();
    const effect = region("effect"); const slab = region("slab"); const statue = tile("statue");
    const b = trap(effect, { variant: "hazard", source: { uuid: statue.uuid, hidden } });
    b.flags = { "darsh-loot": { beforeHazard: { triggerRegion: slab.uuid } } };
    b.getFlag = (scope, key) => b.flags[scope]?.[key];
    const roles = () => allTraps(s).map(describeTrap)[0].elements.map(e => [e.uuid.split(".").pop(), e.roles.join("+")]);
    expect(roles()).toContainEqual(["slab", "trigger"]);
    b.system.variant = "trap";
    expect(roles().map(r => r[0])).not.toContain("slab");
  });

  it("a one-square zone: carrier region is trigger and effect area", () => {
    const { s, region, trap } = scene();
    const cell = region("cell");
    trap(cell, {});
    const [t] = allTraps(s).map(describeTrap);
    expect(t.elements.find(e => e.uuid === cell.uuid).roles).toEqual(["trigger", "effect"]);
  });
  it("a 0.16 zone not yet moved: its region is the trigger, the named one the effect area", () => {
    const { s, region, trap } = scene();
    const slab = region("slab"); const effect = region("effect");
    trap(slab, { effectRegion: effect.uuid });
    const [t] = allTraps(s).map(describeTrap);
    expect(t.elements.find(e => e.uuid === slab.uuid).roles).toEqual(["trigger"]);
    expect(t.elements.find(e => e.uuid === effect.uuid).roles).toEqual(["effect"]);
  });
  it("a trapped chest: behavior, region and its tile marked kept", () => {
    const { s, region, tile, behavior } = scene();
    const chestRegion = region("chest"); const img = tile("chest-img"); const effect = region("blast");
    chestRegion.flags["darsh-loot"] = { tile: img.id };
    behavior(chestRegion, "store", CONTAINER_TYPE, { trap: { enabled: true, hidden, effectRegion: effect.uuid, source: { uuid: null } } });
    const [t] = allTraps(s).map(describeTrap);
    expect(t.kind).toBe("container");
    expect(t.elements.filter(e => e.keep === "container").map(e => e.uuid.split(".").pop()).sort()).toEqual(["chest", "chest-img", "store"]);
    expect(t.elements.find(e => e.uuid === effect.uuid).keep).toBeNull();
  });
  it("lot 3b: the block says whether the trap is locked (absent = locked)", () => {
    const { s, region, trap } = scene();
    const a = region("a"); const b = region("b");
    trap(a, {});
    trap(b, { linked: false });
    expect(allTraps(s).map(describeTrap).map(t => t.linked)).toEqual([true, false]);
  });
  it("an element shared by two traps; the scene index is kept until cleared", () => {
    const { s, region, trap } = scene();
    const slab = region("slab"); const a = region("a"); const b = region("b");
    trap(a, { triggerRegion: slab.uuid });
    trap(b, { triggerRegion: slab.uuid });
    expect(trapsOfElement(slab).map(t => t.uuid.split(".").pop())).toEqual(["trap-a", "trap-b"]);
    const first = sceneTrapGroups(s);
    expect(sceneTrapGroups(s)).toBe(first);
    clearTrapGroups(s);
    expect(sceneTrapGroups(s)).not.toBe(first);
  });
  it("outside users: a mechanism's action and own tile, another zone on the region, a region made from a tile", () => {
    const { s, region, tile, behavior, trap } = scene();
    const lever = region("lever"); const slab = region("slab"); const img = tile("img"); const dart = tile("dart");
    slab.flags["darsh-loot"] = { tile: img.id };
    const effect = region("effect");
    const trapB = trap(effect, { triggerRegion: slab.uuid });
    behavior(lever, "mech", MECHANISM_ZONE, { label: "Lever", tile: dart.uuid, actions: [{ type: "trap", target: trapB.uuid }] });
    behavior(slab, "macro", "darsh-loot.macro", { label: "Click" });
    const users = outsideUsers(s);
    expect(users.get(trapB.uuid).map(u => u.name)).toEqual(["Lever"]);
    expect(users.get(dart.uuid).map(u => u.name)).toEqual(["Lever"]);
    expect(users.get(slab.uuid).map(u => u.name)).toEqual(["Click"]);
    expect(users.get(img.uuid).map(u => u.name)).toEqual(["slab"]);
    expect(users.has(effect.uuid)).toBe(false);
  });
});

describe("the GM's « Delete the trap » entry (whole trap, no document named)", () => {
  const chest = { uuid: "CB", kind: "container", name: "Chest", elements: trapElements([el("carrier", "CB", "RegionBehavior", { parent: "CR", keep: "container" }),
    el("trigger", "CR", "Region", { keep: "container" }), el("effect", "CE")]) };
  const zone = { uuid: "ZB", kind: "zone", name: "Darts", elements: trapElements([el("carrier", "ZB", "RegionBehavior", { parent: "ZE" }), el("effect", "ZE"), el("trigger", "ZS")]) };
  it("a zone: all of it goes", () => {
    expect(ids(deletionPlan({ whole: ["ZB"], traps: [zone, chest] }).remove)).toEqual(["ZE", "ZS"]);
  });
  it("a chest: only its trap goes, the chest stays", () => {
    const plan = deletionPlan({ whole: ["CB"], traps: [zone, chest] });
    expect(ids(plan.remove)).toEqual(["CE"]);
    expect(plan.disable.map(d => d.uuid)).toEqual(["CB"]);
  });
  it("an unknown trap: no plan", () => {
    expect(deletionPlan({ whole: ["nope"], traps: [zone] })).toBeNull();
  });
});

describe("masking a trap = its whole group (lot 3a-4)", () => {
  const writable = (doc, inside=[]) => Object.assign(doc, { hidden: false, writes: [],
    polygonTree: { testPoint: point => inside.includes(point.x) },
    async update(data) { this.writes.push(data); if ( "hidden" in data ) this.hidden = data.hidden; } });
  it("a zone: its effect area or its trigger masks it (main's lot 1a rule, kept); its origin tile does not", async () => {
    const { trapMasked: masked, maskingRegions: regions } = await import("../module/scripts/adapter/trapped.mjs");
    const { s, region, tile, trap } = scene();
    const effect = writable(region("effect")); const slab = writable(region("slab")); const statue = tile("statue");
    trap(effect, { triggerRegion: slab.uuid, source: { uuid: statue.uuid, hidden } });
    const [h] = allTraps(s);
    expect(regions(h).map(r => r.id)).toEqual(["effect", "slab"]);
    expect(masked(h)).toBe(false);
    slab.hidden = true;
    expect(masked(h)).toBe(true);
    slab.hidden = false; effect.hidden = true;
    expect(masked(h)).toBe(true);
  });
  it("a door or a token: its `trap.masked` flag", async () => {
    const { trapMasked: masked } = await import("../module/scripts/adapter/trapped.mjs");
    expect(masked({ trap: { masked: true } })).toBe(true);
    expect(masked({ trap: {} })).toBe(false);
    expect(masked(null)).toBe(false);
  });
  const kept = (doc, id) => Object.assign(doc, { hidden: false, flags: {}, x: id, y: id, getFlag(scope, key) { return this.flags[scope]?.[key]; },
    async update(data) {
      if ( "hidden" in data ) this.hidden = data.hidden;
      const was = data["flags.darsh-loot.trapMaskWas"];
      this.flags["darsh-loot"] = ((was === undefined) || (was instanceof foundry.data.operators.ForcedDeletion)) ? {} : { trapMaskWas: was };
    } });
  const withTiles = s => Object.assign(s.tiles, { filter(fn) { return [...this.values()].filter(fn); } });
  it("masking writes every region of the group and shows them back; the origin tile is not written here (lot 3c review)", async () => {
    const { maskTrapGroup } = await import("../module/scripts/runtime/trap-mask.mjs");
    const { s, region, tile, trap } = scene();
    withTiles(s);
    const effect = writable(region("effect")); const slab = writable(region("slab"));
    const statue = kept(tile("statue"), "statue");
    trap(effect, { triggerRegion: slab.uuid, source: { uuid: statue.uuid, hidden } });
    const [h] = allTraps(s);
    await maskTrapGroup(h, true);
    expect([effect.hidden, slab.hidden, statue.hidden]).toEqual([true, true, false]);   // the tile: adapter/trap-origin.mjs, on the active GM
    expect(statue.getFlag("darsh-loot", "trapMaskWas")).toBeUndefined();
    await maskTrapGroup(h, false);
    expect([effect.hidden, slab.hidden]).toEqual([false, false]);
  });
  it("an origin tile masked before lot 3c (its trapMaskWas) is given back once when the trap comes back in play", async () => {
    const { maskTrapGroup } = await import("../module/scripts/runtime/trap-mask.mjs");
    const { s, region, tile, trap } = scene();
    withTiles(s);
    const effect = writable(region("effect"));
    const statue = kept(tile("statue"), "statue");
    statue.hidden = true; statue.flags["darsh-loot"] = { trapMaskWas: false };
    trap(effect, { source: { uuid: statue.uuid, hidden } });
    effect.hidden = true;
    await maskTrapGroup(allTraps(s)[0], false);
    expect([effect.hidden, statue.hidden]).toEqual([false, false]);
    expect(statue.getFlag("darsh-loot", "trapMaskWas")).toBeUndefined();
  });
  it("an origin tile inside the masked region is not written by the mask either: one owner, no memo here", async () => {
    const { maskTrapGroup } = await import("../module/scripts/runtime/trap-mask.mjs");
    const { s, region, tile, trap } = scene();
    withTiles(s);
    const image = kept(tile("image"), "image");
    const effect = writable(region("effect"), ["image"]);
    trap(effect, { source: { uuid: image.uuid, hidden } });
    const [h] = allTraps(s);
    await maskTrapGroup(h, true);
    expect(effect.hidden).toBe(true);
    expect(image.hidden).toBe(false);
    expect(image.getFlag("darsh-loot", "trapMaskWas")).toBeUndefined();
  });
});

describe("lot 3b: the follow graph (TRP-08, TRP-12, TRP-85)", () => {
  const el = (uuid, documentName, parent=null) => ({ uuid, documentName, roles: ["x"], parent });
  const zone = { uuid: "Z.b", kind: "zone", linked: true, elements: [el("Z.b", "RegionBehavior", "Z"), el("slab", "Region"), el("Z", "Region"), el("statue", "Tile")] };
  const door = { uuid: "door", kind: "door", linked: true, elements: [{ ...el("door", "Wall"), roles: ["carrier", "trigger"] }, el("blast", "Region"), { ...el("darts", "Tile"), roles: ["origin"] }] };
  const loose = { uuid: "L.b", kind: "zone", linked: false, elements: [el("L.b", "RegionBehavior", "L"), el("L", "Region"), el("plate", "Region")] };

  it("a behavior stands for its region; a door is never in the graph", () => {
    const edges = trapEdges([zone, door]);
    expect([...edges.get("Z")].sort()).toEqual(["slab", "statue"]);
    expect(edges.has("door")).toBe(false);
    expect([...edges.get("darts")]).toEqual(["blast"]);
  });
  it("an unlocked trap gives no move edges, but its levels still follow", () => {
    expect(trapEdges([loose]).size).toBe(0);
    expect([...trapEdges([loose], { onlyLinked: false }).get("L")]).toEqual(["plate"]);
  });
  it("followSet reaches each document once, never a start, and stops on loops", () => {
    const edges = new Map();
    addEdge(edges, "a", "b"); addEdge(edges, "b", "c"); addEdge(edges, "c", "a"); addEdge(edges, "c", "d");
    const reached = followSet(["a"], edges);
    expect([...reached.keys()].sort()).toEqual(["b", "c", "d"]);
    expect([...reached.values()].every(s => s === "a")).toBe(true);
  });
  it("moving the trigger moves the effect area and the origin; the image partner is skipped", () => {
    const moveEdges = trapEdges([zone]);
    addEdge(moveEdges, "slab", "slab-img");
    const plan = groupFollow([{ uuid: "slab", dx: 100, dy: 0, dz: 0, levels: null }], { moveEdges, skip: new Set(["slab-img"]) });
    expect([...plan.keys()].sort()).toEqual(["Z", "statue"]);
    expect(plan.get("Z")).toEqual({ dx: 100, dy: 0, dz: 0, levels: null });
  });
  it("two elements dragged together: each moves once, the rest once", () => {
    const plan = groupFollow([{ uuid: "slab", dx: 50, dy: 50, dz: 0 }, { uuid: "Z", dx: 50, dy: 50, dz: 0 }], { moveEdges: trapEdges([zone]) });
    expect([...plan.keys()]).toEqual(["statue"]);
  });
  it("TRP-219: a door's source takes its effect area along, never the door; the area moves alone", () => {
    const moveEdges = trapEdges([door]);
    expect([...groupFollow([{ uuid: "darts", dx: 10, dy: 0, dz: 0 }], { moveEdges }).keys()]).toEqual(["blast"]);
    expect(groupFollow([{ uuid: "blast", dx: 10, dy: 0, dz: 0 }], { moveEdges }).size).toBe(0);
    expect(trapEdges([{ ...door, elements: door.elements.slice(0, 2) }]).size).toBe(0);
  });
  it("unlocked: a move stays alone, a change of level takes the trap (TRP-12)", () => {
    const opts = { moveEdges: trapEdges([loose]), levelEdges: trapEdges([loose], { onlyLinked: false }) };
    expect(groupFollow([{ uuid: "plate", dx: 10, dy: 0, dz: 0 }], opts).size).toBe(0);
    const plan = groupFollow([{ uuid: "plate", dx: 0, dy: 0, dz: 0, levels: ["up"] }], opts);
    expect(plan.get("L")).toEqual({ dx: 0, dy: 0, dz: 0, levels: ["up"] });
  });
});

describe("TRP-216 to TRP-222: a token or a container leads, a zone moves alone", () => {
  const el = (uuid, documentName, roles, parent=null) => ({ uuid, documentName, roles, parent });
  const token = (id, zones, over={}) => ({ uuid: id, name: id, kind: "token", linked: true, free: true, own: `${id}-own`,
    elements: [el(id, "Token", ["carrier", "origin"]), el(`${id}-own`, "Region", ["trigger"]), ...zones.map(z => el(z, "Region", ["effect"]))], ...over });
  const chest = { uuid: "C.b", name: "C", kind: "container", linked: true,
    elements: [el("C.b", "RegionBehavior", ["carrier"], "C"), el("C", "Region", ["trigger"]), el("C-img", "Tile", ["image"]), el("gas", "Region", ["effect"])] };
  const door = { uuid: "D", name: "D", kind: "door", linked: true,
    elements: [el("D", "Wall", ["carrier", "trigger"]), el("blast", "Region", ["effect"]), el("darts", "Tile", ["origin"])] };
  const follows = (traps, move) => {
    const opts = { moveEdges: trapEdges(traps), levelEdges: trapEdges(traps, { onlyLinked: false }) };
    return [...groupFollow([{ dx: 0, dy: 0, dz: 0, levels: null, ...move }], opts).keys()].sort();
  };
  const ways = [{ dx: 100 }, { dz: 10 }, { levels: ["up"] }];
  it("the token takes its zones, whatever the move; a zone takes nothing", () => {
    const t = token("T", ["plate", "gas"]);
    for ( const way of ways ) {
      expect(follows([t], { uuid: "T", ...way })).toEqual(["T-own", "gas", "plate"]);
      expect(follows([t], { uuid: "gas", ...way })).toEqual([]);
    }
  });
  it("the squares of the token are the token: dragged, it comes along with its zones", () => {
    expect(follows([token("T", ["gas"])], { uuid: "T-own", dx: 100 })).toEqual(["T", "gas"]);
  });
  it("one region both trigger and effect area moves alone; an ungrouped trap's token too", () => {
    const both = { ...token("T", []), elements: [el("T", "Token", ["carrier"]), el("Z", "Region", ["trigger", "effect"])] };
    expect(follows([both], { uuid: "Z", dx: 100 })).toEqual([]);
    for ( const way of ways ) expect(follows([token("T", ["gas"], { linked: false })], { uuid: "T", ...way })).toEqual([]);
  });
  it("a container takes its effect area; the area moves alone", () => {
    expect(leaderOf(chest)).toBe("C");
    for ( const way of ways ) {
      expect(follows([chest], { uuid: "C", ...way })).toEqual(["C-img", "gas"]);
      expect(follows([chest], { uuid: "gas", ...way })).toEqual([]);
    }
  });
  it("a shared zone follows the token moved; the other trap stays, named apart", () => {
    const a = token("A", ["gas"]), b = token("B", ["gas", "plate"]);
    expect(follows([a, b], { uuid: "A", dx: 100 })).toEqual(["A-own", "gas"]);
    expect(alsoMoved({ own: ["A"], targets: ["gas"], traps: [a, b] })).toEqual({ whole: [], zones: ["B"] });
    expect(alsoMoved({ own: ["gas"], targets: [], traps: [a, b] })).toEqual({ whole: [], zones: [] });
  });
  it("a door without a source: its shared zone moved, the door is named apart", () => {
    const a = token("A", ["blast"]), bare = { ...door, name: "Door", elements: door.elements.slice(0, 2) };
    expect(alsoMoved({ own: ["A"], targets: ["blast"], traps: [a, bare] })).toEqual({ whole: [], zones: ["Door"] });
  });
  it("TRP-224: « its effect area follows » only when one does", () => {
    expect(areaFollows(door)).toBe(true);
    expect(areaFollows({ ...door, elements: door.elements.slice(0, 2) })).toBe(false);                            // no source
    expect(areaFollows({ ...door, elements: [door.elements[0], door.elements[2]] })).toBe(false);                 // no area
    expect(areaFollows(chest)).toBe(true);
    expect(areaFollows({ ...chest, elements: chest.elements.filter(e => !e.roles.includes("effect")) })).toBe(false);
  });
  it("a shared zone that is itself a container: the container leads on, named whole", () => {
    const a = token("A", ["C"]);
    expect(follows([a, chest], { uuid: "A", dx: 100 })).toEqual(["A-own", "C", "C-img", "gas"]);
    expect(alsoMoved({ own: ["A"], targets: ["C", "gas"], traps: [a, chest] })).toEqual({ whole: ["C"], zones: [] });
  });
});

describe("TRP-96: what a move dragged outside the moved trap", () => {
  const el = (uuid, documentName, parent=null) => ({ uuid, documentName, roles: ["x"], parent });
  const a = { uuid: "A.b", name: "Trap A", elements: [el("A.b", "RegionBehavior", "A"), el("A", "Region"), el("slab", "Region")] };
  const b = { uuid: "B.b", name: "", elements: [el("B.b", "RegionBehavior", "B"), el("B", "Region"), el("slab", "Region"), el("statue", "Tile")] };
  const lone = { uuid: "L.b", name: "Lone", elements: [el("L.b", "RegionBehavior", "L"), el("L", "Region"), el("plate", "Region")] };
  it("moving trap A's area: the shared slab drags trap B, named (fallback for a nameless trap)", () => {
    expect(alsoMoved({ own: ["A"], targets: ["slab", "B", "statue"], traps: [a, b, lone], fallback: "this trap" }).whole).toEqual(["this trap"]);
  });
  it("moving the shared slab itself: both traps are the moved ones, nothing named", () => {
    expect(alsoMoved({ own: ["slab"], targets: ["A", "B", "statue"], traps: [a, b] }).whole).toEqual([]);
  });
  it("a lone trap: only its own elements followed, nothing named", () => {
    expect(alsoMoved({ own: ["plate"], targets: ["L"], traps: [lone] }).whole).toEqual([]);
  });
  it("a container whose image is the origin is named; not when it is an element of the moved trap", () => {
    const containers = [{ uuid: "chest", name: "Chest" }];
    expect(alsoMoved({ own: ["A"], targets: ["slab", "chest"], traps: [a], containers }).whole).toEqual(["Chest"]);
    const c = { uuid: "C.b", name: "C", elements: [el("C.b", "RegionBehavior", "C"), el("C", "Region"), el("chest", "Region")] };
    expect(alsoMoved({ own: ["C"], targets: ["chest"], traps: [c], containers }).whole).toEqual([]);
  });
  it("a long list is cut with the count of the rest", () => {
    expect(cutNames(["a", "b", "c", "d", "e"])).toEqual({ shown: ["a", "b", "c"], rest: 2 });
    expect(cutNames(["a"])).toEqual({ shown: ["a"], rest: 0 });
  });
});
