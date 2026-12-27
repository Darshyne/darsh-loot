/**
 * A fake scene for the replacement of a trap token (lot 5d): every write can fail, be vetoed, be answered with an error or never be
 * answered, a second one too; and whatever players see, or whatever goes live, that did not before is noted (`server.shown`).
 */
import { isDeepStrictEqual } from "node:util";
import { installFakeFoundry, FakeCollection, documents, chat } from "./fake-foundry.mjs";

installFakeFoundry();
const { allTraps } = await import("../module/scripts/adapter/trapped.mjs");
const { syncTrapParts, syncing } = await import("../module/scripts/runtime/concealed-regions.mjs");
const { clearTrapGroups } = await import("../module/scripts/adapter/trap-group.mjs");
const { maskTrapGroup } = await import("../module/scripts/runtime/trap-mask.mjs");
const { registerMasked } = await import("../module/scripts/runtime/masked.mjs");
registerMasked();   // heard in the worlds that set `server.told`
const { MECHANISM_ZONE } = await import("../module/scripts/adapter/zone-behaviors.mjs");
const { running } = await import("../module/scripts/runtime/trap-convert-writes.mjs");
export const DAS = "darsh-loot";
foundry.utils.equals = (a, b) => isDeepStrictEqual(a, b);
foundry.utils.expandObject = o => { const out = {}; mergeAll(out, o); return out; };
foundry.utils.mergeObject = (into, o) => { mergeAll(into, o); return into; };


/**
 * The n-th write breaks: « fail » (an error, nothing written), « cut » (no answer, nothing written), « lost » (written, no answer),
 * « veto » (nothing written, no error: a hook said no), « ghost » (written, answered with an error). `again`: the write that many places
 * after it breaks too, its own way (`then`).
 */
export const server = { n: 0, at: 0, mode: null, again: 0, then: "fail", log: [], watch: null, told: null, scene: null, base: new Set(), shown: [] };
export const arm = (at=0, mode=null, again=0, then="fail") => Object.assign(server, { n: 0, at, mode, again, then, log: [] });

/**
 * What players see or what is live on the scene: visible images and tokens, awake regions (Foundry 14.371: not hidden, nor attached to
 * a hidden token) and the core behaviors on them. The regions the module makes are drawn on the regions layer only and carry none.
 */
export function live(scene) {
  const out = new Set();
  for ( const t of [...scene.tiles, ...scene.tokens] ) if ( !t._source.hidden ) out.add(`${t.documentName} ${t.id}`);
  for ( const r of scene.regions ) {
    if ( !r.active || (r.getFlag(DAS, "createdTrap") && (r._source.visibility === CONST.REGION_VISIBILITY.LAYER)) ) continue;
    out.add(`Region ${r.id}`);
    for ( const b of r.behaviors ) if ( !b._source.disabled && !b._source.type.startsWith(DAS) ) out.add(`behavior ${b.id}`);
  }
  return out;
}
/** From now on, what goes live beyond this is noted. */
export const watchLive = scene => Object.assign(server, { scene, base: live(scene), shown: [] });
function note(what) {
  if ( !server.scene ) return;
  for ( const e of live(server.scene) ) if ( !server.base.has(e) && !(server.found && /^Tile id/.test(e)) ) server.shown.push(`${e} — ${what}`);
}

// `found`: the token was seen, so is the image made in its place.
/** Another client told of a write: its hook, its document, the changes expanded. */
const told = (name, doc, changes={}) => {
  const o = {};
  for ( const [k, v] of Object.entries(changes) ) foundry.utils.setProperty(o, k, v);
  return [name, doc, o];
};
async function write(what, apply, hook=null) {
  await Promise.resolve();
  server.log.push(what);
  server.n++;
  const done = () => { const r = apply(); clearTrapGroups(); note(what); if ( hook && server.told ) server.told(...told(...hook)); return r; };
  const mode = (server.n === server.at) ? server.mode : ((server.again && (server.n === server.at + server.again)) ? server.then : null);
  if ( mode ) {
    server.late ||= !!server.scene?.tokens.has("tok") && /^updates |concealed/.test(what);   // the token back, a write of the sync that follows
    if ( mode === "fail" ) throw new Error(`write ${server.n} refused (${what})`);
    if ( mode === "veto" ) return [];
    if ( ["lost", "ghost"].includes(mode) ) done();
    if ( mode === "ghost" ) throw new Error(`write ${server.n}: answered with an error (${what})`);
    return new Promise(() => {});
  }
  const out = done();
  const watch = server.watch;
  if ( watch ) { server.watch = null; await watch(what); server.watch = watch; }   // another client answering this write
  return out;
}

