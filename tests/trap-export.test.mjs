import { describe, it, expect } from "vitest";
import { exportTrap, importPlan, parseTrapFile, actorEntry, exportedSettings, exportFileName, packageOf, FORMAT, VERSION }
  from "../module/scripts/core/trap-export.mjs";
import { toDraft, CARRIERS, fieldsFor } from "../module/scripts/core/trap-draft.mjs";

const PREMIUM = new Set(["dnd-dungeon-masters-guide", "paid-module"]);
const isPremium = id => PREMIUM.has(id);
const DMG = "Compendium.dnd-dungeon-masters-guide.actors.Actor.abc123";

const RAW = {
  label: "Darts", actor: "Actor.own1", activity: "act1", triggerRegion: "Scene.s.Region.t", activation: "click", trigger: "both",
  minSize: "med", height: 5, initiative: 18, effectRegion: "Scene.s.Region.e", armed: false, rearm: "time", delay: 30, triggeredAt: 1234,
  disarmDc: 13, disarmCheck: "arc", failure: "nothing", disarmed: true, enabled: true,
  source: { uuid: "Scene.s.Tile.u", hidden: { enabled: true, skill: "inv", dc: 12, passive: 15, radius: 10, found: true, text: "src" } },
  hidden: { enabled: true, skill: "prc", dc: 15, passive: 10, radius: 15, found: true, text: "a glint" }
};
const HANDOUT = { src: "worlds/w/darts.webp", caption: "Small holes" };
const extras = kind => ({ handout: ["zone", "door", "token"].includes(kind) ? HANDOUT : null, enabled: true });
const OWN = { uuid: "Actor.own1", name: "My darts", source: null,
  data: { _id: "own1", name: "My darts", type: "npc", img: "worlds/w/darts.webp", ownership: { default: 0 }, folder: "f1", _stats: { x: 1 },
    system: { details: { type: { value: "trap" } } }, items: [{ _id: "i1", name: "Dart", img: "icons/dart.webp", system: { description: { value: "Mine" } } }],
    prototypeToken: { texture: { src: "worlds/w/token.webp" } } } };

/** Collects every string of an object (to look for premium text or paths). */
const strings = obj => JSON.stringify(obj);

describe("trap-export: what goes into the file", () => {
  it("leaves the state and the scene's ids out, for every carrier", () => {
    for ( const kind of CARRIERS ) {
      const file = exportTrap(toDraft(kind, RAW, extras(kind)), { name: "Darts", actor: OWN, isPremium });
      const text = strings(file.settings);
      for ( const key of ["armed", "disarmed", "triggeredAt", "triggerRegion", "effectRegion", "\"found\"", "Scene.s"] ) expect(text).not.toContain(key);
      expect(file.format).toBe(FORMAT);
      expect(file.version).toBe(VERSION);
      expect(file.kind).toBe(kind);
    }
  });

  it("keeps the settings a GM chose", () => {
    const s = exportedSettings(toDraft("zone", RAW));
    expect(s).toMatchObject({ label: "Darts", activity: "act1", activation: "click", minSize: "med", height: 5, initiative: 18, rearm: "time",
      delay: 30, disarmDc: 13, disarmCheck: "arc", failure: "nothing" });
    expect(s.hidden).toEqual({ enabled: true, skill: "prc", dc: 15, passive: 10, radius: 15, text: "a glint" });
    expect(s.source.hidden.dc).toBe(12);
  });

  it("a DMG actor goes as a link only: no text, no image, no data", () => {
    const actor = { uuid: DMG, name: "Collapsing Roof", source: null, data: { name: "x", system: { description: { value: "PREMIUM TEXT" } }, img: "modules/dnd-dungeon-masters-guide/a.webp" } };
    const file = exportTrap(toDraft("zone", { ...RAW, actor: DMG }), { name: "Roof", actor, isPremium });
    expect(file.actor).toEqual({ link: { uuid: DMG, module: "dnd-dungeon-masters-guide", name: "Collapsing Roof" } });
    expect(strings(file)).not.toContain("PREMIUM TEXT");
    expect(strings(file)).not.toContain("modules/dnd-dungeon-masters-guide/a.webp");
  });

  it("a world actor imported from a premium module goes as the link of its source", () => {
    const actor = { ...OWN, source: DMG, data: { ...OWN.data, system: { description: { value: "PREMIUM TEXT" } } } };
    const file = exportTrap(toDraft("door", RAW), { actor, isPremium });
    expect(file.actor.link.uuid).toBe(DMG);
    expect(file.actor.data).toBeUndefined();
    expect(strings(file)).not.toContain("PREMIUM TEXT");
  });

  it("a hand-made actor goes into the file whole, without ownership, folder or stats (TRP-94)", () => {
    const file = exportTrap(toDraft("zone", RAW), { actor: OWN, isPremium });
    expect(file.actor.data.name).toBe("My darts");
    expect(file.actor.data.items[0].system.description.value).toBe("Mine");
    for ( const key of ["ownership", "folder", "_stats"] ) expect(file.actor.data[key]).toBeUndefined();
  });

  it("a hand-made actor loses an item from a premium module and every premium path", () => {
    const data = structuredClone(OWN.data);
    data.img = "modules/paid-module/art/darts.webp";
    data.items.push({ name: "Paid item", _stats: { compendiumSource: "Compendium.paid-module.items.Item.z" }, system: { description: { value: "PAID" } } });
    const file = exportTrap(toDraft("zone", RAW), { actor: { ...OWN, data }, isPremium });
    expect(strings(file)).not.toContain("PAID");
    expect(strings(file)).not.toContain("modules/paid-module");
    expect(file.actor.data.items).toHaveLength(1);
    expect(file.left).toEqual(expect.arrayContaining(["item:Paid item", "path:img"]));
  });

  it("an actor of a free module's compendium is a link too (it exists wherever the module is)", () => {
    expect(actorEntry({ uuid: "Compendium.dnd5e.monsters.Actor.q", name: "Q" }, isPremium).link.module).toBe("dnd5e");
    expect(actorEntry({ uuid: "Compendium.world.mine.Actor.q", name: "Q", data: { name: "Q" } }, isPremium).data.name).toBe("Q");
  });

  it("a premium ambience image is removed, a world one kept", () => {
    const draft = toDraft("zone", RAW, { handout: { src: "modules/dnd-dungeon-masters-guide/h.webp", caption: "c" } });
    expect(exportTrap(draft, { isPremium }).handout).toEqual({ src: "", caption: "c" });
    expect(exportTrap(toDraft("zone", RAW, { handout: HANDOUT }), { isPremium }).handout).toEqual(HANDOUT);
  });

  it("no actor: no activity in the file", () => {
    const file = exportTrap(toDraft("zone", { ...RAW, actor: null }), { isPremium });
    expect(file.actor).toBeNull();
    expect(file.settings.activity).toBeUndefined();
  });

  it("names a file from the trap's name", () => {
    expect(exportFileName("Fléchettes empoisonnées !")).toBe("trap-flechettes-empoisonnees.json");
    expect(exportFileName("")).toBe("trap-export.json");
    expect(packageOf(DMG)).toBe("dnd-dungeon-masters-guide");
  });
});

