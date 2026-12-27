/**
 * TRP-157: the attack's own area of a trap token, read from its activity and laid on the scene **in memory** — a Region document that is
 * never saved, so that the walls, the levels and « who is inside » are Foundry's own, exactly as for a spell's template (dnd5e places it
 * with the same shapes and the same « movement » restriction). The rules are pure (core/trap-attack-area.mjs).
 *
 * The Core knows how to do this for a spell being aimed (its `wouldTake`), but does not offer it in its public API.
 */
import { log } from "../shared.mjs";
import { attackShape, shapeOfTemplate, strikesWithArea, atTheMouth, aimOf, isDirectional } from "../core/trap-attack-area.mjs";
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

/** Is « Aim » worth asking for this token: is its attack a line or a cone? */
export const tokenAims = (token, id="") => isDirectional(tokenArea(token, id)?.shape);

/** A token's squares, from its source (never an animated value). */
export function tokenBox(token) {
  const s = token._source, grid = token.parent.grid;
  return { x: Math.round(s.x), y: Math.round(s.y), width: s.width * grid.sizeX, height: s.height * grid.sizeY, cols: s.width, rows: s.height, shape: s.shape };
}

const middle = b => ({ x: b.x + (b.width / 2), y: b.y + (b.height / 2) });

/** What the area is aimed at: who set the trap off, else its trigger when it stands elsewhere, else nothing (the token's facing). */
function aimedPoint(h, triggerer) {
  const token = triggerer?.document ?? triggerer;
  if ( token?._source && (token.parent === h.scene) ) return middle(tokenBox(token));
  const trigger = h.triggerRegion;
  const b = (trigger && (trigger !== h.region)) ? trigger.bounds : null;
  return b?.width ? middle(b) : null;
}

/** The area as an unsaved region on the token's level, cut by the walls. */
function regionInMemory(scene, shape, level) {
  const region = new CONFIG.Region.documentClass({ name: "trap attack area", shapes: [shape], levels: level ? [level] : [],
    restriction: { enabled: false, type: "move" } }, { parent: scene });
  // Foundry cuts a region by the walls of the level on screen only (`_computeShapeConstraints`).
  const shown = level ? scene.levels?.get(level)?.isView : false;
  if ( !shown ) { log.warn("trap: its level is not on this screen, the walls do not cut its attack's area"); return region; }
  region.updateSource({ restriction: { enabled: true, type: "move" } });
  region.updateShapeConstraints();
  return region;
}

/**
 * Lays the attack's area of a trap as it goes off now.
 * @param {object} h                     its handle (adapter/trapped.mjs)
 * @param {TokenDocument|null} triggerer
 * @returns {{ region: RegionDocument, targets: TokenDocument[] }|null}  null: the trap does not strike with its attack's area (another
 *   effect, or an attack that has none any more: it then hits who set it off)
 */
export function layAttackArea(h, triggerer=null) {
  if ( !h?.token || !strikesWithArea(h.trap) ) return null;
  const token = h.token, scene = h.scene, setter = triggerer?.document ?? triggerer;
  const area = tokenArea(token, h.trap.activity, setter?.actor ? trapLevelOf(setter.actor).level : null);
  if ( !area ) { log.warn(`trap ${h.name}: its attack has no area any more, it hits who set it off`); return null; }
  const box = tokenBox(token), point = aimedPoint(h, setter);
  const shape = attackShape(area, { box, rotation: token._source.rotation, aim: aimOf(h.trap), point });
  const region = regionInMemory(scene, shape, token._source.level ?? null);
  const atMouth = !!setter?._source && atTheMouth(area, box, middle(tokenBox(setter)));
  const targets = scene.tokens.filter(t => (t !== token) && t.actor && !isTrapToken(t) && !engineObjectToken(t)
    && (t.testInsideRegion(region) || (atMouth && (t === setter))));
  return { region, targets };
}