/** Foundry's merge: dotted keys expanded, `-=` deletes, arrays replaced. */
function merge(into, key, value) {
  if ( key.includes(".") ) { const [k, ...rest] = key.split("."); merge(into[k] ??= {}, rest.join("."), value); }
  else if ( key.startsWith("-=") ) delete into[key.slice(2)];
  else if ( value instanceof foundry.data.operators.ForcedDeletion ) delete into[key];
  else if ( value && (typeof value === "object") && !Array.isArray(value) ) { into[key] ??= {}; for ( const [k, v] of Object.entries(value) ) merge(into[key], k, v); }
  else into[key] = structuredClone(value);
}
const mergeAll = (source, changes) => { for ( const [k, v] of Object.entries(changes) ) merge(source, k, v); };

/** A document reading its fields from its source. */
function fakeDoc(type, data, parent) {
  const source = structuredClone({ flags: {}, hidden: false, ...((type === "Token") || (type === "RegionBehavior") ? {} : { levels: [] }),
    ...(type === "Region" ? { attachment: { token: null }, visibility: CONST.REGION_VISIBILITY.LAYER_UNLOCKED } : {}), ...data });
  const kids = new FakeCollection();
  const own = {
    documentName: type, parent, _source: source, get id() { return source._id; }, get uuid() { return `${parent.uuid}.${type}.${source._id}`; },
    getFlag: (scope, key) => source.flags?.[scope]?.[key],
    toObject: () => structuredClone({ ...source, ...(type === "Region" ? { behaviors: kids.map(b => b.toObject()) } : {}) }),
    update: changes => write(`update ${type} ${Object.keys(changes)}`, () => mergeAll(source, changes), [`update${type}`, proxy, changes]),
    setFlag: (scope, key, value) => own.update({ [`flags.${scope}.${key}`]: value }),
    unsetFlag: (scope, key) => own.update({ [`flags.${scope}.-=${key}`]: null }),
    delete: () => write(`delete ${type}`, () => drop(own.collection, proxy)),
    collection: null
  };
  if ( type === "Region" ) {
    Object.assign(own, { behaviors: kids,
      polygonTree: { testPoint: p => source.shapes.some(s => (p.x >= s.x) && (p.x < s.x + s.width) && (p.y >= s.y) && (p.y < s.y + s.height)) },
      updateEmbeddedDocuments: (t, list) => write(`updates ${t}`, () => { for ( const { _id, ...c } of list ) mergeAll(kids.get(_id)._source, c); }),
      createEmbeddedDocuments: (t, list) => write(`create ${t}`, () => list.map(d => add(kids, fakeDoc(t, d, proxy)))),
      deleteEmbeddedDocuments: (t, ids) => write(`delete ${t}`, () => { for ( const i of ids ) drop(kids, kids.get(i)); }) });
    Object.defineProperty(own, "bounds", { get: () => source.shapes[0] });
    Object.defineProperty(own, "active", { get: () => !source.hidden && !parent.tokens.get(source.attachment.token)?._source.hidden });
  }
  if ( type === "RegionBehavior" ) Object.defineProperties(own, { region: { get: () => parent },
    system: { get: () => ({ ...source.system, displayName: source.name, toObject: () => structuredClone(source.system) }) } });
  if ( type === "Token" ) Object.assign(own, { getSize: () => ({ width: 100, height: 100 }) });
  if ( type === "Token" ) Object.defineProperty(own, "actor", { get: () => game.actors.get(source.actorId) });
  const proxy = new Proxy(own, { get: (o, k) => ((k in o) ? o[k] : source[k]) });
  if ( type === "Region" ) for ( const b of source.behaviors ?? [] ) add(kids, fakeDoc("RegionBehavior", b, proxy));
  delete source.behaviors;
  return proxy;
}
function add(collection, doc) {
  doc._source._id ??= foundry.utils.randomID();
  doc.collection = collection;
  collection.set(doc.id, doc);
  documents.set(doc.uuid, doc);
  for ( const b of doc.behaviors?.contents ?? [] ) documents.set(b.uuid, b);
  return doc;
}
function drop(collection, doc) {
  // The core deletes the regions attached to a deleted token, without waiting (client/documents/token.mjs `_onDeleteOperation`).
  if ( doc.documentName === "Token" ) {
    const followers = [...doc.parent.regions.values()].filter(r => r._source.attachment.token === doc.id);
    if ( followers.length ) setImmediate(() => { for ( const r of followers ) drop(doc.parent.regions, r); });
  }
  collection.delete(doc.id);
  documents.delete(doc.uuid);
  for ( const b of doc.behaviors?.contents ?? [] ) documents.delete(b.uuid);
}
// The module walks collections as Foundry's do: by document.
FakeCollection.prototype[Symbol.iterator] = function() { return this.values(); };

