/**
 * TRP-157, TRP-165: the effect of a trap token can be **the attack's own area** — the line, cone, sphere… its activity defines, laid
 * from the token when the trap goes off; no region is made. Pure: points and sizes in pixels, angles in degrees on screen (0 = east,
 * clockwise), as the V14 core region shapes take them.
 *
 * Stored on the token (`flags.darsh-loot.trap`): `effectOn: "attack"`, and `direction`, read for a line or a cone only: the fixed
 * direction the GM gave the shot, null when it goes at whoever sets the trap off. Never the token's rotation. An effect region chosen
 * or drawn (`effectRegion`) wins over it.
 */
export const ATTACK_AREA = "attack";

/** The stored choice, or null for any other effect. */
export const attackEffectOf = raw => ((raw?.effectOn === ATTACK_AREA) ? ATTACK_AREA : null);
/** The stored direction, in degrees from 0 to 360; null without one. */
export const shotDirection = value => (((value ?? "") === "") || !Number.isFinite(Number(value)) ? null : ((Number(value) % 360) + 360) % 360);

/** Does this trap strike with its attack's own area? */
export const strikesWithArea = trap => (trap?.effectOn === ATTACK_AREA) && !trap.effectRegion;

/**
 * TRP-163: set off by the GM with nobody on the trigger, does its attack have to be aimed? Not when its direction is stored, nor when
 * the area simply surrounds the token.
 * @param {object} trap
 * @param {{ shape: string, self: boolean }|null} area   its attack's area
 */
export function asksAim(trap, area) {
  if ( !strikesWithArea(trap) || !area ) return false;
  if ( isDirectional(area.shape) ) return shotDirection(trap.direction) === null;
  return !(area.self && ["circle", "emanation", "ring"].includes(area.shape));
}

/** The layout the window shows for it, beside the presets of core/trap-layouts.mjs. */
export const ATTACK_LAYOUT = Object.freeze({ id: ATTACK_AREA, rotates: false, length: null, rule: ATTACK_AREA });

/** dnd5e's template types (`CONFIG.DND5E.areaTargetTypes[…].template`) → the core's region shapes. */
const SHAPES = Object.freeze({ circle: "circle", cone: "cone", emanation: "emanation", ray: "line", line: "line", rect: "rectangle",
  rectangle: "rectangle", ring: "ring" });
export const shapeOfTemplate = template => SHAPES[template] ?? null;

/** Does this shape have a direction (then it can be oriented)? */
export const isDirectional = shape => (shape === "line") || (shape === "cone");

/** Past the token's own edge by this much: a wall drawn along that edge (a statue in its niche) is behind the start, not in front. */
const PAST_EDGE = 2;

const centreOf = b => ({ x: b.x + (b.width / 2), y: b.y + (b.height / 2) });
const within = (b, p) => !!p && (p.x > b.x) && (p.x < b.x + b.width) && (p.y > b.y) && (p.y < b.y + b.height);

/**
 * The direction of a line or a cone: the stored one, else at the creature that set the trap off; null when there is neither, or when
 * that creature stands on the token's very middle.
 * @param {{ box: object, direction: number|null, point: {x: number, y: number}|null }} options
 */
export function directionOf({ box, direction=null, point=null }) {
  const c = centreOf(box);
  if ( direction !== null ) return direction;
  if ( !point || (Math.hypot(point.x - c.x, point.y - c.y) < 1) ) return null;
  return ((Math.atan2(point.y - c.y, point.x - c.x) * 180 / Math.PI) + 360) % 360;
}

/** The point where a line or a cone leaves the token: on the edge of its squares, in that direction. */
export function muzzleOf(box, direction) {
  const a = direction * Math.PI / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const c = centreOf(box);
  const reach = Math.min(Math.abs(cos) > 1e-9 ? (box.width / 2) / Math.abs(cos) : Infinity,
    Math.abs(sin) > 1e-9 ? (box.height / 2) / Math.abs(sin) : Infinity) + PAST_EDGE;
  const round = v => Math.round(v * 100) / 100;
  return { x: round(c.x + (cos * reach)), y: round(c.y + (sin * reach)) };
}

/**
 * The core region shape of a trap's attack, as it goes off.
 * @param {{ shape: string, size: number, width: number, self: boolean, angle: number }} area   sizes in pixels; `self`: the activity's
 *   area is around its user (no range)
 * @param {object} from
 * @param {{ x, y, width, height, shape }} from.box   the token's squares (`shape`: its core token shape)
 * @param {number|null} from.direction                the fixed direction of its shot
 * @param {{ x, y }|null} from.point                  the middle of the creature that set it off
 * @returns {object|null}   null: a line or a cone with no direction to take
 */
export function attackShape(area, { box, direction: fixed=null, point=null }) {
  if ( !area?.shape || !(area.size > 0) ) return null;
  const { shape: type, size, width } = area;
  if ( isDirectional(type) ) {
    const direction = directionOf({ box, direction: fixed, point });
    if ( direction === null ) return null;
    const at = { ...muzzleOf(box, direction), rotation: direction };
    return (type === "line") ? { type, ...at, length: size, width } : { type, ...at, radius: size, angle: area.angle };
  }
  if ( type === "emanation" ) {
    return { type, radius: size, base: { type: "token", x: box.x, y: box.y, width: box.cols, height: box.rows, shape: box.shape } };
  }
  const centre = (!area.self && point) ? { x: point.x, y: point.y } : centreOf(box);
  if ( type === "circle" ) return { type, ...centre, radius: size };
  if ( type === "ring" ) return { type, ...centre, radius: size, outerWidth: width, innerWidth: 0 };
  return { type, ...centre, width: size, height: size, anchorX: 0.5, anchorY: 0.5, rotation: 0 };
}

/**
 * Who set the trap off by standing on the trap itself is at the mouth of its line or cone, which starts at the edge of the token: hit too.
 */
export const atTheMouth = (area, box, point) => isDirectional(area?.shape) && within(box, point);

/**
 * What a new trap token's effect becomes at the drop: its attack's own area when it has one (TRP-157). Nothing (null) for a token
 * that already was a trap (a copy, a restored one), one with an effect area, or one whose model names its effect itself.
 * @param {object} raw       the token's trap settings, as it is created
 * @param {object} model     the actor's prototype settings
 * @param {{ known: boolean, hasArea: boolean }} facts
 */
export function effectAtDrop(raw, model, { known, hasArea }) {
  if ( known || !hasArea || raw?.effectRegion ) return null;
  return (model?.effectOn || attackEffectOf(raw)) ? null : ATTACK_AREA;
}

/** The arrow telling the GM where the shot of a trap leaves: a flat list of points, from the token's edge outwards. */
export function shotArrow(box, direction) {
  const a = direction * Math.PI / 180;
  const at = muzzleOf(box, direction), unit = Math.min(box.width, box.height);
  const point = (along, across) => [at.x + (Math.cos(a) * along) - (Math.sin(a) * across), at.y + (Math.sin(a) * along) + (Math.cos(a) * across)];
  return [...point(0, -unit * 0.18), ...point(unit * 0.35, 0), ...point(0, unit * 0.18)];
}
