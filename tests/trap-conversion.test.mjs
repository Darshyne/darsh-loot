/**
 * Lot 5d (TRP-52, TRP-57, TRP-106 to TRP-108): replacing a trap token with a zone trap, and the way back, played on a fake scene whose
 * every write can fail or never be answered. The rule proven: whatever write breaks, exactly one trap works afterwards — the token
 * when the conversion was not finished — never zero, never two.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry, FakeCollection, documents, chat } from "./fake-foundry.mjs";

installFakeFoundry();
const { convertToken, readTrapToken, askConvert } = await import("../module/scripts/runtime/trap-convert.mjs");
const { TrapEditor } = await import("../module/scripts/apps/trap-editor.mjs");
const { putTokenBack, repairConversions, combatGate, addedElements } = await import("../module/scripts/runtime/trap-convert-back.mjs");
const { copiesOf } = await import("../module/scripts/runtime/trap-copies.mjs");
const { trapBackups, removeTrapBackup } = await import("../module/scripts/adapter/trap-backup.mjs");
const { allTraps, trapMasked } = await import("../module/scripts/adapter/trapped.mjs");
const { syncTrapParts } = await import("../module/scripts/runtime/hidden.mjs");
const { clearTrapGroups } = await import("../module/scripts/adapter/trap-group.mjs");
const { MECHANISM_ZONE } = await import("../module/scripts/adapter/zone-behaviors.mjs");
const DAS = "darsh-loot";

/** The n-th write breaks: « fail » (an error, nothing written), « cut » (no answer, nothing written), « lost » (written, no answer), « veto » (nothing written, no error: a hook said no). */
const server = { n: 0, at: 0, mode: null, log: [], watch: null };
const arm = (at=0, mode=null) => Object.assign(server, { n: 0, at, mode, log: [] });
async function write(what, apply) {
  await Promise.resolve();
  server.log.push(what);
  if ( ++server.n === server.at ) {
    if ( server.mode === "fail" ) throw new Error(`write ${server.n} refused (${what})`);
    if ( server.mode === "veto" ) return [];
    if ( server.mode === "lost" ) apply();
    return new Promise(() => {});
  }
  const out = apply();
  clearTrapGroups();
  const watch = server.watch;
  if ( watch ) { server.watch = null; await watch(what); server.watch = watch; }   // another client answering this write
  return out;
}

/** Foundry's merge: dotted keys expanded, `-=` deletes, arrays replaced. */
function merge(into, key, value) {
  if ( key.includes(".") ) { const [k, ...rest] = key.split("."); merge(into[k] ??= {}, rest.join("."), value); }
  else if ( key.startsWith("-=") ) delete into[key.slice(2)];
  else if ( value && (typeof value === "object") && !Array.isArray(value) ) { into[key] ??= {}; for ( const [k, v] of Object.entries(value) ) merge(into[key], k, v); }
  else into[key] = structuredClone(value);
}

/** A document reading its fields from its source. */
function fakeDoc(type, data, parent) {
  const source = structuredClone({ flags: {}, hidden: false, ...data });
  const kids = new FakeCollection();
  const uuid = () => `${parent.uuid}.${type}.${source._id}`;
  const own = {
    documentName: type, parent, _source: source, get id() { return source._id; }, get uuid() { return uuid(); },
    getFlag: (scope, key) => source.flags?.[scope]?.[key],
    toObject: () => structuredClone({ ...source, ...(type === "Region" ? { behaviors: kids.map(b => b.toObject()) } : {}) }),
    update: changes => write(`update ${type} ${Object.keys(changes)}`, () => { for ( const [k, v] of Object.entries(changes) ) merge(source, k, v); }),
    setFlag: (scope, key, value) => own.update({ [`flags.${scope}.${key}`]: value }),
    unsetFlag: (scope, key) => own.update({ [`flags.${scope}.-=${key}`]: null }),
    delete: () => write(`delete ${type}`, () => drop(own.collection, proxy)),
    collection: null
  };
  if ( type === "Region" ) {
    Object.assign(own, { behaviors: kids, polygonTree: { testPoint: () => false }, updateEmbeddedDocuments: () => write("updates RegionBehavior", () => []),
      createEmbeddedDocuments: (t, list) => write(`create ${t}`, () => list.map(d => add(kids, fakeDoc(t, d, proxy)))) });
  }
  if ( type === "RegionBehavior" ) Object.defineProperties(own, { region: { get: () => parent },
    system: { get: () => ({ ...source.system, displayName: source.name, toObject: () => structuredClone(source.system) }) } });
  if ( type === "Token" ) Object.assign(own, { getSize: () => ({ width: 100, height: 100 }), get actor() { return game.actors.get(source.actorId); } });
  const proxy = new Proxy(own, { get: (o, k) => ((k in o) ? o[k] : source[k]) });
  if ( type === "Region" ) for ( const b of source.behaviors ?? [] ) add(kids, fakeDoc("RegionBehavior", b, proxy));
  delete source.behaviors;
  return proxy;
}
function add(collection, doc) { doc._source._id ??= foundry.utils.randomID(); own(doc, collection); collection.set(doc.id, doc); documents.set(doc.uuid, doc);
  for ( const b of doc.behaviors ?? [] ) documents.set(b[1]?.uuid ?? b.uuid, b[1] ?? b); return doc; }
