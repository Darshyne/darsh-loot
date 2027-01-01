/**
 * TRP-203, TRP-206: the zones a trap actor carries (core/trap-definition.mjs), laid on the scene with its token at the drop, taken from a
 * placed trap to its actor (« Save these zones to the actor »), or the other way (« Take the actor's zones »). A placed trap never changes
 * by itself because its actor did.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { carriedZones, partsOf, pieceShapes, readBack, sameZones, shapesInSquares, storedZones } from "../core/trap-definition.mjs";
import { layoutShapes, sameShapes } from "../core/trap-layouts.mjs";
import { partField } from "../core/trap-token.mjs";
import { shiftElevation } from "../core/tile-link.mjs";
import { pieceCss } from "../core/trap-draw.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { partRegion, dropRegion } from "./trap-zones.mjs";
import { confirmZones, possibleZones } from "./trap-zones-preview.mjs";
import { footprintFrom, gridOf } from "./trap-area.mjs";

const ZONES_PATH = `prototypeToken.flags.${MODULE_ID}.trap.zones`;

/** The zones of this actor's next drops. */
export function zonesOfActor(actor) {
  const { pieces, unknown } = carriedZones(actor?.prototypeToken?.flags?.[MODULE_ID]?.trap);
  if ( unknown ) log.warn(`trap ${actor.name}: its zones were written by a later version, they are not laid`);
  return pieces;
}

/* -------------------------------------------- */
/*  Laid at the drop                            */
/* -------------------------------------------- */

/**
 * GM: lays these zones around a token about to be created (its id and its place are set). Out of the core's Ctrl+Z history: undoing the
 * token takes them along (runtime/trap-paste.mjs `onDeleteToken`).
 * @param {TokenDocument} token
 * @param {object[]} pieces
 * @returns {Promise<{ links: object, left: object[], regions: RegionDocument[] }>}  the token's links to them, and the pieces this scene
 *   cannot have
 */
export async function layActorZones(token, pieces) {
  const scene = token.parent, { x, y, level, elevation } = token._source;
  const grid = gridOf(scene, footprintFrom(token, scene.grid));
  const data = [], links = {}, left = [];
  for ( const piece of pieces ) {
    const shapes = pieceShapes(piece, { x, y, grid });
    if ( !shapes?.length ) { left.push(piece); continue; }
    const _id = foundry.utils.randomID(), parts = partsOf(piece), trigger = parts.includes("trigger");
    data.push({
      _id, name: loc(trigger ? "TrapToken.TriggerName" : "TrapToken.EffectName", { name: token.name }), color: pieceCss(trigger ? "trigger" : "area"),
      shapes, levels: level ? [level] : [], hidden: false, visibility: CONST.REGION_VISIBILITY.LAYER,
      ...(piece.elevation ? { elevation: shiftElevation(piece.elevation, elevation ?? 0) } : {}),
      flags: { [MODULE_ID]: { trapZone: token.id, ...(piece.layout ? { layout: { ...piece.layout } } : {}) } }
    });
    for ( const part of parts ) links[`flags.${MODULE_ID}.trap.${partField(part)}`] = `${scene.uuid}.Region.${_id}`;
  }
  const regions = data.length ? await scene.createEmbeddedDocuments("Region", data, { keepId: true, isUndo: true }) : [];
  if ( regions.length !== data.length ) {
    await takeBackZones(scene, { regions });
    throw new Error("its zones were refused");
  }
  return { links, left, regions };
}

/** The token did not come: its zones go too. */
export async function takeBackZones(scene, laid) {
  const ids = (laid?.regions ?? []).map(r => r.id).filter(id => scene.regions.has(id));
  if ( !ids.length ) return;
  try { await scene.deleteEmbeddedDocuments("Region", ids, { dloTrapDelete: true, dloNoFollow: true, isUndo: true }); }
  catch(err) { log.warn("trap token: not placed, its zones stay:", err.message); }
}

/** One notification: what this scene could not have, and what the trap does instead. */
export function tellLeftOut(token, left) {
  const parts = new Set(left.flatMap(partsOf));
  const key = (parts.size > 1) ? "TrapToken.Kept.LeftBoth" : parts.has("trigger") ? "TrapToken.Kept.LeftTrigger" : "TrapToken.Kept.LeftEffect";
  const hits = loc(`TrapToken.Hits.${token.getFlag(MODULE_ID, "trap")?.effectOn ?? "opener"}`);
  ui.notifications.warn(loc(key, { name: foundry.utils.escapeHTML(token.name), hits }));
}

/* -------------------------------------------- */
/*  Kept on the actor                           */
/* -------------------------------------------- */

/**
 * The piece of the template this zone was laid from, when the actor can carry it for this role and it still has its shape around its
 * token; null for one drawn or edited by hand, kept as its shapes.
 */
function templatePiece(region, token, role) {
  const flag = region.getFlag(MODULE_ID, "layout"), scene = token.parent;
  if ( !flag?.id ) return null;
  const piece = readBack({ role, layout: { id: flag.id, rotation: flag.rotation ?? 0, length: flag.length ?? null } });
  const shapes = piece && layoutShapes(flag.id, { carrier: "trapToken", ...piece.layout }, gridOf(scene, footprintFrom(token, scene.grid)));
  return (shapes?.length && sameShapes(shapes, region.toObject().shapes)) ? piece : null;
}

