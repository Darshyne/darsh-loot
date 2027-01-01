import { describe, it, expect } from "vitest";
import { toDraft, fromDraft, fieldsFor, draftChanges, setDraftValue, spotDc, setSpotDc, setSourceLike, numberProblem, hasOwnOrigin, PREFIX, CARRIERS, prototypeSystem, shownDisarmDc }
  from "../module/scripts/core/trap-draft.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";
import { normalizeHidden } from "../module/scripts/core/hidden.mjs";

/** Writes `{ path: value }` (prefix stripped) onto a copy of the stored settings, as `doc.update` would. */
function applyWrites(kind, raw, writes) {
  const out = structuredClone(raw ?? {});
  const handout = {};
  for ( const [path, value] of Object.entries(writes) ) {
    const [target, rel] = path.startsWith("flags.darsh-loot.handout.") ? [handout, path.slice(25)] : [out, path.slice(PREFIX[kind].length)];
    const keys = rel.split(".");
    const last = keys.pop();
    keys.reduce((o, k) => (o[k] ??= {}), target)[last] = value;
  }
  return { raw: out, handout };
}

const roundTrip = (kind, raw, extras) => {
  const draft = toDraft(kind, raw, extras);
  const { raw: written, handout } = applyWrites(kind, raw, fromDraft(kind, draft));
  return { draft, again: toDraft(kind, written, { ...extras, handout: Object.keys(handout).length ? handout : extras?.handout }), written };
};

const ZONE = {
  label: "Darts", actor: "Compendium.x.y.Actor.a", activity: "act1", triggerRegion: "Scene.s.Region.t", activation: "click",
  minSize: "med", height: 5, source: { uuid: "Scene.s.Tile.u", hidden: { enabled: true, skill: "inv", dc: 12, passive: 15, radius: 10, found: false, text: "src" } },
  initiative: 18, effectRegion: null, armed: false, rearm: "time", delay: 30, triggeredAt: 1234, disarmDc: 13, failure: "nothing", disarmed: false,
  hidden: { enabled: true, skill: "prc", dc: 15, passive: 10, radius: 15, found: true, text: "found it" }
};

describe("trap draft: lossless round trip for the five carriers", () => {
  it("a zone keeps every setting, state included", () => {
    const { draft, again } = roundTrip("zone", ZONE, { handout: { src: "a.webp", caption: "Cap" } });
    expect(again).toEqual(draft);
    expect(draft).toMatchObject({ label: "Darts", activation: "click", height: 5, armed: false, triggeredAt: 1234, handout: { src: "a.webp", caption: "Cap" } });
    expect(draft.source.hidden).toEqual(normalizeHidden(ZONE.source.hidden));
  });
  it("a 0.16.0 zone carries its old effect area untouched", () => {
    const old = { ...ZONE, effectRegion: "Scene.s.Region.old" };
    const { draft, written } = roundTrip("zone", old);
    expect(draft.effectRegion).toBe("Scene.s.Region.old");
    expect(written.effectRegion).toBe("Scene.s.Region.old");
    expect(fieldsFor("zone").has("effectRegion")).toBe(false);   // never shown (TRP-49)
  });
  it("a 0.16.0 container (no origin, an effect area elsewhere)", () => {
    const raw = { enabled: true, actor: "Actor.n", activity: "", effectRegion: "Scene.s.Region.e", trigger: "pick", armed: true, rearm: "gm",
      delay: 60, triggeredAt: null, disarmDc: 15, failure: "trigger", disarmed: false, minSize: "sm", initiative: 20, hidden: { enabled: false } };
    const { draft, again, written } = roundTrip("container", raw);
    expect(again).toEqual(draft);
    // Same trap as the handle reads it (adapter/trapped.mjs): the origin's detection now written out, with the same values.
    const { source: s1, ...t1 } = normalizeTrap(written), { source: s2, ...t2 } = normalizeTrap(raw);
    expect(t1).toEqual(t2);
    expect(normalizeHidden({ enabled: true, ...s1.hidden })).toEqual(normalizeHidden({ enabled: true, ...s2.hidden }));
    expect(draft).toMatchObject({ enabled: true, trigger: "pick", effectRegion: "Scene.s.Region.e", source: { uuid: null } });
    expect(draft.hidden.enabled).toBe(false);
  });
  it("a door with nothing but its box: today's defaults, hidden by nature", () => {
    const { draft, again } = roundTrip("door", { enabled: true });
    expect(again).toEqual(draft);
    expect(draft).toMatchObject({ enabled: true, trigger: "open", armed: true, rearm: "never", disarmDc: 15, failure: "trigger", minSize: "sm", initiative: 20 });
    expect(draft.hidden.enabled).toBe(true);
    expect(draft.source.hidden.enabled).toBe(true);
  });
  it("a token with no settings is a trap by its actor", () => {
    expect(toDraft("token", {}, { enabled: true }).enabled).toBe(true);
    expect(toDraft("token", {}, { enabled: false }).enabled).toBe(false);
    expect(toDraft("token", { enabled: false }, { enabled: true }).enabled).toBe(false);   // unticked on the token wins
    const { draft, again } = roundTrip("token", { height: 10, triggerRegion: "Scene.s.Region.t" }, { enabled: true });
    expect(again).toEqual(draft);
    expect(draft.height).toBe(10);
  });
  it("a prototype token: no state, no scene element written", () => {
    const writes = fromDraft("prototype", toDraft("prototype", { enabled: true, armed: false, effectRegion: "Scene.s.Region.e" }));
    expect(Object.keys(writes).every(k => k.startsWith("prototypeToken.flags.darsh-loot.trap."))).toBe(true);
    for ( const key of ["armed", "disarmed", "triggeredAt", "effectRegion", "source.uuid", "triggerRegion"] ) {
      expect(writes).not.toHaveProperty(`prototypeToken.flags.darsh-loot.trap.${key}`);
    }
  });
});

