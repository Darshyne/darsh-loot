/**
 * Quick zones (TRP-230 to TRP-237), the scene side: the squares a placed trap has now, « Confirm » written all or nothing, and the one
 * Ctrl+Z on the tokens that gives a trap token's zones back (TRP-233). Every write here stays out of the core's own history (`isUndo`):
 * undone one by one, they would leave a trap whose link names a region that is gone.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { gridKind, regionShared, sameShapes } from "../core/trap-layouts.mjs";
import { emptyZone, planZones, shapesOf, sameZone, zoneOf, offsetKey } from "../core/trap-quick-zones.mjs";
import { partField } from "../core/trap-token.mjs";
import { pieceCss } from "../core/trap-draw.mjs";
import { isTokenTrap, trapHandle, trapMasked } from "../adapter/trapped.mjs";
import { trapsOfElement, outsideUsers } from "../adapter/trap-group.mjs";
import { TRAP_RELAY } from "../adapter/trap-behavior.mjs";
import { TrapEditor } from "../apps/trap-editor.mjs";
import { followZones } from "../apps/trap-editor-zones.mjs";
import { routeClaim } from "./router.mjs";
import { NO_FOLLOW } from "./follow.mjs";
import { partRegion, dropRegion } from "./trap-zones.mjs";

const PARTS = Object.freeze(["trigger", "effect"]);
const QUIET = Object.freeze({ dloTrapDelete: true, dloNoFollow: true, isUndo: true });

/** The grid the squares are counted on. */
export const frameOf = scene => ({ kind: gridKind(scene.grid.type), size: scene.grid.size });

/** The levels this trap stands on; none: every one. */
export function levelsOf(h) {
  if ( h.token ) return h.token._source.level ? [h.token._source.level] : [];
  return [...((h.wall ?? h.region)?._source.levels ?? [])];
}

/** The token's own squares. On hexes, the one a token of one space stands on: its technical region is a rectangle there. */
function ownZone(h, frame) {
  const { x, y, width, height } = h.token._source, { grid } = h.scene;
  if ( (frame.kind === "hex") && (width === 1) && (height === 1) ) {
    return { cells: new Set([offsetKey(grid.getOffset({ x: x + (grid.sizeX / 2), y: y + (grid.sizeY / 2) }))]), solid: [] };
  }
  return zoneOf([{ type: "rectangle", x, y, width: width * grid.sizeX, height: height * grid.sizeY }], frame);
}

/** Why the region of a part is not reshaped from here, as a lang key under `TrapToken.Quick.Blocked`; null: it may be. */
function blockedRegion(region, h) {
  const users = (outsideUsers(region.parent).get(region.uuid) ?? []).map(u => fromUuidSync(u.uuid, { strict: false }));
  const behaviors = [...region.behaviors].filter(b => b.type !== TRAP_RELAY);
  if ( regionShared({ traps: trapsOfElement(region).length, behaviors, users }, null, MODULE_ID) ) return "shared";
  const levels = region._source.levels ?? [], mine = levelsOf(h);
  return (levels.length && mine.length && !mine.some(l => levels.includes(l))) ? "level" : null;
}

/** What the trap hits while its effect has no square to show. */
function hitsOf(h, zone) {
  if ( zone ) return "zone";
  if ( h.token ) return h.trap.effectOn;
  return (h.trap.effectMode === "openerAround") ? "openerAround" : "opener";
}

/**
 * The zones a placed trap has now.
 * @param {object} h  adapter/trapped.mjs handle: a trap token, a trapped chest or door
 * @returns {{ zones: { trigger, effect }, own: object|null, regions: { trigger: string|null, effect: string|null },
 *   blocked: { trigger: string|null, effect: string|null }, hits: string, frame: object, sign: string }}  `sign`: changes when any of it does
 */
export function readZones(h) {
  const frame = frameOf(h.scene), own = h.token ? ownZone(h, frame) : null;
  const found = Object.fromEntries(PARTS.map(part => [part, partRegion(h, part)]));
  const zones = Object.fromEntries(PARTS.map(part => [part, found[part] ? zoneOf(found[part].toObject().shapes, frame) : emptyZone()]));
  if ( own && !found.trigger ) zones.trigger = own;
  if ( own && !found.effect && (h.trap.effectOn === "cells") ) zones.effect = own;
  const blocked = Object.fromEntries(PARTS.map(part => [part, found[part] ? blockedRegion(found[part], h) : null]));
  if ( !h.token ) blocked.trigger = h.kind;
  // A chest whose effect area is the chest's own region: the chest itself, never reshaped.
  if ( !h.token && h.effectRegion && !found.effect ) blocked.effect = "shared";
  const regions = Object.fromEntries(PARTS.map(part => [part, found[part]?.id ?? null])), hits = hitsOf(h, !!found.effect);
  const sign = JSON.stringify([regions, hits, PARTS.map(part => [...zones[part].cells].sort().concat(JSON.stringify(zones[part].solid))), levelsOf(h)]);
  return { zones, own, regions, blocked, hits, frame, sign };
}