const own = (doc, collection) => { doc.collection = collection; };
function drop(collection, doc) { collection.delete(doc.id); documents.delete(doc.uuid); if ( doc.behaviors ) for ( const b of doc.behaviors.contents ) documents.delete(b.uuid); }
// The module walks collections as Foundry's do: by document.
FakeCollection.prototype[Symbol.iterator] = function() { return this.values(); };

let sceneCount = 0;
function fakeScene(id=`s${++sceneCount}`) {
  const flags = {};
  const scene = { id, uuid: `Scene.${id}`, name: "Crypt", documentName: "Scene", flags, grid: { size: 100, sizeX: 100, sizeY: 100 },
    regions: new FakeCollection(), tiles: new FakeCollection(), tokens: new FakeCollection(), walls: new FakeCollection(),
    getFlag: (scope, key) => flags[scope]?.[key],
    getEmbeddedCollection: t => ({ Region: scene.regions, Tile: scene.tiles, Token: scene.tokens })[t],
    update: changes => write(`scene ${Object.keys(changes)}`, () => { for ( const [k, v] of Object.entries(changes) ) merge(scene, k, v); }),
    createEmbeddedDocuments: (t, list) => write(`create ${t}`, () => list.map(d => add(scene.getEmbeddedCollection(t), fakeDoc(t, d, scene)))),
    updateEmbeddedDocuments: (t, list) => write(`updates ${t}`, () => { for ( const { _id, ...c } of list ) for ( const [k, v] of Object.entries(c) ) merge(scene.getEmbeddedCollection(t).get(_id)._source, k, v); }),
    deleteEmbeddedDocuments: (t, ids) => write(`delete ${t}`, () => { for ( const i of ids ) drop(scene.getEmbeddedCollection(t), scene.getEmbeddedCollection(t).get(i)); })
  };
  return scene;
}

const put = (scene, type, data) => add(scene.getEmbeddedCollection(type), fakeDoc(type, data, scene));
const square = (x, y) => [{ type: "rectangle", x, y, width: 100, height: 100 }];

/**
 * A trap token `tok` with its own region, a lever that sets it off, and a second trap token `other` nobody touches.
 * `named`: its trigger, area and origin are elsewhere; `masked`: out of play.
 */