describe("trap draft: what each carrier has", () => {
  it("prefixes", () => {
    expect(Object.keys(fromDraft("container", toDraft("container", {}))).every(k => k.startsWith("system.trap."))).toBe(true);
    expect(fromDraft("door", toDraft("door", {}))).toHaveProperty(["flags.darsh-loot.trap.trigger"]);
    expect(fromDraft("zone", toDraft("zone", {}))).toHaveProperty(["system.activation"]);
  });
  it("a door or container has no trigger region nor height; a zone has no trigger moment nor « enabled »", () => {
    for ( const kind of ["door", "container"] ) {
      expect(fieldsFor(kind).has("triggerRegion")).toBe(false);
      expect(fieldsFor(kind).has("height")).toBe(false);
    }
    expect(fieldsFor("zone").has("trigger")).toBe(false);
    expect(fieldsFor("zone").has("enabled")).toBe(false);
    expect(fieldsFor("token").has("actor")).toBe(false);   // the token's own actor
  });
  it("a door or container has no smallest size (TRP-22); one stored earlier is read, never written back", () => {
    for ( const kind of ["door", "container"] ) {
      const before = toDraft(kind, { enabled: true, minSize: "lg" });
      expect(fieldsFor(kind).has("minSize")).toBe(false);
      expect(before.minSize).toBe("lg");
      expect(draftChanges(kind, before, setDraftValue(before, "disarmDc", 18))).toEqual({ [`${PREFIX[kind]}disarmDc`]: 18 });
      expect(Object.keys(fromDraft(kind, before)).some(k => k.endsWith("minSize"))).toBe(false);
    }
    for ( const kind of ["zone", "token"] ) expect(fieldsFor(kind).has("minSize")).toBe(true);
    expect(prototypeSystem({ enabled: true, minSize: "lg" }).minSize).toBe("lg");
  });
  it("the last time it went off is never written", () => {
    for ( const kind of CARRIERS ) expect(Object.keys(fromDraft(kind, toDraft(kind, ZONE))).some(k => k.endsWith("triggeredAt"))).toBe(false);
  });
  it("a hazard has nothing to discover, no initiative, nothing to rearm", () => {
    const f = fieldsFor("zone", "hazard");
    for ( const key of ["hidden", "source.hidden", "initiative", "rearm", "delay"] ) expect(f.has(key)).toBe(false);
  });
});