/* -------------------------------------------- */
/*  Writing                                     */
/* -------------------------------------------- */

const at = key => `flags.${MODULE_ID}.${key}`;

/** The data of a new region for these parts; one that leaves a « both » region keeps its heights and levels. */
function newRegion(h, parts, zone, frame, from) {
  const trigger = parts.includes("trigger"), name = h.name || loc("TrapEditor.TitleBare");
  const title = !h.token ? "TrapArea.RegionName" : trigger ? "TrapToken.TriggerName" : "TrapToken.EffectName";
  return { _id: foundry.utils.randomID(), name: loc(title, { name }), color: pieceCss(trigger ? "trigger" : "area"), shapes: shapesOf(zone, frame),
    levels: from ? [...(from._source.levels ?? [])] : levelsOf(h), ...(from?._source.elevation ? { elevation: { ...from._source.elevation } } : {}),
    hidden: trapMasked(h), visibility: CONST.REGION_VISIBILITY.LAYER, flags: { [MODULE_ID]: { trapZone: h.doc.id } } };
}

/** A region's new shapes. Made from a template, it no longer is one (TRP-140): still the module's own, so that it goes with its trap. */
function reshaped(region, shapes, h) {
  const was = region.getFlag(MODULE_ID, "layout") ?? null;
  const change = { _id: region.id, shapes, ...(was ? { [at("layout")]: null, [at("trapZone")]: h.doc.id } : {}) };
  const back = { _id: region.id, shapes: region.toObject().shapes,
    ...(was ? { [at("layout")]: was, [at("trapZone")]: region.getFlag(MODULE_ID, "trapZone") ?? null } : {}) };
  return { change, back };
}

/** The trap's own fields after this plan: its links, and what it hits without a region. */
function carrierChanges(h, plan, made) {
  const out = {};
  for ( const { parts, uuid } of made ) for ( const part of parts ) out[partField(part)] = uuid;
  if ( plan.hits && (plan.hits !== "zone") ) out.effectRegion = null;
  if ( h.token && ["cells", "opener"].includes(plan.hits) ) out.effectOn = plan.hits;
  if ( !h.token && plan.hits ) out.effectMode = "opener";   // as the window does for a zone; without one, whoever opens it
  return out;
}

const fieldsOf = (h, keys) => Object.fromEntries(keys.map(key => [key, foundry.utils.getProperty(h.doc._source, h.prefix + key) ?? null]));
/** `dloTakeUndone`: never taken for the Ctrl+Z of zones taken from the actor (runtime/trap-actor-zones.mjs). */
const writeFields = (h, fields) => h.doc.update(Object.fromEntries(Object.entries(fields).map(([key, v]) => [h.prefix + key, v])), { isUndo: true, dloTakeUndone: true });
const sameFields = (h, fields) => Object.entries(fields).every(([key, v]) => (foundry.utils.getProperty(h.doc._source, h.prefix + key) ?? null) === v);

/** Writes these shapes; another module's veto raises nothing: what is written is read back. */
async function writeShapes(scene, updates) {
  if ( !updates.length ) return;
  await scene.updateEmbeddedDocuments("Region", updates, { ...NO_FOLLOW });
  if ( updates.some(u => !sameShapes(scene.regions.get(u._id)?.toObject().shapes, u.shapes)) ) throw new Error(loc("TrapToken.Quick.NotWritten"));
}

/**
 * « Confirm »: the regions first, then the trap's links, then the region its effect no longer has. All or nothing.
 * @param {object} h      the trap's handle, read again just before
 * @param {object} now    `readZones(h)`
 * @param {{ trigger: object, effect: object }} after
 * @returns {Promise<{ hits: string|null }|{ refused: string }|null>}  null: nothing to write; throws when the write is refused, everything put back
 */
export async function writeZones(h, now, after) {
  const plan = planZones({ before: now.zones, after, regions: now.regions, own: now.own });
  if ( !plan || plan.refused ) return plan;
  const { scene } = h, { frame, regions } = now, both = !!regions.trigger && (regions.trigger === regions.effect);
  const moves = plan.reshape.map(({ region, part }) => reshaped(scene.regions.get(region), shapesOf(after[part], frame), h));
  const data = plan.create.map(parts => newRegion(h, parts, after[parts[0]], frame, both ? scene.regions.get(regions.effect) : null));
  const made = data.map((d, n) => ({ parts: plan.create[n], uuid: `${scene.uuid}.Region.${d._id}` }));
  const fields = carrierChanges(h, plan, made), was = fieldsOf(h, Object.keys(fields));
  const dropped = plan.drop ? scene.regions.get(plan.drop) : null, gone = dropped?.toObject();
  const ids = data.map(d => d._id);
  try {
    if ( data.length ) await scene.createEmbeddedDocuments("Region", data, { keepId: true, isUndo: true });
    if ( ids.some(id => !scene.regions.has(id)) ) throw new Error(loc("TrapToken.Quick.NotWritten"));
    await writeShapes(scene, moves.map(m => m.change));
    if ( Object.keys(fields).length ) await writeFields(h, fields);
    if ( !sameFields(h, fields) ) throw new Error(loc("TrapToken.Quick.NotWritten"));
  } catch(err) {
    await putBack(h, { was, back: moves.map(m => m.back), ids });
    throw err;
  }
  await dropQuietly(dropped, h);
  if ( h.token ) noteQuick(h.token, { was, now: fields, back: moves.map(m => m.back), set: [...moves.map(m => m.change), ...data], ids,
    gone: (gone && !scene.regions.has(gone._id)) ? gone : null });
  log.info(`trap ${h.name || h.kind}: quick zones, ${moves.length} region(s) reshaped, ${ids.length} made${gone ? ", one no longer used" : ""}`);
  return { hits: plan.hits };
}