let sceneCount = 0;
/** The world's NPC, whose token both conversions place. */
export const npc = () => ({ documentName: "Actor", uuid: "Actor.npc", id: "npc", type: "npc", items: new FakeCollection(),
  getTokenDocument: async () => ({ toObject: () => ({ name: "Darts", actorId: "npc", width: 1, height: 1, texture: { src: "npc.webp" }, delta: {}, flags: {} }) }) });
export function fakeScene(id=`s${++sceneCount}`) {
  const flags = {};
  const scene = { id, uuid: `Scene.${id}`, name: "Crypt", documentName: "Scene", flags, grid: { size: 100, sizeX: 100, sizeY: 100, getTopLeftPoint: p => ({ x: Math.floor(p.x / 100) * 100, y: Math.floor(p.y / 100) * 100 }) },
    regions: new FakeCollection(), tiles: new FakeCollection(), tokens: new FakeCollection(), walls: new FakeCollection(),
    levels: new FakeCollection([["l1", { id: "l1" }], ["l2", { id: "l2" }]]),
    getFlag: (scope, key) => flags[scope]?.[key],
    getEmbeddedCollection: t => ({ Region: scene.regions, Tile: scene.tiles, Token: scene.tokens })[t],
    update: changes => write(`scene ${Object.keys(changes)}`, () => mergeAll(scene, changes), ["updateScene", scene, changes]),
    createEmbeddedDocuments: (t, list) => write(`create ${t}`, () => list.map(d => add(scene.getEmbeddedCollection(t), fakeDoc(t, d, scene)))),
    updateEmbeddedDocuments: (t, list) => write(`updates ${t}`, () => { for ( const { _id, ...c } of list ) mergeAll(scene.getEmbeddedCollection(t).get(_id)._source, c); }),
    deleteEmbeddedDocuments: (t, ids) => write(`delete ${t}`, () => { for ( const i of ids ) drop(scene.getEmbeddedCollection(t), scene.getEmbeddedCollection(t).get(i)); })
  };
  return scene;
}

export const put = (scene, type, data) => add(scene.getEmbeddedCollection(type), fakeDoc(type, data, scene));
export const square = (x, y) => [{ type: "rectangle", x, y, width: 100, height: 100 }];

/**
 * A trap token `tok` with its own region, a lever that sets it off, and a second trap token `other` nobody touches.
 * `named`: its trigger (with an image and a core behavior in it), area and origin are elsewhere; `masked`: out of play, « mark »: by the
 * token's own mark alone; `inside`: its origin is in its area; `seen`: found by the players; `given`: a region with a teleporter and an image are there, for `since`.
 */
export async function world({ named=false, masked=false, seen=false, given=false, inside=false }={}) {
  const regionHidden = masked === true;
  documents.clear();
  chat.length = 0;
  Object.assign(server, { scene: null, watch: null, told: null, found: seen, late: false });
  const scene = fakeScene();
  documents.set("Actor.npc", npc());
  const texture = { src: "darts.webp", anchorX: 0.5, anchorY: 0.5, fit: "contain", scaleX: 1, scaleY: 1, tint: "#ffffff", alphaThreshold: 0.75 };
  const found = { hidden: { enabled: true, found: true } };
  const links = { ...(seen ? found : {}), ...(masked ? { masked: true } : {}),
    ...(named ? { triggerRegion: `${scene.uuid}.Region.slab`, effectRegion: `${scene.uuid}.Region.hall`, source: { uuid: `${scene.uuid}.Tile.statue`, ...(seen ? found : {}) } } : {}) };
  for ( const [id, x] of [["tok", 300], ["other", 900]] ) {
    const mine = id === "tok";
    put(scene, "Region", { _id: `auto-${id}`, name: `auto ${id}`, shapes: square(x, 300), hidden: regionHidden && mine,
      flags: { [DAS]: { trapToken: id } }, behaviors: [] });
    put(scene, "Token", { _id: id, name: id, actorId: "npc", x, y: 300, width: 1, height: 1, hidden: !(seen && mine), texture, delta: { system: {} },
      flags: { [DAS]: { trapShown: seen && mine, trap: { enabled: true, disarmDc: 19, ...(mine ? links : {}) } } } });
  }
  if ( named ) {
    put(scene, "Region", { _id: "slab", name: "slab", shapes: square(100, 100), hidden: regionHidden,
      behaviors: [{ _id: "gate", type: "teleportToken", name: "gate", system: {} }] });
    put(scene, "Tile", { _id: "carving", x: 150, y: 150, texture: { src: "carving.webp" } });
    put(scene, "Region", { _id: "hall", name: "hall", shapes: square(500, 500), hidden: regionHidden, behaviors: [] });
    put(scene, "Tile", { _id: "statue", x: inside ? 550 : 700, y: inside ? 550 : 700, texture: { src: "statue.webp" } });
  }
  if ( given ) {
    put(scene, "Region", { _id: "plate", name: "plate", shapes: square(1200, 1200), behaviors: [{ _id: "way", type: "teleportToken", name: "way", system: {} }] });
    put(scene, "Tile", { _id: "vase", x: 1300, y: 1300, texture: { src: "vase.webp" } });
  }
  put(scene, "Region", { _id: "lever", name: "lever", shapes: square(0, 0), behaviors: [
    { _id: "mech", type: MECHANISM_ZONE, name: "Lever", system: { tile: null, actions: [{ type: "trap", target: `${scene.uuid}.Token.tok`, mode: "toggle" }] } }] });
  game.scenes = new FakeCollection([[scene.id, scene]]);
  game.users.activeGM = { isSelf: true };
  clearTrapGroups();
  arm();
  await syncTrapParts(scene);   // as it stands at the table: what the traps conceal is noted
  arm();
  watchLive(scene);
  return scene;
}

