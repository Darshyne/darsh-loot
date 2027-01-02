import { describe, it, expect } from "vitest";
import { exportTrap, importPlan, parseTrapFile, actorEntry, exportedSettings, exportFileName, packageOf, FORMAT, VERSION,
  keepChecks, valueFits, majorOf, leftOutOf }
  from "../module/scripts/core/trap-export.mjs";
import { toDraft, CARRIERS, fieldsFor, draftChanges } from "../module/scripts/core/trap-draft.mjs";
import { stripPremiumText, isPremium, localPath, compendiumLink, actorName, NAME_MAX }
  from "../module/scripts/core/trap-export-link.mjs";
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
/** A trap actor made in this world: its name only may travel. */
const OWN = { uuid: "Actor.own1", name: "My darts", sources: [] };

/** Collects every string of an object (to look for premium text or paths). */
const strings = obj => JSON.stringify(obj);

describe("trap-export: what goes into the file", () => {
  it("leaves the state and the scene's ids out, for every carrier", () => {
    for ( const kind of CARRIERS ) {
      const file = exportTrap(toDraft(kind, RAW, extras(kind)), { name: "Darts", actor: OWN });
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

  it("« Same as the trigger » (TRP-136) travels; a file from before the box describes an origin found on its own", () => {
    const like = toDraft("zone", { ...RAW, source: { ...RAW.source, likeTrigger: true } });
    expect(exportedSettings(like).source.likeTrigger).toBe(true);
    const born = toDraft("zone", { source: { likeTrigger: true } });
    const take = settings => importPlan({ kind: "zone", settings }, born).draft.source;
    expect(take({ source: { hidden: { dc: 12 } } })).toMatchObject({ likeTrigger: false, hidden: { dc: 12 } });
    expect(take({ source: { likeTrigger: true, hidden: { dc: 12 } } }).likeTrigger).toBe(true);
    expect(take({ hidden: { dc: 12 } }).likeTrigger).toBe(true);
    expect(importPlan({ kind: "zone", settings: { source: { likeTrigger: "yes" } } }, born)).toMatchObject({ refused: ["source.likeTrigger"] });
  });

  it("a DMG actor goes as a link only: no text, no image, no data", () => {
    const file = exportTrap(toDraft("zone", { ...RAW, actor: DMG }), { name: "Roof", actor: { uuid: DMG, name: "Collapsing Roof" } });
    expect(file.actor).toEqual({ name: "Collapsing Roof", link: { uuid: DMG, module: "dnd-dungeon-masters-guide" } });
    expect(file.settings.activity).toBe("act1");
  });

  it("a world actor with a compendium source goes as the link of that source (any recorded source)", () => {
    for ( const sources of [[DMG], ["Actor.other", DMG]] ) {
      expect(exportTrap(toDraft("door", RAW), { actor: { ...OWN, sources } }).actor.link).toEqual({ uuid: DMG, module: "dnd-dungeon-masters-guide" });
    }
    expect(compendiumLink("Actor.w", ["Compendium.dnd5e.monsters.Actor.q"]).module).toBe("dnd5e");
    expect(compendiumLink("Compendium.world.mine.Actor.q", [])).toBeNull();
    expect(compendiumLink("Actor.w", ["Compendium.paid-module.items.Item.q"])).toBeNull();
  });

  it("an actor made in this world: its name only, no data, no activity (TRP-94 reversed, « Route 1 »)", () => {
    const file = exportTrap(toDraft("zone", RAW), { actor: OWN });
    expect(file.actor).toEqual({ name: "My darts" });
    expect(file.settings.activity).toBeUndefined();
    expect(file.left).toContain("activity");
    expect(actorName("x".repeat(500))).toHaveLength(NAME_MAX);
    expect(actorName("a\nb")).toBe("a b");
    expect(actorName({ evil: 1 })).toBe("");
  });

  it("a premium ambience image is removed, a world one kept", () => {
    const draft = toDraft("zone", RAW, { handout: { src: "modules/dnd-dungeon-masters-guide/h.webp", caption: "c" } });
    expect(exportTrap(draft, {}).handout).toEqual({ src: "", caption: "c" });
    expect(exportTrap(toDraft("zone", RAW, { handout: HANDOUT }), {}).handout).toEqual(HANDOUT);
  });

  it("no actor: no activity in the file", () => {
    const file = exportTrap(toDraft("zone", { ...RAW, actor: null }), {});
    expect(file.actor).toBeNull();
    expect(file.settings.activity).toBeUndefined();
    expect(actorEntry(null)).toBeNull();
    expect(actorEntry({ uuid: "Compendium.world.mine.Actor.q", name: "Q" })).toEqual({ name: "Q" });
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
  const file = exportTrap(toDraft("zone", RAW, extras("zone")), { name: "Darts", actor: { uuid: DMG, name: "Roof" } });
  const parsed = parseTrapFile(JSON.stringify(file)).file;
  const FOUND = { actor: DMG, activities: new Set(["act1"]) };

  it("round trip on each carrier: what the carrier can hold comes back, the state stays the target's", () => {
    for ( const kind of CARRIERS ) {
      const target = toDraft(kind, { armed: true, disarmed: false, hidden: { found: false } }, { enabled: false });
      const plan = importPlan(parsed, target, FOUND);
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

  it("(a) a link that resolves here: relinked, its activity kept only if that actor has it", () => {
    const plan = importPlan(parsed, toDraft("zone", { actor: "Actor.old" }), FOUND);
    expect(plan.draft.actor).toBe(DMG);
    expect(plan.draft.activity).toBe("act1");
    expect(plan.missing).toEqual([]);
    const other = importPlan(parsed, toDraft("zone", {}), { actor: DMG, activities: new Set(["zzz"]) });
    expect(other.draft.activity).toBe("");
    expect(other.refused).toContain("activity");
  });

  it("(b) a link not found in this world: said, and « Which trap » is emptied for the GM to choose", () => {
    const plan = importPlan(parsed, toDraft("zone", { actor: "Actor.old", activity: "x" }), { actor: null });
    expect(plan.missing).toEqual([{ name: "Roof", module: "dnd-dungeon-masters-guide", made: false }]);
    expect(plan.draft.actor).toBeNull();
    expect(plan.draft.activity).toBe("");
    expect(plan.set).not.toContain("actor");
  });

  it("(c) a hand-made actor: its name only, nothing created, the GM chooses", () => {
    const own = parseTrapFile(JSON.stringify(exportTrap(toDraft("zone", RAW), { actor: OWN }))).file;
    const plan = importPlan(own, toDraft("door", { actor: "Actor.old" }), { actor: null });
    expect(plan.missing).toEqual([{ name: "My darts", module: "", made: true }]);
    expect(plan.draft.actor).toBeNull();
    expect(plan).not.toHaveProperty("embedded");
  });

  it("a crafted file cannot bring an actor's data, nor an activity without a link", () => {
    const crafted = { ...parsed, settings: { ...parsed.settings, activity: "act1" },
      actor: { name: "<img src=x onerror=alert(1)>".repeat(30), data: { type: "npc", system: { evil: true } } } };
    const plan = importPlan(crafted, toDraft("zone", {}), { actor: null });
    expect(plan.draft.actor).toBeNull();
    expect(plan.draft.activity).toBe("");
    expect(plan.missing[0].name.length).toBeLessThanOrEqual(NAME_MAX);
    expect(JSON.stringify(plan.draft)).not.toContain("evil");
  });

  it("unknown fields are ignored; a value that does not fit is refused per field, never coerced, never listed as set", () => {
    const odd = { ...parsed, extra: { x: 1 }, settings: { ...parsed.settings, nonsense: 1, disarmDc: 999, activation: "always", rearm: "time",
      height: "12", hidden: { dc: "abc", foo: 1, found: true, skill: "unknown", text: 42 } } };
    const blank = toDraft("zone", {});
    const plan = importPlan(odd, blank, FOUND);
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
    const plan = importPlan(hazard, toDraft("zone", {}), FOUND);
    expect(plan.variantDiffers).toBe(true);
    expect(plan.draft.variant).toBe("trap");
    const onHazard = importPlan(parsed, toDraft("zone", { variant: "hazard" }), FOUND);
    expect(onHazard.draft.variant).toBe("hazard");
    expect(onHazard.notCarried).toEqual(expect.arrayContaining(["hidden", "rearm"]));
  });
});

describe("trap-export: « out of play » never travels (lot 5, TRP-42)", () => {
  it("an exported trap made out of play holds no `masked`, for every carrier", () => {
    for ( const kind of CARRIERS ) {
      const file = exportTrap(toDraft(kind, { ...RAW, masked: true }, extras(kind)), { name: "Darts", actor: OWN });
      expect(JSON.stringify(file)).not.toContain("masked");
    }
  });

  it("a file carrying `masked: true` at any depth sets nothing", () => {
    const file = parseTrapFile(JSON.stringify(exportTrap(toDraft("zone", RAW, extras("zone")), { name: "Darts", actor: { uuid: DMG, name: "Roof" } }))).file;
    const crafted = { ...file, masked: true, settings: { ...file.settings, masked: true, hidden: { ...file.settings.hidden, masked: true },
      source: { ...file.settings.source, masked: true, hidden: { ...file.settings.source?.hidden, masked: true } } } };
    for ( const kind of CARRIERS ) {
      const plan = importPlan(crafted, toDraft(kind, {}, { enabled: false }), { actor: DMG, activities: new Set(["act1"]) });
      expect(JSON.stringify(plan.draft)).not.toContain("masked");
      expect(plan.set).not.toContain("masked");
    }
  });
});

describe("trap-export: premium content and paths (lot 4d review)", () => {
  it("anything but world, dnd5e and this module counts as premium, installed or not", () => {
    for ( const id of ["world", "dnd5e", "darsh-loot"] ) expect(isPremium(id)).toBe(false);
    for ( const id of ["dnd-dungeon-masters-guide", "paid-module", "not-installed-here"] ) expect(isPremium(id)).toBe(true);
  });

  it("a premium path is removed anywhere in a string, HTML included", () => {
    expect(stripPremiumText('<p>a<img src="modules/paid-module/x.webp" width="3">b</p>')).toBe("<p>ab</p>");
    expect(stripPremiumText("see modules/paid-module/art/x.webp here")).toBe("see  here");
    expect(stripPremiumText("modules/darsh-loot/x.webp")).toBe("modules/darsh-loot/x.webp");
    const draft = toDraft("zone", { ...RAW, hidden: { ...RAW.hidden, text: '<img src="modules/dnd-dungeon-masters-guide/a.webp"> a glint' } });
    expect(JSON.stringify(exportTrap(draft, {}))).not.toContain("modules/dnd-dungeon-masters-guide");
  });

  it("only local paths: no URL, no ..", () => {
    for ( const ok of ["worlds/w/a.webp", "icons/svg/trap.svg", "modules/darsh-loot/sounds/a.ogg", "/systems/dnd5e/x.webp"] ) expect(localPath(ok)).toBe(true);
    for ( const bad of ["https://evil.example/b.png", "http://x/y", "//evil.example/b.png", "\\\\host\\s", "data:image/png;base64,x",
      "javascript:alert(1)", "worlds/../../etc/x", "a\u0000b", 7, "x".repeat(501)] ) expect(localPath(bad)).toBe(false);
    const draft = toDraft("zone", RAW, { handout: { src: "https://evil.example/b.png", caption: "c" } });
    const out = exportTrap(draft, {});
    expect(out.handout).toEqual({ src: "", caption: "c" });
    expect(out.left).toContain("path:handout.src");
    const file = { ...out, handout: { src: "../../x.webp", caption: "c" }, settings: { ...out.settings, sound: { mode: "pick", src: "http://x/y.ogg" } } };
    const plan = importPlan(file, toDraft("zone", {}));
    expect(plan.refused).toEqual(expect.arrayContaining(["handout", "sound"]));
  });
});

describe("trap-export: the imported DCs win over the actor's text (lot 4d review §3)", () => {
  const before = toDraft("zone", { actor: null });
  const after = { ...toDraft("zone", { actor: DMG, disarmDc: 9, hidden: { enabled: true, dc: 16 } }) };

  it("after an import, the DC fields the file brought are written and the checks are marked as taken from that actor", () => {
    const changes = keepChecks("zone", {}, after, { imported: ["disarmDc", "hidden.dc"] });
    expect(changes).toEqual({ "system.disarmDc": 9, "system.hidden.dc": 16, "flags.darsh-loot.checksFrom": DMG });
    const door = toDraft("door", { actor: DMG, disarmDc: 9 });
    expect(keepChecks("door", {}, door, { imported: ["disarmDc"] })["flags.darsh-loot.trapChecksFrom"]).toBe(DMG);
  });

  it("a file that brought no DC freezes nothing (a hazard file onto a trap, review finding 6)", () => {
    expect(keepChecks("zone", {}, after, { imported: [] })).toEqual({});
    const hazard = parseTrapFile(JSON.stringify(exportTrap(toDraft("zone", { variant: "hazard" }), {}))).file;
    const onTrap = importPlan(hazard, toDraft("zone", { actor: DMG }), { actor: null });
    expect(onTrap.checks).not.toEqual(expect.arrayContaining(["hidden.dc"]));
    const noDc = { format: FORMAT, version: 1, kind: "zone", settings: { activation: "click" } };
    expect(importPlan(noDc, toDraft("zone", { actor: DMG })).checks).toEqual([]);
    const full = importPlan(parseTrapFile(JSON.stringify(exportTrap(toDraft("zone", RAW), {}))).file, toDraft("zone", {}));
    expect(full.checks).toEqual(expect.arrayContaining(["hidden.skill", "hidden.dc", "disarmDc", "failure"]));
  });

  it("the GM's own Save: marked only when it sets the actor and a DC together", () => {
    const actorOnly = { ...before, actor: DMG };
    expect(keepChecks("zone", draftChanges("zone", before, actorOnly), actorOnly)).not.toHaveProperty("flags.darsh-loot.checksFrom");
    expect(keepChecks("zone", draftChanges("zone", before, after), after)["flags.darsh-loot.checksFrom"]).toBe(DMG);
    const dcOnly = { ...before, disarmDc: 9 };
    expect(keepChecks("zone", draftChanges("zone", before, dcOnly), dcOnly)).toEqual(draftChanges("zone", before, dcOnly));
  });

  it("no actor, or a carrier without one (token, prototype): nothing added", () => {
    expect(keepChecks("zone", {}, before, { imported: ["disarmDc"] })).toEqual({});
    expect(keepChecks("token", {}, toDraft("token", { actor: DMG }), { imported: ["disarmDc"] })).toEqual({});
  });
});

describe("trap-export: lot 4b's « who is hit » travels between a container and a door", () => {
  it("exported and imported when it fits, refused otherwise", () => {
    const file = parseTrapFile(JSON.stringify(exportTrap(toDraft("door", { effectMode: "openerAround" }), {}))).file;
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
    const file = parseTrapFile(JSON.stringify(exportTrap(toDraft("zone", raw), {}))).file;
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
    const out = exportTrap(toDraft("zone", raw), {});
    expect(out.settings.sound).toEqual({ mode: "auto", src: "" });
    expect(out.left).toContain("path:sound.src");
    expect(JSON.stringify(out)).not.toContain("paid-module");
  });
});

describe("trap-export: what a file left out, for the GM", () => {
  it("a removed path once, the dropped settings; ignores anything else a file may hold", () => {
    expect(leftOutOf(["item:Bite", "path:img", "path:handout.src", "activity", 7, "<b>x</b>"]))
      .toEqual({ paths: true, fields: ["activity"] });
    expect(leftOutOf("nope")).toEqual({ paths: false, fields: [] });
  });
});