/** One zone of a placed trap as its actor would carry it: `{ piece }`, or `{ reason }` (core/trap-definition.mjs `shapesInSquares`). */
function pieceOf(region, token, role) {
  const template = templatePiece(region, token, role), { elevation, shapes } = region.toObject(), { x, y } = token._source;
  if ( template ) return { piece: template };
  const grid = token.parent.grid, cut = shapesInSquares(shapes, { x, y, size: grid.size, gridType: grid.type });
  if ( cut.reason ) return cut;
  const limited = Number.isFinite(elevation?.bottom) || Number.isFinite(elevation?.top);
  const piece = readBack({ role, shapes: cut.shapes, ...(limited ? { elevation: shiftElevation(elevation, -(token._source.elevation ?? 0)) } : {}) });
  return piece ? { piece } : { reason: "shape" };   // never saved for the next drop to lay nothing
}

/** The zones this placed trap has now: `{ pieces, reason }`. */
function placedZones(h) {
  const trigger = partRegion(h, "trigger"), effect = partRegion(h, "effect");
  const wanted = (trigger && (trigger === effect)) ? [["both", trigger]] : [["trigger", trigger], ["effect", effect]].filter(([, region]) => region);
  const read = wanted.map(([role, region]) => pieceOf(region, h.token, role));
  return { pieces: read.map(r => r.piece).filter(Boolean), reason: read.find(r => r.reason)?.reason ?? null };
}

/**
 * What the trap window says of the zones its actor carries; null for another carrier than a placed trap token.
 * @returns {{ carried: string[], placed: boolean, same: boolean, reason: string|null, elsewhere: boolean, possible: boolean, name: string }|null}
 *   `reason`: these zones cannot be kept; `elsewhere`: the GM looks at another scene; `possible`: this scene can have some of the actor's
 */
export function actorZonesState(doc) {
  const h = trapHandle(doc), actor = h?.token?.baseActor;
  if ( (h?.kind !== "token") || !h.trap.effectOn || !actor ) return null;
  const { pieces: carried, unknown } = carriedZones(actor.prototypeToken?.flags?.[MODULE_ID]?.trap), zones = placedZones(h);
  const { pieces } = zones, reason = unknown ? "later" : zones.reason, placed = !!pieces.length || !!zones.reason;
  return { carried: carried.flatMap(partsOf), placed, reason, same: !reason && sameZones(pieces, carried),
    elsewhere: h.token.parent !== canvas.scene, possible: possibleZones(h.token, carried).length > 0, name: actor.name };
}

/** GM: the zones of this placed trap become its actor's (none: the actor carries none any more). Written at once; no placed trap changes. */
export async function keepActorZones(doc) {
  const h = trapHandle(doc), actor = h?.token?.baseActor;
  if ( !game.user.isGM || !actor ) return false;
  const { pieces } = placedZones(h);
  if ( actorZonesState(doc)?.reason ) return false;   // the window's button is greyed and says why
  try {
    await actor.update({ [ZONES_PATH]: storedZones(pieces) });
    log.info(`trap ${actor.name}: ${pieces.length} zone(s) kept on its actor`);
    ui.notifications.info(loc(pieces.length ? "TrapToken.Kept.Done" : "TrapToken.Kept.Removed", { name: foundry.utils.escapeHTML(actor.name) }));
    return true;
  } catch(err) {
    log.warn(`trap ${actor.name}: its zones were not kept:`, err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    return false;
  }
}

/* -------------------------------------------- */
/*  Taken from the actor                        */
/* -------------------------------------------- */

/**
 * GM: this placed trap's zones are replaced by its actor's, once seen and turned on the scene (TRP-204). Its former zones go when they
 * were made for it alone; one something else uses stays as it is, only the link goes (TRP-83). All or nothing, out of the Ctrl+Z history.
 * @returns {Promise<boolean>}  false: given up, or refused (said to the GM)
 */
export async function takeActorZones(doc) {
  const token = trapHandle(doc)?.token, scene = token?.parent, carried = zonesOfActor(token?.baseActor);
  if ( !game.user.isGM || !scene || (scene !== canvas.scene) || !possibleZones(token, carried).length ) return false;
  const pieces = await confirmZones(token, carried, { again: true });
  if ( !pieces || !scene.tokens.has(token.id) ) return false;
  let laid = null;
  try {
    const h = trapHandle(token), former = ["trigger", "effect"].map(part => [part, partRegion(h, part)]).filter(([, region]) => region);
    laid = await layActorZones(token, pieces);
    const none = Object.fromEntries(["trigger", "effect"].map(part => [`flags.${MODULE_ID}.trap.${partField(part)}`, null]));
    const links = { ...none, ...laid.links };
    await token.update(links, { isUndo: true });
    // Another module's veto raises nothing: what is written is read back.
    if ( Object.entries(links).some(([path, uuid]) => (foundry.utils.getProperty(token._source, path) ?? null) !== uuid) ) throw new Error("its token was not changed");
    await dropFormer(token, former);
    log.info(`trap ${token.name}: ${laid.regions.length} zone(s) taken from its actor`);
    ui.notifications.info(loc("TrapToken.Kept.Taken", { name: foundry.utils.escapeHTML(token.name) }));
    if ( laid.left.length ) tellLeftOut(token, laid.left);
    return true;
  } catch(err) {
    await takeBackZones(scene, laid);
    log.warn(`trap ${token.name}: its actor's zones were not taken:`, err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    return false;
  }
}

/** The zones a trap no longer uses. One that cannot be removed stays on the scene: the trap is right without it. */
async function dropFormer(token, former) {
  for ( const [part, region] of former ) {
    try { await dropRegion(region, trapHandle(token), part); }
    catch(err) { log.warn(`trap ${token.name}: its former zone ${region.uuid} stays:`, err.message); }
  }
}