async function world({ named=false, masked=false }={}) {
  documents.clear();
  chat.length = 0;
  const scene = fakeScene();
  documents.set("Actor.npc", { documentName: "Actor", uuid: "Actor.npc", id: "npc", type: "npc", items: new FakeCollection() });
  const texture = { src: "darts.webp", anchorX: 0.5, anchorY: 0.5, fit: "contain", scaleX: 1, scaleY: 1, tint: "#ffffff", alphaThreshold: 0.75 };
  const links = named ? { triggerRegion: `${scene.uuid}.Region.slab`, effectRegion: `${scene.uuid}.Region.hall`, source: { uuid: `${scene.uuid}.Tile.statue` } } : {};
  for ( const [id, x] of [["tok", 300], ["other", 900]] ) {
    put(scene, "Region", { _id: `auto-${id}`, name: `auto ${id}`, shapes: square(x, 300), levels: [], hidden: masked && (id === "tok"),
      flags: { [DAS]: { trapToken: id } }, behaviors: [] });
    put(scene, "Token", { _id: id, name: id, actorId: "npc", x, y: 300, width: 1, height: 1, hidden: true, texture, delta: { system: {} },
      flags: { [DAS]: { trapShown: false, trap: { enabled: true, disarmDc: 19, ...((id === "tok") ? { ...links, ...(masked ? { masked: true } : {}) } : {}) } } } });
  }
  if ( named ) {
    put(scene, "Region", { _id: "slab", name: "slab", shapes: square(100, 100), hidden: masked, behaviors: [] });
    put(scene, "Region", { _id: "hall", name: "hall", shapes: square(500, 500), hidden: masked, behaviors: [] });
    put(scene, "Tile", { _id: "statue", x: 700, y: 700, texture: { src: "statue.webp" } });
  }
  put(scene, "Region", { _id: "lever", name: "lever", shapes: square(0, 0), behaviors: [
    { _id: "mech", type: MECHANISM_ZONE, name: "Lever", system: { tile: null, actions: [{ type: "trap", target: `${scene.uuid}.Token.tok`, mode: "toggle" }] } }] });
  game.scenes = new FakeCollection([[scene.id, scene]]);
  game.users.activeGM = { isSelf: true };
  clearTrapGroups();
  await syncTrapParts(scene);   // as it stands at the table: what the traps conceal is noted
  arm();
  return scene;
}

/** Everything on the scene but the copies, comparable from one world to the next (the scene id left out). */
const state = scene => JSON.parse(JSON.stringify(["regions", "tiles", "tokens"].map(k => scene[k].map(d => d.toObject()).sort((a, b) => a._id.localeCompare(b._id))),
  (k, v) => ((v && (typeof v === "object") && !Array.isArray(v)) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v)).replaceAll(scene.uuid, "Scene.s"));
/** The traps that work, but the untouched one. */
const working = scene => { clearTrapGroups(); return allTraps(scene).filter(h => h.uuid !== `${scene.uuid}.Token.other`); };
const lever = scene => scene.regions.get("lever").behaviors.get("mech")._source.system.actions[0].target;
const settle = () => new Promise(resolve => setTimeout(resolve, 5));
/** Runs a gesture that may never end, then forgets the writes still waited for, as a reload does (one sync queue per scene id). */
const attempt = async (scene, run) => { run().catch(() => {}); await settle(); scene.id += "+"; clearTrapGroups(); };

const WORLDS = [["on its own squares", {}], ["trigger, area and origin elsewhere", { named: true }], ["elsewhere and out of play", { named: true, masked: true }],
  ["on its own squares, out of play", { masked: true }]];

