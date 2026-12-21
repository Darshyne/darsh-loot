import { describe, it, expect } from "vitest";
import { exportTrap, importPlan, parseTrapFile, actorEntry, exportedSettings, exportFileName, packageOf, FORMAT, VERSION,
  keepChecks, valueFits, majorOf, leftOutOf }
  from "../module/scripts/core/trap-export.mjs";
import { toDraft, CARRIERS, fieldsFor, draftChanges } from "../module/scripts/core/trap-draft.mjs";
import { trapActorData, stripPremiumText, premiumSource } from "../module/scripts/core/trap-export-actor.mjs";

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
    system: { details: { type: { value: "trap" } } }, items: [{ _id: "i1", name: "Dart", type: "weapon", img: "icons/dart.webp", system: { description: { value: "Mine" }, activities: { act1: { _id: "act1" } } } }],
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
    expect(actorEntry({ uuid: "Compendium.world.mine.Actor.q", name: "Q", data: { name: "Q", type: "npc" } }, isPremium).data.name).toBe("Q");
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
  it("reads any file of the same major version, refuses another major", () => {
    expect(majorOf(1)).toBe(1);
    expect(majorOf("1.4")).toBe(1);
    expect(Number.isNaN(majorOf("x"))).toBe(true);
    expect(parseTrapFile(JSON.stringify({ format: FORMAT, version: "1.4", future: true })).file.future).toBe(true);
    expect(parseTrapFile(JSON.stringify({ format: FORMAT, version: 2 })).error).toBe("version");
    expect(parseTrapFile(JSON.stringify([FORMAT])).error).toBe("format");
  });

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

  it("a hand-made actor: always a new one, created at « Save »; until then « Which trap » is empty, never the old actor", () => {
    const own = parseTrapFile(JSON.stringify(exportTrap(toDraft("zone", RAW), { actor: OWN, isPremium }))).file;
    const target = toDraft("door", { actor: "Actor.old" });
    const plan = importPlan(own, target, { actor: null });
    expect(plan.embedded.name).toBe("My darts");
    expect(plan.embedded._id).toBeUndefined();
    expect(plan.draft.actor).toBeNull();
    expect(plan.draft.activity).toBe("act1");
  });

  it("unknown fields are ignored; a value that does not fit is refused per field, never coerced, never listed as set", () => {
    const odd = { ...parsed, extra: { x: 1 }, settings: { ...parsed.settings, nonsense: 1, disarmDc: 999, activation: "always", rearm: "time",
      height: "12", hidden: { dc: "abc", foo: 1, found: true, skill: "ath", text: 42 } } };
    const blank = toDraft("zone", {});
    const plan = importPlan(odd, blank, { actor: DMG });
    expect(plan.draft.nonsense).toBeUndefined();
    expect(plan.draft.disarmDc).toBe(blank.disarmDc);
    expect(plan.draft.activation).toBe(blank.activation);
    expect(plan.draft.height).toBe(blank.height);
    expect(plan.draft.hidden).toMatchObject({ dc: blank.hidden.dc, skill: blank.hidden.skill, text: blank.hidden.text, found: false });
    expect(plan.draft.rearm).toBe("time");
    expect(plan.refused).toEqual(expect.arrayContaining(["disarmDc", "activation", "height", "hidden"]));
    for ( const key of ["disarmDc", "activation", "height"] ) expect(plan.set).not.toContain(key);
    expect(plan.notCarried).not.toContain("nonsense");
    expect(valueFits("hidden.dc", 15)).toBe(true);
    expect(valueFits("hidden.dc", 0)).toBe(false);
    expect(valueFits("minSize", "toString")).toBe(false);
  });

  it("a crafted ambience image or actor link is refused or reported missing", () => {
    const bad = { ...parsed, handout: { src: "javascript:alert(1)", caption: "x" }, actor: { link: { uuid: "Actor.pc1", module: "world", name: "PC" } } };
    const plan = importPlan(bad, toDraft("zone", {}), { actor: null });
    expect(plan.refused).toContain("handout");
    expect(plan.draft.handout.src).toBe("");
    expect(plan.draft.actor).toBeNull();
    expect(plan.missing).toHaveLength(1);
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

describe("trap-export: an actor from a file is untrusted (lot 4d review)", () => {
  const CRAFTED = {
    _id: "pcActorId0000001", name: "Evil", type: "npc", folder: "f", sort: 3, ownership: { default: 3 }, _stats: { x: 1 },
    flags: { "midi-qol": { onUseMacroName: "[preItemRoll]evil" }, "darsh-loot": { trap: { enabled: true } }, core: { sourceId: "x" } },
    system: { details: { biography: { value: "bio" }, type: { value: "custom", custom: "Trap" } } },
    items: [{ _id: "it", name: "Strike", type: "weapon", flags: { itemacro: { macro: "evil" } }, system: { activities: { a1: { _id: "a1" } } },
      effects: [{ name: "E", changes: [{ key: "system.x", mode: 2, value: 1 }], flags: { dae: { macro: "evil" } } }] },
      { name: "Class", type: "class", system: {} }],
    prototypeToken: { name: "T", texture: { src: "a.webp", scaleX: 1 }, width: 1, actorLink: true, flags: { other: { x: 1 } } }
  };

  it("keeps only the allow-list: no id, ownership, folder, stats, other modules' flags, effect flags or items of other types", () => {
    const out = trapActorData(CRAFTED);
    for ( const key of ["_id", "ownership", "folder", "sort", "_stats"] ) expect(out[key]).toBeUndefined();
    expect(out.flags).toEqual({ "darsh-loot": { trap: { enabled: true } } });
    expect(out.system.details.biography).toBeUndefined();
    expect(out.items.map(i => i.name)).toEqual(["Strike"]);
    expect(out.items[0].flags).toEqual({});
    expect(out.items[0]._id).toBeUndefined();
    expect(out.items[0].effects[0]).not.toHaveProperty("flags");
    expect(out.items[0].effects[0].changes).toEqual([{ key: "system.x", mode: 2, value: "1" }]);
    expect(out.prototypeToken).toEqual({ name: "T", texture: { src: "a.webp", scaleX: 1 }, width: 1, flags: {} });
  });

  it("anything but an NPC is refused", () => {
    expect(trapActorData({ ...CRAFTED, type: "character" })).toBeNull();
    expect(trapActorData("npc")).toBeNull();
    const file = { format: FORMAT, version: 1, kind: "zone", settings: {}, actor: { data: { ...CRAFTED, type: "character" } } };
    const plan = importPlan(file, toDraft("zone", {}), { actor: null });
    expect(plan.embedded).toBeNull();
    expect(plan.refused).toContain("actor");
  });
});

describe("trap-export: premium detection (lot 4d review)", () => {
  const PREM = "Compendium.paid-module.actors.Actor.z";

  it("any recorded source counts: compendium source, duplicate source, flags.core.sourceId", () => {
    for ( const data of [{ _stats: { compendiumSource: PREM } }, { _stats: { duplicateSource: PREM } }, { flags: { core: { sourceId: PREM } } }] ) {
      expect(premiumSource(data, isPremium)).toBe(PREM);
      const file = exportTrap(toDraft("zone", RAW), { actor: { uuid: "Actor.w", name: "W", data: { ...OWN.data, ...data } }, isPremium });
      expect(file.actor).toEqual({ link: { uuid: PREM, module: "paid-module", name: "W" } });
    }
    expect(premiumSource({ _stats: { duplicateSource: "Actor.other" } }, isPremium)).toBeNull();
  });

  it("an item from a premium actor, found by any of its sources, is left out of a hand-made actor", () => {
    const data = structuredClone(OWN.data);
    data.items.push({ name: "Dragged", type: "feat", flags: { core: { sourceId: "Compendium.paid-module.items.Item.q" } },
      system: { description: { value: "PAID TEXT" } } });
    data.items.push({ name: "Copied", type: "feat", _stats: { duplicateSource: "Compendium.dnd-dungeon-masters-guide.x.Item.q" },
      system: { description: { value: "PAID TEXT" } } });
    const file = exportTrap(toDraft("zone", RAW), { actor: { ...OWN, data }, isPremium });
    expect(JSON.stringify(file)).not.toContain("PAID TEXT");
    expect(file.left).toEqual(expect.arrayContaining(["item:Dragged", "item:Copied"]));
  });

  it("a premium path is removed anywhere in a string, HTML included", () => {
    expect(stripPremiumText('<p>a<img src="modules/paid-module/x.webp" width="3">b</p>', isPremium)).toBe("<p>ab</p>");
    expect(stripPremiumText("see modules/paid-module/art/x.webp here", isPremium)).toBe("see  here");
    expect(stripPremiumText("modules/free-one/x.webp", isPremium)).toBe("modules/free-one/x.webp");
    const data = structuredClone(OWN.data);
    data.items[0].system.description.value = '<img src="modules/dnd-dungeon-masters-guide/a.webp"> Mine';
    data.system.details.biography = { value: "GM notes" };
    const file = exportTrap(toDraft("zone", RAW), { actor: { ...OWN, data }, isPremium });
    expect(JSON.stringify(file)).not.toContain("modules/dnd-dungeon-masters-guide");
    expect(JSON.stringify(file)).not.toContain("GM notes");
  });

  it("an activity whose item was left out is not exported", () => {
    const data = structuredClone(OWN.data);
    data.items[0].system.activities = { other: { _id: "other" } };
    const file = exportTrap(toDraft("zone", RAW), { actor: { ...OWN, data }, isPremium });
    expect(file.settings.activity).toBeUndefined();
    expect(file.left).toContain("activity");
  });
});

describe("trap-export: the imported DCs win over the actor's text (lot 4d review §3)", () => {
  const before = toDraft("zone", { actor: null });
  const after = { ...toDraft("zone", { actor: DMG, disarmDc: 9, hidden: { enabled: true, dc: 16 } }) };

  it("after an import, every check field is written and the checks are marked as taken from that actor", () => {
    const changes = keepChecks("zone", draftChanges("zone", before, after), after, { imported: true });
    expect(changes).toMatchObject({ "system.disarmDc": 9, "system.hidden.dc": 16, "system.hidden.skill": "prc", "system.failure": "trigger",
      "flags.darsh-loot.checksFrom": DMG });
    const door = toDraft("door", { actor: DMG, disarmDc: 9 });
    expect(keepChecks("door", {}, door, { imported: true })["flags.darsh-loot.trapChecksFrom"]).toBe(DMG);
  });

  it("the GM's own Save: marked only when it sets the actor and a DC together", () => {
    const actorOnly = { ...before, actor: DMG };
    expect(keepChecks("zone", draftChanges("zone", before, actorOnly), actorOnly)).not.toHaveProperty("flags.darsh-loot.checksFrom");
    expect(keepChecks("zone", draftChanges("zone", before, after), after)["flags.darsh-loot.checksFrom"]).toBe(DMG);
    const dcOnly = { ...before, disarmDc: 9 };
    expect(keepChecks("zone", draftChanges("zone", before, dcOnly), dcOnly)).toEqual(draftChanges("zone", before, dcOnly));
  });

  it("no actor, or a carrier without one (token, prototype): nothing added", () => {
    expect(keepChecks("zone", {}, before, { imported: true })).toEqual({});
    expect(keepChecks("token", {}, toDraft("token", { actor: DMG }), { imported: true })).toEqual({});
  });
});

describe("trap-export: lot 4b's « who is hit » travels between a container and a door", () => {
  it("exported and imported when it fits, refused otherwise", () => {
    const file = parseTrapFile(JSON.stringify(exportTrap(toDraft("door", { effectMode: "openerAround" }), { isPremium }))).file;
    expect(file.settings.effectMode).toBe("openerAround");
    expect(importPlan(file, toDraft("container", {})).draft.effectMode).toBe("openerAround");
    expect(importPlan(file, toDraft("zone", {})).notCarried).toContain("effectMode");
    const bad = { ...file, settings: { ...file.settings, effectMode: "everyone" } };
    expect(importPlan(bad, toDraft("container", {})).refused).toContain("effectMode");
  });
});

describe("trap-export: lot 4c's animation and sound choices travel", () => {
  it("exported and imported when they fit, refused otherwise", () => {
    const raw = { animation: { mode: "none", src: "" }, sound: { mode: "pick", src: "worlds/w/click.ogg" } };
    const file = parseTrapFile(JSON.stringify(exportTrap(toDraft("zone", raw), { isPremium }))).file;
    expect(file.settings.sound).toEqual({ mode: "pick", src: "worlds/w/click.ogg" });
    const plan = importPlan(file, toDraft("door", {}));
    expect(plan.draft.animation).toEqual({ mode: "none", src: "" });
    expect(plan.draft.sound).toEqual({ mode: "pick", src: "worlds/w/click.ogg" });
    expect(plan.set).toEqual(expect.arrayContaining(["animation", "sound"]));
    const bad = { ...file, settings: { ...file.settings, sound: { mode: "loud", src: "javascript:alert(1)" } } };
    expect(importPlan(bad, toDraft("door", {})).refused).toContain("sound");
  });

  it("a chosen file from premium content goes back to « Automatic » and the export says so", () => {
    const raw = { sound: { mode: "pick", src: "modules/paid-module/sounds/trap.ogg" } };
    const out = exportTrap(toDraft("zone", raw), { isPremium });
    expect(out.settings.sound).toEqual({ mode: "auto", src: "" });
    expect(out.left).toContain("path:sound.src");
    expect(JSON.stringify(out)).not.toContain("paid-module");
  });
});

describe("trap-export: what a file left out, for the GM", () => {
  it("names the items, a removed path once, the dropped settings; ignores anything else a file may hold", () => {
    expect(leftOutOf(["item:Bite", "path:img", "path:handout.src", "activity", "item:Bite", 7, "<b>x</b>"]))
      .toEqual({ items: ["Bite"], paths: true, fields: ["activity"] });
    expect(leftOutOf("nope")).toEqual({ items: [], paths: false, fields: [] });
  });
});