describe("trap draft: editing", () => {
  const base = toDraft("zone", ZONE);
  it("coerces form values", () => {
    expect(setDraftValue(base, "disarmDc", "17").disarmDc).toBe(17);
    expect(setDraftValue(base, "initiative", "").initiative).toBe(18);   // emptied: kept
    // TRP-170, TRP-176: emptied, no DC is stored; the 1 of a sheet without a check is shown as nothing too, never as « 1 ».
    expect(setDraftValue(base, "disarmDc", "").disarmDc).toBeNull();
    expect([null, 1, 13].map(disarmDc => shownDisarmDc({ disarmDc }))).toEqual([null, null, 13]);
    expect(setDraftValue(base, "hidden.found", false).hidden.found).toBe(false);
    expect(setDraftValue(base, "source.uuid", "  ").source.uuid).toBeNull();
    expect(setDraftValue(base, "label", "New").label).toBe("New");
    expect(base.label).toBe("Darts");   // a copy
  });
  it("TRP-176: an emptied disarm DC is written empty on every carrier and read back empty; a stored 1 stays a 1", () => {
    for ( const kind of CARRIERS ) {
      const before = toDraft(kind, { disarmDc: 14 });
      expect(Object.values(draftChanges(kind, before, setDraftValue(before, "disarmDc", "")))).toEqual([null]);
      expect([null, 1, undefined].map(disarmDc => toDraft(kind, { disarmDc }).disarmDc)).toEqual([null, 1, 15]);
      const one = toDraft(kind, { disarmDc: 1 });
      expect(draftChanges(kind, one, one)).toEqual({});
    }
    expect(prototypeSystem({ disarmDc: null }).disarmDc).toBeNull();
  });
  it("a number out of the schema's bounds is refused, the old value kept (lot 4a review)", () => {
    for ( const [path, value] of [["disarmDc", "41"], ["disarmDc", "12.5"], ["disarmDc", "0"], ["delay", "-5"], ["initiative", "41"],
      ["hidden.dc", "0"], ["hidden.passive", "121"], ["height", "-1"]] ) {
      expect(numberProblem(path, value)).not.toBeNull();
      expect(setDraftValue(base, path, value)).toEqual(base);
    }
    for ( const [path, value] of [["disarmDc", "40"], ["delay", "2.5"], ["height", "0"], ["disarmDc", ""], ["label", "x"]] ) {
      expect(numberProblem(path, value)).toBeNull();
    }
    expect(numberProblem("disarmDc", "41")).toEqual({ min: 1, max: 40, integer: true });
    expect(numberProblem("delay", "-5")).toEqual({ min: 0 });
  });
  it("lot 3e: an Arcana trap keeps its disarm check and Arcana as finding skill; back to thieves' tools", () => {
    for ( const kind of CARRIERS ) {
      const raw = { disarmCheck: "arc", hidden: { skill: "arc" }, source: { hidden: { skill: "arc" } } };
      const d = toDraft(kind, raw);
      expect([d.disarmCheck, d.hidden.skill, d.source.hidden.skill]).toEqual(["arc", "arc", "arc"]);
      expect(fromDraft(kind, d)[PREFIX[kind] + "disarmCheck"]).toBe("arc");
      expect(draftChanges(kind, d, setDraftValue(d, "label", "x"))).not.toHaveProperty(PREFIX[kind] + "disarmCheck");
      expect(draftChanges(kind, d, setDraftValue(d, "disarmCheck", "thief"))[PREFIX[kind] + "disarmCheck"]).toBe("thief");
    }
    expect(toDraft("door", {}).disarmCheck).toBe("thief");
    expect(setDraftValue(base, "disarmCheck", "nonsense").disarmCheck).toBe("thief");
  });
  it("lot 3d: a hazard zone is saved without touching what makes it a hazard, nor anything to discover", () => {
    const raw = { ...ZONE, variant: "hazard", disarmable: true, hazardHits: { turn: "c.1.2", ids: ["t"] }, hidden: { enabled: false, found: true } };
    const d = toDraft("zone", raw);
    expect(d.variant).toBe("hazard");
    expect(draftChanges("zone", d, d)).toEqual({});
    const writes = Object.keys(fromDraft("zone", d));
    for ( const key of ["variant", "disarmable", "hazardHits", "hidden.enabled", "hidden.found", "source.hidden.enabled", "initiative", "rearm", "delay"] ) {
      expect(writes).not.toContain(`system.${key}`);
    }
    expect(writes.some(k => k.includes("beforeHazard"))).toBe(false);
    expect(draftChanges("zone", d, setDraftValue(d, "disarmDc", "18"))).toEqual({ "system.disarmDc": 18 });
    expect(draftChanges("zone", d, setDraftValue(d, "hidden.enabled", true))).toEqual({});
    // One area, any size (lot 4a second review): neither a distant trigger nor a size is written on a hazard.
    expect(draftChanges("zone", d, setDraftValue(setDraftValue(d, "triggerRegion", "Scene.s.Region.t"), "minSize", "md"))).toEqual({});
    expect(fieldsFor("zone", "hazard").has("triggerRegion")).toBe(false);
    expect(fieldsFor("zone", "hazard").has("minSize")).toBe(false);
    expect(fieldsFor("zone").has("triggerRegion")).toBe(true);
    expect(setDraftValue(d, "variant", "trap")).toBe(d);
    expect(toDraft("zone", ZONE).variant).toBe("trap");
    expect(toDraft("door", { variant: "hazard" }).variant).toBe("trap");
  });
  it("refuses an unknown path or the carrier", () => {
    expect(setDraftValue(base, "kind", "door")).toBe(base);
    expect(setDraftValue(base, "nope.x", 1)).toBe(base);
  });
  it("only what changed is written", () => {
    const after = setDraftValue(setDraftValue(base, "rearm", "gm"), "hidden.text", "x");
    expect(draftChanges("zone", base, after)).toEqual({ "system.rearm": "gm", "system.hidden.text": "x" });
    expect(draftChanges("zone", base, base)).toEqual({});
  });
  it("a zone renamed: its behavior takes the name too; emptied, the behavior keeps its own (lot 4a review)", () => {
    expect(draftChanges("zone", base, setDraftValue(base, "label", " Spikes "))).toEqual({ "system.label": " Spikes ", name: "Spikes" });
    expect(draftChanges("zone", base, setDraftValue(base, "label", ""))).toEqual({ "system.label": "" });
    expect(draftChanges("door", toDraft("door", {}), setDraftValue(toDraft("door", {}), "label", "X"))).not.toHaveProperty("name");
  });
});