/** A write failed half way: each part put back on its own, so that one refusal does not stop the others. */
async function putBack(h, { was, back, ids }) {
  const { scene } = h, here = ids.filter(id => scene.regions.has(id));
  const steps = [
    () => (!Object.keys(was).length || sameFields(h, was)) || writeFields(h, was),
    () => back.length && scene.updateEmbeddedDocuments("Region", back.filter(b => scene.regions.has(b._id)), { ...NO_FOLLOW }),
    () => here.length && scene.deleteEmbeddedDocuments("Region", here, { ...QUIET })
  ];
  for ( const step of steps ) {
    try { await step(); }
    catch(err) { log.warn(`trap ${h.name || h.kind}: quick zones, not put back:`, err.message); }
  }
}

/** A region the trap no longer uses: it goes if it was made for it alone. The trap is right without it, a refusal stops nothing. */
async function dropQuietly(region, h) {
  if ( !region ) return;
  try { await dropRegion(region, h, "effect"); }
  catch(err) { log.warn(`trap ${h.name || h.kind}: its former zone ${region.uuid} stays:`, err.message); }
}

/* -------------------------------------------- */
/*  Ctrl+Z on the tokens (TRP-233)              */
/* -------------------------------------------- */

/** What was confirmed on this client, by the mark its history line writes. The core's history lasts no longer either. */
const notes = new Map();

/** One line of the tokens' history for the whole « Confirm ». It asks for a mark that is never written: `onUndo` takes it. */
function noteQuick(token, note) {
  const mark = foundry.utils.randomID();
  notes.set(mark, note);
  canvas.tokens.storeHistory("update", [{ _id: token.id, flags: { [MODULE_ID]: { quickUndo: mark } } }], {});
}

/** `preUpdateToken`, on the client that undoes: the mark is refused, and the zones are put back instead. */
function onUndo(token, changes, options, userId) {
  const mark = changes.flags?.[MODULE_ID]?.quickUndo;
  if ( !mark || (userId !== game.user.id) ) return;
  const note = notes.get(mark);
  notes.delete(mark);
  if ( note ) undoQuick(token, note).catch(err => log.warn(`trap ${token.name}: its former zones did not come back:`, err.message));
  return false;
}

/** Has nothing else changed these zones since (the trap window, an edit by hand)? That would be lost. */
function untouched(h, { now, set }) {
  const frame = frameOf(h.scene);   // its squares, whatever the shapes they are written as; and the shapes beside them as they are
  return sameFields(h, now) && set.every(({ _id, shapes }) => {
    const region = h.scene.regions.get(_id);
    return !!region && sameZone(zoneOf(region.toObject().shapes, frame), zoneOf(shapes, frame));
  });
}

/** The former region first, then the shapes and the links, then the regions made go. */
async function undoQuick(token, note) {
  const h = trapHandle(token), { was, back, gone, ids } = note;
  if ( !isTokenTrap(h) || !untouched(h, note) ) return void ui.notifications.warn(loc("TrapToken.Quick.UndoLate", { name: foundry.utils.escapeHTML(token.name) }));
  const { scene } = h;
  try {
    // Without its relays: the active GM's client puts them back from the links.
    if ( gone && !scene.regions.has(gone._id) ) await scene.createEmbeddedDocuments("Region", [{ ...gone, hidden: trapMasked(h), behaviors: [] }], { keepId: true, isUndo: true });
    await writeShapes(scene, back);
    if ( Object.keys(was).length ) await writeFields(h, was);
    if ( !sameFields(h, was) ) throw new Error(loc("TrapToken.Quick.NotWritten"));
    for ( const id of ids ) await dropQuietly(scene.regions.get(id), trapHandle(token));
    const app = TrapEditor.open.get(token.uuid);
    if ( app?.rendered ) { followZones(app, fieldsOf(h, PARTS.map(partField))); app.render(); }
    log.info(`trap ${token.name}: quick zones taken back (Ctrl+Z)`);
  } catch(err) {
    log.warn(`trap ${token.name}: its former zones did not come back:`, err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
  }
}

export function registerQuickWrite() {
  routeClaim("preUpdateToken", "trap token: quick zones, undone", onUndo);
}
