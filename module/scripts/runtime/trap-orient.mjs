/**
 * TRP-184: the gesture of « Orient the shot… ». The attack's area turns around the trap token with the mouse, exactly as it will be laid
 * when the trap goes off (core/trap-attack-area.mjs `attackShape`), cut by the walls; a left click keeps the direction, a right click or
 * Escape gives up.
 *
 * It is Foundry's own placement of a region (`RegionLayer#placeRegion`, `create: false`: nothing is created), not the Core's aim: that one
 * says « left click to launch » and writes the height aimed at under the mouse (dnd5e-combat `ui/pointer.mjs` `aimArea`,
 * `ui/area-aim-indicator.mjs`), and nothing is launched here. The Core leaves the mouse alone while a placement is open.
 */
import { loc, log } from "../shared.mjs";
import { attackShape, directionOf, isDirectional } from "../core/trap-attack-area.mjs";
import { pieceCss } from "../core/trap-draw.mjs";
import { activityNow, areaOf, tokenBox } from "../adapter/trap-attack-area.mjs";

/** The gesture open on this client: `{ token, direction }`, or null. */
let turning = null;
export const orientingShot = () => turning;

function showBanner(name) {
  const bar = document.createElement("div");
  bar.className = "dlo-loot dlo-scene-edit-bar dlo-orient-bar";
  bar.setAttribute("role", "status");
  bar.textContent = loc("TrapAttack.Aim.Banner", { name });
  document.body.append(bar);
  return bar;
}

/**
 * @param {TokenDocument} token
 * @param {string} [id]             the trap's activity
 * @param {() => void} [onTurn]     called when the direction changes, and once the gesture is over
 * @returns {Promise<number|null>}  degrees; null: given up, or nothing to orient
 */
export async function aimDirection(token, id="", onTurn=() => {}) {
  const activity = activityNow(token.actor, id), area = areaOf(activity, token.parent);
  if ( !isDirectional(area?.shape) ) return null;
  if ( !canvas.ready || (canvas.scene !== token.parent) ) {
    log.warn(`trap ${token.name}: its shot is oriented on its own scene, and this GM is not viewing it`);
    return null;
  }
  const box = tokenBox(token), level = token._source.level ?? canvas.level?.id;
  const shapeAt = direction => attackShape(area, { box, direction });
  const mine = { token, direction: null };
  const data = { name: activity.item.name, color: pieceCss("area"), shapes: [shapeAt(0)], ...(level ? { levels: [level] } : {}),
    restriction: { enabled: true, type: "move" }, visibility: CONST.REGION_VISIBILITY.ALWAYS, highlightMode: "coverage", displayMeasurements: true };
  const onMove = ({ position, shape }) => {
    const direction = directionOf({ box, point: position });
    if ( direction !== null ) {
      mine.direction = direction;
      const { x, y, rotation } = shapeAt(direction);
      shape.updateSource({ x, y, rotation });
      onTurn();
    }
    return false;
  };
  let banner = null;
  try {
    const placing = canvas.regions.placeRegion(data, { create: false, onMove, onRotate: () => false });   // gives up a placement already open
    turning = mine;
    banner = showBanner(token.name);
    onTurn();
    return (await placing) ? mine.direction : null;
  } catch(err) {
    log.warn(`trap ${token.name}: its shot could not be oriented`, err.message);
    return null;
  } finally {
    banner?.remove();
    if ( turning === mine ) turning = null;
    onTurn();
  }
}