/**
 * What became of the zone trap since: `given` another trigger and another image, `deleted` with its regions and image, or `played`, put in
 * play and found by the players — the tiles of the regions then follow their « Hidden » box, as at the table (runtime/masked.mjs).
 */
export async function since(scene, id, { given=false, deleted=false, played=false }) {
  const trap = scene.regions.contents.map(r => r.behaviors.get(id)).find(Boolean);
  if ( given ) await trap.update({ "system.triggerRegion": scene.regions.get("plate").uuid, "system.source.uuid": scene.tiles.get("vase").uuid });
  if ( deleted ) {
    const [h] = working(scene);
    for ( const r of new Set([h.region, h.triggerRegion]) ) await r.delete();
    await h.source.doc.delete();
  }
  if ( played ) {
    server.told = (name, ...args) => (name === "updateRegion") && Hooks.callAll(name, ...args);
    await maskTrapGroup(working(scene)[0], false);
    await trap.update({ "system.hidden": { enabled: true, found: true }, "system.source.hidden": { enabled: true, found: true } });
  }
  await syncTrapParts(scene);
  // What was seen before the replacement may be seen again; not what the zone trap was given and hides since.
  const before = [...server.base].filter(e => !(given && ["Region plate", "behavior way", "Tile vase"].includes(e)));
  watchLive(scene);
  for ( const e of before ) server.base.add(e);
}

/** Everything on the scene but the copies, comparable from one world to the next (the scene id left out). */
export const state = scene => JSON.parse(JSON.stringify(["regions", "tiles", "tokens"].map(k => scene[k].map(d => d.toObject()).sort((a, b) => a._id.localeCompare(b._id))),
  (k, v) => ((v && (typeof v === "object") && !Array.isArray(v)) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v)).replaceAll(scene.uuid, "Scene.s"));
/** The traps that work, but the untouched one. */
export const working = scene => { clearTrapGroups(); return allTraps(scene).filter(h => h.uuid !== `${scene.uuid}.Token.other`); };
export const lever = scene => scene.regions.get("lever").behaviors.get("mech")._source.system.actions[0].target;
export const settle = async () => { for ( let i = 0; i < 3; i++ ) await new Promise(resolve => setImmediate(resolve)); };   // every fake write is a microtask
/** What a page reload forgets: the sync queue of the scene (one per id), what this client was writing. */
export const reload = scene => { scene.id += "+"; running.clear(); syncing.clear(); clearTrapGroups(); };
/** Runs a gesture that may never end, then forgets the writes still waited for, as a reload does. */
export const attempt = async (scene, run) => { run().catch(() => {}); await settle(); reload(scene); };

export const WORLDS = [["on its own squares", {}], ["trigger, area and origin elsewhere", { named: true }], ["elsewhere and out of play", { named: true, masked: true }],
  ["on its own squares, out of play", { masked: true }], ["elsewhere, out of play by its own mark alone", { named: true, masked: "mark" }],
  ["on its own squares, out of play by its own mark alone", { masked: "mark" }],
  ["found by the players", { seen: true }], ["elsewhere, found by the players", { named: true, seen: true }]];