describe("trap draft: one DC to spot (TRP-64)", () => {
  it("the trigger's DC; « differs » only with an origin of its own", () => {
    expect(spotDc(toDraft("zone", { ...ZONE }))).toEqual({ value: 15, differs: true });
    expect(spotDc(toDraft("zone", { ...ZONE, source: { uuid: null, hidden: { dc: 12 } } }))).toEqual({ value: 15, differs: false });
    expect(spotDc(toDraft("token", { triggerRegion: "Scene.s.Region.t", hidden: { dc: 14 }, source: { hidden: { dc: 11 } } }))).toEqual({ value: 14, differs: true });
    expect(spotDc(toDraft("door", { hidden: { dc: 14 }, source: { uuid: "Scene.s.Tile.u", hidden: { dc: 14 } } }))).toEqual({ value: 14, differs: false });
  });
  it("setting it writes both", () => {
    const d = setSpotDc(toDraft("zone", ZONE), 18);
    expect([d.hidden.dc, d.source.hidden.dc]).toEqual([18, 18]);
    expect(spotDc(d).differs).toBe(false);
  });
  it("« The origin gets it too » is said exactly when the origin's DC is written (lot 4a second review)", () => {
    expect(hasOwnOrigin(toDraft("token", {}))).toBe(false);
    expect(hasOwnOrigin(toDraft("token", { triggerRegion: "Scene.s.Region.t" }))).toBe(true);
    expect(hasOwnOrigin(toDraft("zone", { ...ZONE }))).toBe(true);
    expect(hasOwnOrigin(toDraft("door", {}))).toBe(false);
  });
  it("no origin: the origin's DC left from a removed origin is not touched (lot 4a review)", () => {
    const d = setSpotDc(toDraft("zone", { ...ZONE, source: { uuid: null, hidden: { dc: 12 } } }), 18);
    expect([d.hidden.dc, d.source.hidden.dc]).toEqual([18, 12]);
    const t = setSpotDc(toDraft("token", { hidden: { dc: 14 }, source: { hidden: { dc: 11 } } }), 16);
    expect([t.hidden.dc, t.source.hidden.dc]).toEqual([16, 11]);
  });
});