describe.each(WORLDS)("a trap token %s", (_, options) => {
  let scene, before;
  beforeEach(async () => { scene = await world(options); before = state(scene); });

  it("becomes one zone trap, the token gone, its lever following, its play state kept; the other token untouched", async () => {
    const other = JSON.stringify(scene.tokens.get("other").toObject());
    const behavior = await convertToken(scene.tokens.get("tok"));
    const [h, ...more] = working(scene);
    expect(more).toEqual([]);
    expect(h.uuid).toBe(behavior.uuid);
    expect(h.trap.disarmDc).toBe(19);
    expect(trapMasked(h)).toBe(!!options.masked);
    expect(scene.tokens.has("tok")).toBe(false);
    expect(lever(scene)).toBe(behavior.uuid);
    expect(scene.regions.some(r => r.getFlag(DAS, "trapToken") === "tok")).toBe(false);
    expect(h.triggerRegion.id).toBe(options.named ? "slab" : "auto-tok");
    expect(h.region.id).toBe(options.named ? "hall" : "auto-tok");
    expect(h.source.doc.documentName).toBe("Tile");
    if ( !options.named ) expect([h.source.doc.hidden, h.source.doc.x, h.source.doc.y]).toEqual([true, 350, 350]);
    expect(trapBackups(scene)[0].pending).toBeNull();
    expect(JSON.stringify(scene.tokens.get("other").toObject())).toBe(other);
  });

  it("goes back exactly as it was, even after changes on the zone trap", async () => {
    const behavior = await convertToken(scene.tokens.get("tok"));
    await behavior.update({ "system.disarmDc": 5 });
    if ( options.named ) await scene.regions.get("slab").update({ shapes: square(999, 999) });
    else await scene.regions.get("auto-tok").update({ shapes: square(999, 999) });
    expect(await putTokenBack(scene, behavior.id)).toBe(true);
    expect(state(scene)).toEqual(before);
    expect(trapBackups(scene)).toEqual([]);
  });

  it("goes back even when the converted trap was deleted, with its regions and image", async () => {
    const behavior = await convertToken(scene.tokens.get("tok"));
    const [h] = working(scene);
    expect(copiesOf(scene, [{ uuid: behavior.uuid }]).map(c => c.name)).toEqual(["tok"]);
    for ( const r of new Set([h.region, h.triggerRegion]) ) await r.delete();
    await h.source.doc.delete();
    expect(trapBackups(scene)[0].trap).toBeNull();
    expect(await putTokenBack(scene, behavior.id)).toBe(true);
    expect(state(scene)).toEqual(before);
  });

  it("a conversion broken at any write leaves the token, and nothing else", async () => {
    await convertToken(scene.tokens.get("tok"));
    const total = server.n;
    expect(total).toBeGreaterThan(6);
    for ( let n = 1; n <= total; n++ ) {
      scene = await world(options);
      arm(n, "fail");
      await convertToken(scene.tokens.get("tok")).catch(() => {});
      expect(server.n, "the write was reached").toBeGreaterThanOrEqual(n);
      if ( trapBackups(scene).some(b => !b.pending) ) continue;   // a last sync refused: converted all the same, checked below
      expect(working(scene).map(h => h.uuid), `write ${n}: ${server.log[n - 1]}`).toEqual([`${scene.uuid}.Token.tok`]);
      expect(state(scene), `write ${n}: ${server.log[n - 1]}`).toEqual(before);
      expect(trapBackups(scene)).toEqual([]);
    }
  });

  it.each(["cut", "lost"])("a conversion interrupted at any write (%s) ends on the token at the next load", async mode => {
    await convertToken(scene.tokens.get("tok"));
    const total = server.n;
    for ( let n = 1; n <= total; n++ ) {
      scene = await world(options);
      arm(n, mode);
      await attempt(scene, () => convertToken(scene.tokens.get("tok")));
      const pending = trapBackups(scene).some(b => b.pending);
      const at = `write ${n}: ${server.log[n - 1]}`;
      expect(working(scene).length, `never two — ${at}`).toBeLessThan(2);
      arm();
      expect(await repairConversions(), at).toBe(pending ? 1 : 0);
      expect(working(scene).length, `exactly one — ${at}`).toBe(1);
      if ( trapBackups(scene).length ) continue;   // the very last write was taken: a finished conversion
      expect(state(scene), at).toEqual(before);
    }
  });

  it.each(["fail", "cut", "lost"])("a way back broken at any write (%s): exactly one trap works, never two", async mode => {
    let behavior = await convertToken(scene.tokens.get("tok"));
    arm();
    await putTokenBack(scene, behavior.id);
    const total = server.n;
    for ( let n = 1; n <= total; n++ ) {
      scene = await world(options);
      behavior = await convertToken(scene.tokens.get("tok"));
      const converted = state(scene);
      arm(n, mode);
      await attempt(scene, () => putTokenBack(scene, behavior.id));
      const at = `write ${n}: ${server.log[n - 1]}`;
      expect(working(scene).length, `never two — ${at}`).toBeLessThan(2);
      if ( mode === "fail" ) {
        expect(working(scene).length, `one at once — ${at}`).toBe(1);
        if ( !scene.tokens.has("tok") ) expect(state(scene), `undone — ${at}`).toEqual(converted);
      }
      arm();
      await repairConversions();
      expect(working(scene).length, `one after a load — ${at}`).toBe(1);
      if ( scene.tokens.has("tok") ) expect(state(scene), at).toEqual(before);
    }
  });
});

