/**
 * TRP-157: the attack's own area of a trap token, read from its activity and laid on the scene **in memory** — a Region document that is
 * never saved, so that the walls, the levels and « who is inside » are Foundry's own, exactly as for a spell's template (dnd5e places it
 * with the same shapes and the same « movement » restriction). The rules are pure (core/trap-attack-area.mjs).
 *
 * The Core knows how to do this for a spell being aimed (its `wouldTake`), but does not offer it in its public API.
 */
import { log } from "../shared.mjs";
import { attackShape, shapeOfTemplate, strikesWithArea, atTheMouth, shotDirection, isDirectional } from "../core/trap-attack-area.mjs";
import { pickTier } from "../core/traps.mjs";
import { trapLevelOf } from "./dnd5e.mjs";
import { isTrapToken } from "./trapped.mjs";
import { engineObjectToken } from "./engine.mjs";

/**
 * The activity a trap would play, read at once (runtime/trap-ready.mjs `trapActivity` waits for a compendium; a token's actor is here):
 * the one named, else the band of this level among the first item that has activities.
 */
export function activityNow(actor, id="", level=null) {
  const items = (actor?.items?.contents ?? []).filter(i => i.system?.activities?.size);
  if ( id ) return items.map(i => i.system.activities.get(id)).find(Boolean) ?? null;
  const activities = items[0]?.system.activities;
  if ( !activities ) return null;
  return activities.get(pickTier(activities.contents.map(a => ({ id: a.id, name: a.name })), level)) ?? activities.contents[0];
}

/** Does this activity define an area, whatever the scene? */
export const definesArea = activity => !!shapeOfTemplate(CONFIG.DND5E?.areaTargetTypes?.[activity?.target?.template?.type]?.template) && (Number(activity.target.template.size) > 0);

/**
 * The area an activity defines, in pixels of this scene; null without one.
 * @returns {{ shape: string, size: number, width: number, self: boolean, angle: number }|null}
 */
export function areaOf(activity, scene) {
  const t = activity?.target?.template;
  const shape = shapeOfTemplate(CONFIG.DND5E?.areaTargetTypes?.[t?.type]?.template);
  if ( !shape || !(Number(t.size) > 0) ) return null;
  const grid = scene.grid;
  const px = v => {
    if ( !(Number(v) > 0) ) return 0;
    const converted = dnd5e.utils.convertLength(Number(v), t.units || "ft", { to: grid.units, legacy: false });
    return (converted?.value ?? Number(v)) * grid.size / grid.distance;
  };
  // A line without a width of its own is one square wide.
  return { shape, size: px(t.size), width: px(t.width) || grid.size, self: (activity.range?.units ?? "self") === "self",
    angle: Number(CONFIG.MeasuredTemplate?.defaults?.angle) || 53.13 };
}

/** The area this token's attack would have, or null (no attack, or one without an area). */
export const tokenArea = (token, id="", level=null) => (token?.parent ? areaOf(activityNow(token.actor, id, level), token.parent) : null);

/** Can this token's shot be oriented: is its attack a line or a cone? */
export const tokenAims = (token, id="") => isDirectional(tokenArea(token, id)?.shape);

/** A token's squares, from its source (never an animated value). */
export function tokenBox(token) {
  const s = token._source, grid = token.parent.grid;
  return { x: Math.round(s.x), y: Math.round(s.y), width: s.width * grid.sizeX, height: s.height * grid.sizeY, cols: s.width, rows: s.height, shape: s.shape };
}

const middle = b => ({ x: b.x + (b.width / 2), y: b.y + (b.height / 2) });

/**
 * The activity as used by this very token: dnd5e finds the token of a linked actor by itself, another one when it has several on the
 * scene. Nothing is written: a read-only view, as the Core makes one for a template of its own.
 */
export function firedBy(activity, token) {
  if ( activity.getUsageToken?.() === token ) return activity;
  return new Proxy(activity, { get(object, key) {
    if ( key === "getUsageToken" ) return () => token;
    const value = Reflect.get(object, key, object);
    return (typeof value === "function") ? value.bind(object) : value;
  } });
}

/** What the area is aimed at: who set the trap off, else nothing (a GM's hand aims: `h.aimed`). */
function aimedPoint(h, triggerer) {
  const token = triggerer?.document ?? triggerer;
  return (token?._source && (token.parent === h.scene)) ? middle(tokenBox(token)) : null;
}

/** The area as an unsaved region on this level, cut by the walls. */
function regionInMemory(scene, { shapes, elevation }, level) {
  const region = new CONFIG.Region.documentClass({ name: "trap attack area", shapes, levels: level ? [level] : [], ...(elevation ? { elevation } : {}),
    restriction: { enabled: false, type: "move" } }, { parent: scene });
  // Foundry cuts a region by the walls of the level on screen only (`_computeShapeConstraints`).
  const shown = level ? scene.levels?.get(level)?.isView : false;
  if ( !shown ) { log.warn("trap: its level is not on this screen, the walls do not cut its attack's area"); return region; }
  region.updateSource({ restriction: { enabled: true, type: "move" } });
  region.updateShapeConstraints();
  return region;
}

/**
 * Lays the attack's area of a trap as it goes off now: where the GM aimed it (`h.aimed`, TRP-163), else as TRP-157 says.
 * @param {object} h                     its handle (adapter/trapped.mjs)
 * @param {TokenDocument|null} triggerer
 * @returns {{ region: RegionDocument|null, targets: TokenDocument[] }|null}  null: the trap does not strike with its attack's area (another
 *   effect, or an attack that has none any more: it then hits who set it off)
 */
export function layAttackArea(h, triggerer=null) {
  if ( !h?.token || !strikesWithArea(h.trap) ) return null;
  const token = h.token, scene = h.scene, setter = triggerer?.document ?? triggerer;
  const area = tokenArea(token, h.trap.activity, setter?.actor ? trapLevelOf(setter.actor).level : null);
  if ( !area ) { log.warn(`trap ${h.name}: its attack has no area any more, it hits who set it off`); return null; }
  const box = tokenBox(token), point = aimedPoint(h, setter);
  const shape = h.aimed ? null : attackShape(area, { box, direction: shotDirection(h.trap.direction), point });
  // No direction to take (whoever set it off is on the token's very middle, or nobody did): no line, only them.
  const region = h.aimed ? regionInMemory(scene, h.aimed, h.aimed.levels?.[0] ?? token._source.level ?? null)
    : shape ? regionInMemory(scene, { shapes: [shape] }, token._source.level ?? null) : null;
  const atMouth = !!setter?._source && atTheMouth(area, box, middle(tokenBox(setter)));
  const targets = scene.tokens.filter(t => (t !== token) && t.actor && !isTrapToken(t) && !engineObjectToken(t)
    && ((region && t.testInsideRegion(region)) || (atMouth && (t === setter))));
  return { region, targets };
}