describe("the origin found with its trigger (TRP-136)", () => {
  const own = { enabled: true, skill: "inv", dc: 11, passive: 5, radius: 20, found: false, text: "holes" };
  const like = { ...ZONE, source: { uuid: "Scene.s.Region.o", likeTrigger: true, hidden: own } };
  it("what is written wins; nothing written: separate on a trap placed with an origin of its own, ticked otherwise", () => {
    expect(toDraft("zone", like).source.likeTrigger).toBe(true);
    expect(toDraft("zone", { ...like, source: { ...like.source, likeTrigger: false } }).source.likeTrigger).toBe(false);
    expect(toDraft("zone", { ...like, source: { ...like.source, likeTrigger: null } }).source.likeTrigger).toBe(false);
    expect(toDraft("zone", { source: { uuid: null } }).source.likeTrigger).toBe(true);
    expect(toDraft("token", { triggerRegion: "Scene.s.Region.t" }).source.likeTrigger).toBe(false);
    expect([toDraft("prototype", {}), toDraft("prototype", { source: { hidden: own } })].map(d => d.source.likeTrigger)).toEqual([true, false]);
  });
  it("one DC to spot while ticked, the origin's own is left alone", () => {
    const d = toDraft("zone", like);
    expect(spotDc(d)).toEqual({ value: 15, differs: false });
    expect(draftChanges("zone", d, setSpotDc(d, 18))).toEqual({ "system.hidden.dc": 18 });
  });
  it("unticked on a trap that opened ticked: the trigger's settings as they are now, the origin's own text kept", () => {
    const d = setDraftValue(toDraft("zone", like), "hidden.dc", 19);
    const next = setSourceLike(d, false, toDraft("zone", like));
    expect(next.source.likeTrigger).toBe(false);
    expect(next.source.hidden).toEqual({ ...next.hidden, text: "holes" });
    expect(d.source.hidden.dc).toBe(11);   // the draft given is not touched
  });
  it("ticked then unticked on a trap found apart: its own settings again", () => {
    const initial = toDraft("zone", { ...like, source: { ...like.source, likeTrigger: false } });
    const back = setSourceLike(setSourceLike(initial, true, initial), false, initial);
    expect(draftChanges("zone", initial, back)).toEqual({});
  });
  it("a prototype's box goes with its settings to a new trap", () => {
    expect(prototypeSystem({ enabled: true, disarmDc: 18 }).source.likeTrigger).toBe(true);
    expect(prototypeSystem({ enabled: true, source: { hidden: own } }).source.likeTrigger).toBe(false);
  });
});

describe("effect mode without an effect area (lot 4b, TRP-82)", () => {
  it("a container or a door carries it, absent reads « only the opener »", () => {
    expect(toDraft("container", {}).effectMode).toBe("opener");
    const door = toDraft("door", { effectMode: "openerAround" });
    expect(door.effectMode).toBe("openerAround");
    expect(fromDraft("door", door)["flags.darsh-loot.trap.effectMode"]).toBe("openerAround");
    expect(setDraftValue(door, "effectMode", "nonsense").effectMode).toBe("opener");
  });

  it("a zone or a token never writes it", () => {
    expect(Object.keys(fromDraft("zone", toDraft("zone", {}))).some(k => k.endsWith("effectMode"))).toBe(false);
    expect(Object.keys(fromDraft("token", toDraft("token", {}))).some(k => k.endsWith("effectMode"))).toBe(false);
  });
});

describe("a trap made by createTrap (lot 3c review)", () => {
  // What runtime/trap-create.mjs writes on the behavior, before and after the schema fills the rest.
  const sparse = { label: "Darts", actor: "Actor.a", triggerRegion: "Scene.s.Region.t", source: { uuid: "Scene.s.Tile.u" } };
  const filled = { ...normalizeTrap(sparse), label: "Darts", activation: "enter", height: 0, variant: "trap" };

  it("Save with no change writes nothing", () => {
    for ( const raw of [sparse, filled] ) {
      const before = toDraft("zone", raw);
      expect(draftChanges("zone", before, structuredClone(before))).toEqual({});
      // The simple view's DC typed again as it was: still nothing.
      expect(draftChanges("zone", before, setSpotDc(before, String(before.hidden.dc)))).toEqual({});
    }
  });
});

describe("lot 5: a prototype's settings carried to a new image trap (prototypeSystem)", () => {
  it("nothing written on the prototype: nothing carried", () => {
    for ( const raw of [undefined, null, {}] ) expect(prototypeSystem(raw)).toBeNull();
  });
  it("the shared settings, never a link nor a state, never found", () => {
    const out = prototypeSystem({ enabled: true, disarmDc: 18, rearm: "time", delay: 5, height: 10, actor: "Actor.X", armed: false,
      disarmed: true, triggerRegion: "Scene.S.Region.R", hidden: { enabled: true, dc: 16, found: true }, source: { hidden: { found: true } } });
    expect(out).toMatchObject({ disarmDc: 18, rearm: "time", delay: 5, height: 10, hidden: { enabled: true, dc: 16, found: false },
      source: { hidden: { found: false } } });
    for ( const key of ["actor", "armed", "disarmed", "triggerRegion", "enabled", "triggeredAt", "label"] ) expect(out).not.toHaveProperty(key);
    expect(out.source).not.toHaveProperty("uuid");
  });
});