describe("the active GM is another one, whose client brings the scene in step after every write", () => {
  it("a named image still to discover is never shown, converting nor going back; found, it shows", async () => {
    const scene = await world({ named: true });
    await scene.tokens.get("tok").update({ [`flags.${DAS}.trap.source.hidden`]: { enabled: true, found: false } });
    await syncTrapParts(scene);
    const statue = scene.tiles.get("statue");
    expect(statue.hidden).toBe(true);
    game.users.activeGM = { isSelf: false };
    const shown = [];
    let gap = 0;
    server.watch = async what => {
      if ( !working(scene).length ) gap++;
      await syncTrapParts(scene);
      clearTrapGroups();
      if ( !statue.hidden ) shown.push(what);
    };
    const behavior = await convertToken(scene.tokens.get("tok"));
    expect(gap, "a moment with no trap was seen").toBeGreaterThan(0);
    await putTokenBack(scene, behavior.id);
    expect(shown).toEqual([]);
    const again = await convertToken(scene.tokens.get("tok"));
    expect(shown).toEqual([]);
    await again.update({ "system.source.hidden.found": true });
    expect(statue.hidden).toBe(false);
    server.watch = null;
  });
});

describe("a write silently vetoed by another module", () => {
  /** Which write of the gesture just played it is. */
  const indexOf = match => {
    const at = server.log.findIndex(l => match.test(l)) + 1;
    expect(at, String(match)).toBeGreaterThan(0);
    return at;
  };
  it.each([[/delete Token/], [/update RegionBehavior disabled/], [/create RegionBehavior/], [/create Tile/]])("converting, %s: the token stays the trap", async match => {
    let scene = await world();
    await convertToken(scene.tokens.get("tok"));
    const at = indexOf(match);
    scene = await world();
    const before = state(scene);
    arm(at, "veto");
    await expect(convertToken(scene.tokens.get("tok"))).rejects.toThrow();
    expect(working(scene).map(h => h.uuid)).toEqual([`${scene.uuid}.Token.tok`]);
    expect(state(scene)).toEqual(before);
  });
  it.each([[/create Token/], [/update RegionBehavior disabled/]])("going back, %s: the zone trap stays the trap", async match => {
    let scene = await world();
    let behavior = await convertToken(scene.tokens.get("tok"));
    arm();
    await putTokenBack(scene, behavior.id);
    const at = indexOf(match);
    scene = await world();
    behavior = await convertToken(scene.tokens.get("tok"));
    arm(at, "veto");
    await expect(putTokenBack(scene, behavior.id)).rejects.toThrow();
    expect(working(scene).map(h => h.uuid)).toEqual([behavior.uuid]);
    expect(trapBackups(scene)[0].pending).toBeNull();
  });
});

describe("the zone trap given another trigger and another image since", () => {
  it("they are named, stay on the scene, and nothing of the trap is left on them", async () => {
    const scene = await world();
    const before = state(scene);
    const behavior = await convertToken(scene.tokens.get("tok"));
    expect(addedElements(scene, behavior.id)).toEqual([]);
    const plate = put(scene, "Region", { _id: "plate", name: "plate", shapes: square(1200, 1200), behaviors: [] });
    const vase = put(scene, "Tile", { _id: "vase", x: 1300, y: 1300, texture: { src: "vase.webp" } });
    await behavior.update({ "system.triggerRegion": plate.uuid, "system.source.uuid": vase.uuid });
    expect(addedElements(scene, behavior.id).map(n => n.toLowerCase())).toEqual(["plate", "vase"]);
    expect(await putTokenBack(scene, behavior.id)).toBe(true);
    expect(working(scene).map(h => h.uuid)).toEqual([`${scene.uuid}.Token.tok`]);
    expect([scene.regions.has("plate"), scene.tiles.has("vase"), plate.behaviors.size]).toEqual([true, true, 0]);
    await plate.delete();
    await vase.delete();
    expect(state(scene)).toEqual(before);
  });
});