describe("trap-export: reading a file", () => {
  it("refuses what is not a trap file", () => {
    expect(parseTrapFile("{oops").error).toBe("json");
    expect(parseTrapFile(JSON.stringify({ format: "other" })).error).toBe("format");
    expect(parseTrapFile(JSON.stringify({ format: FORMAT, version: 99 })).error).toBe("version");
    expect(parseTrapFile(JSON.stringify({ format: FORMAT, version: 1 })).file.version).toBe(1);
  });
});

describe("trap-export: import onto a window's draft", () => {
  const file = exportTrap(toDraft("zone", RAW, extras("zone")), { name: "Darts", actor: { uuid: DMG, name: "Roof" }, isPremium });
  const parsed = parseTrapFile(JSON.stringify(file)).file;

  it("round trip on each carrier: what the carrier can hold comes back, the state stays the target's", () => {
    for ( const kind of CARRIERS ) {
      const target = toDraft(kind, { armed: true, disarmed: false, hidden: { found: false } }, { enabled: false });
      const plan = importPlan(parsed, target, { actor: DMG });
      const fields = fieldsFor(kind);
      const d = plan.draft;
      expect(d.armed).toBe(true);
      expect(d.disarmed).toBe(false);
      expect(d.hidden.found).toBe(false);
      expect(d.triggerRegion).toBeNull();
      expect(d.source.uuid).toBeNull();
      expect(d.disarmDc).toBe(13);
      expect(d.hidden.dc).toBe(15);
      expect(d.rearm).toBe("time");
      if ( fields.has("actor") ) { expect(d.actor).toBe(DMG); expect(d.activity).toBe("act1"); }
      else expect(plan.notCarried).toContain("actor");
      if ( fields.has("activation") ) expect(d.activation).toBe("click"); else expect(plan.notCarried).toContain("activation");
      if ( fields.has("handout") ) expect(d.handout).toEqual(HANDOUT);
      if ( fields.has("enabled") ) expect(d.enabled).toBe(true);
      expect(plan.kindDiffers).toBe(kind !== "zone");
    }
  });

  it("a link not found in this world: said, and « Which trap » stays empty", () => {
    const target = toDraft("zone", { actor: "Actor.old" });
    const plan = importPlan(parsed, target, { actor: null });
    expect(plan.missing).toEqual([{ uuid: DMG, module: "dnd-dungeon-masters-guide", name: "Roof" }]);
    expect(plan.draft.actor).toBeNull();
    expect(plan.draft.activity).toBe("");
    expect(plan.set).not.toContain("actor");
  });

  it("a hand-made actor: reused when the same one exists, else created at « Save »", () => {
    const own = parseTrapFile(JSON.stringify(exportTrap(toDraft("zone", RAW), { actor: OWN, isPremium }))).file;
    const target = toDraft("door", {});
    expect(importPlan(own, target, { actor: "Actor.own1" }).draft.actor).toBe("Actor.own1");
    const plan = importPlan(own, target, { actor: null });
    expect(plan.embedded.name).toBe("My darts");
    expect(plan.draft.actor).toBeNull();
  });

  it("unknown fields are ignored, wrong values coerced or refused", () => {
    const odd = { ...parsed, settings: { ...parsed.settings, nonsense: 1, disarmDc: 999, hidden: { dc: "abc", foo: 1, found: true } } };
    const plan = importPlan(odd, toDraft("zone", {}), { actor: DMG });
    expect(plan.draft.nonsense).toBeUndefined();
    expect(plan.draft.disarmDc).toBe(toDraft("zone", {}).disarmDc);
    expect(plan.draft.hidden.found).toBe(false);
    expect(plan.notCarried).not.toContain("nonsense");
  });

  it("a hazard file on a trap zone takes only what a trap has; the variant is never changed", () => {
    const hazard = { ...parsed, variant: "hazard" };
    const plan = importPlan(hazard, toDraft("zone", {}), { actor: DMG });
    expect(plan.variantDiffers).toBe(true);
    expect(plan.draft.variant).toBe("trap");
    const onHazard = importPlan(parsed, toDraft("zone", { variant: "hazard" }), { actor: DMG });
    expect(onHazard.draft.variant).toBe("hazard");
    expect(onHazard.notCarried).toEqual(expect.arrayContaining(["hidden", "rearm"]));
  });
});