describe("replacing a token whose settings window is open", () => {
  const open = (token, app) => TrapEditor.open.set(token.uuid, app);
  const asked = answer => {
    const texts = [];
    foundry.applications = { api: { DialogV2: { confirm: async ({ content }) => { texts.push(content); return answer; } } } };
    game.combats = [];
    return texts;
  };
  it.each([[true, true], [false, true], [true, false]])("unsaved changes %s, answer %s", async (unsaved, answer) => {
    const scene = await world();
    const token = scene.tokens.get("tok");
    const seen = [];
    open(token, { unsaved, cancel: async () => { seen.push(scene.tokens.has("tok")); TrapEditor.open.delete(token.uuid); } });
    const texts = asked(answer);
    const behavior = await askConvert(token);
    expect(texts).toHaveLength(1);
    expect(texts[0].includes("TrapConvert.Unsaved")).toBe(unsaved);
    expect(seen, "closed on a yes only, while the token is still there").toEqual(answer ? [true] : []);
    expect(working(scene).map(h => h.uuid)).toEqual([answer ? behavior.uuid : `${scene.uuid}.Token.tok`]);
    if ( !answer ) expect(server.n).toBe(0);
    TrapEditor.open.clear();
  });
  it("a trap just created, not saved: refused, its window brought forward, nothing asked nor written", async () => {
    const scene = await world();
    const token = scene.tokens.get("tok");
    let front = 0;
    open(token, { created: true, bringToFront: () => front++, cancel: () => { throw new Error("closed"); } });
    const texts = asked(true);
    expect(await askConvert(token)).toBeNull();
    expect([front, texts.length, server.n]).toEqual([1, 0, 0]);
    TrapEditor.open.clear();
  });
});

describe("a trap token whose conversion is refused or left alone", () => {
  it("no world actor: refused, nothing written", async () => {
    const scene = await world();
    documents.delete("Actor.npc");
    await expect(convertToken(scene.tokens.get("tok"))).rejects.toThrow("NoActor");
    expect(server.n).toBe(0);
  });
  it("reading it writes nothing", async () => {
    const scene = await world({ named: true });
    readTrapToken(scene.tokens.get("tok"));
    expect(server.n).toBe(0);
  });
  it("an area another trap uses is copied, not taken; the way back removes the copy alone", async () => {
    const scene = await world({ named: true });
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.effectRegion`]: `${scene.uuid}.Region.hall` });
    const before = state(scene);
    const behavior = await convertToken(scene.tokens.get("tok"));
    expect(behavior.region.id).not.toBe("hall");
    expect(behavior.region._source.shapes).toEqual(square(500, 500));
    await scene.regions.get("hall").update({ shapes: square(1, 1) });   // moved since, for the other trap: left there
    await putTokenBack(scene, behavior.id);
    expect(scene.regions.get("hall")._source.shapes).toEqual(square(1, 1));
    await scene.regions.get("hall").update({ shapes: square(500, 500) });
    expect(state(scene)).toEqual(before);
  });
  it("the copy forgotten: the zone trap stays, no way back", async () => {
    const scene = await world();
    const behavior = await convertToken(scene.tokens.get("tok"));
    await removeTrapBackup(scene, behavior.id);
    expect(working(scene).map(h => h.uuid)).toEqual([behavior.uuid]);
    await expect(putTokenBack(scene, behavior.id)).rejects.toThrow("NoCopy");
  });
  it("another connected GM's conversion under way is not touched at a load", async () => {
    const scene = await world();
    const behavior = await convertToken(scene.tokens.get("tok"));
    await scene.update({ [`flags.${DAS}.trapBackups.${behavior.id}.pending`]: "gm2" });
    game.users.length = 0;
    game.users.push({ id: "gm2", isGM: true, active: true });
    expect(await repairConversions()).toBe(0);
    game.users[0].active = false;
    expect(await repairConversions()).toBe(1);
    game.users.length = 0;
  });
  it("in a combat on this scene: asked; another scene's combat does not count", async () => {
    const scene = await world();
    let answer = false;
    foundry.applications = { api: { DialogV2: { confirm: async () => answer } } };
    game.combats = [{ started: true, scene: { id: "elsewhere" } }, { started: false, scene }];
    expect(await combatGate(scene)).toEqual({ go: true, reason: null });
    game.combats = [{ started: true, scene }];
    expect((await combatGate(scene)).go).toBe(false);
    answer = true;
    expect(await combatGate(scene)).toMatchObject({ go: true, reason: expect.stringContaining("InCombat") });
  });
});
