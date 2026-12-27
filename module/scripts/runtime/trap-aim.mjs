/**
 * TRP-163: « Set off » on a trap that strikes with its attack's own area — the GM aims it, as for an NPC's attack.
 *
 * The aim is the very one an NPC's area opens: dnd5e's public placement (`dnd5e.canvas.TemplatePlacement.fromActivity`, what the
 * « Place template » button of a card calls), which the Core takes over at its hook for a line, a cone or a cube that starts at its user,
 * and checks (range, clear path) for an area placed at a distance. It shows who the area would take. The place chosen is **taken before
 * the region is made** (`dnd5e.createMeasuredTemplate`, else `preCreateRegion` when the Core creates it itself after a question): no
 * region, no card yet, and the trap has not gone off. Only then does it go off, on what was aimed. No place chosen: nothing happened.
 * « Orient the shot… » (TRP-165) is the same aim, of which the direction alone is kept.
 */
import { log } from "../shared.mjs";
import { route, routeClaim } from "./router.mjs";
import { asksAim, shotDirection } from "../core/trap-attack-area.mjs";
import { activityNow, areaOf, firedBy, tokenAims } from "../adapter/trap-attack-area.mjs";
import { TARGETING_HOOK, engineTargeting } from "../adapter/engine.mjs";

/** The aim open on this client: `{ activity: uuid, engine: boolean, done(data|null) }`. */
let open = null;

function close(data) {
  const { done } = open ?? {};
  open = null;
  done?.(data);
}

/** The place was chosen: kept, and the region is not made. */
function onPlaced(activity, regions) {
  if ( !open || (activity?.uuid !== open.activity) || !regions?.[0]?.shapes?.length ) return;
  close(foundry.utils.deepClone(regions[0]));
  return false;
}

/** The Core creates it itself, without the hook above: placed all the same out of range, or on another level. */
function onPreCreateRegion(region, data, options, userId) {
  if ( !open || (userId !== game.user.id) || (region.flags?.dnd5e?.activity !== open.activity) ) return;
  close(region.toObject());
  return false;
}

/** The Core's own aim (a line, a cone, a cube) closed with no place chosen: a click is taken before this comes. */
function onTargeting(state) {
  if ( open?.engine && (state?.activity !== open.activity) ) close(null);
}

/**
 * This GM aims an activity from a trap token.
 * @returns {Promise<object|null>}  the region data aimed (never created); null: given up, or impossible here
 */
async function aim(activity, token) {
  if ( !activity || !canvas.ready || (canvas.scene !== token.parent) ) {
    log.warn(`trap ${token.name}: its attack is aimed on its own scene, and this GM is not viewing it`);
    return null;
  }
  close(null);
  const chosen = new Promise(resolve => { open = { activity: activity.uuid, engine: false, done: resolve }; });
  const mine = open;
  let placed = false;
  try {
    // dnd5e reads `createData` only once a place was chosen: that tells a place the Core is still asking about from an aim given up.
    const createData = { get color() { placed = true; return game.user.color; } };
    const placing = dnd5e.canvas.TemplatePlacement.fromActivity(firedBy(activity, token), { createData });
    mine.engine = engineTargeting()?.activity === mine.activity;
    await placing;
    if ( (open === mine) && !placed && !mine.engine ) close(null);
  } catch(err) {
    log.warn(`trap ${token.name}: its attack could not be aimed`, err.message);
    if ( open === mine ) close(null);
  }
  return chosen;
}

/**
 * Lets this GM aim the attack of a trap set off by hand.
 * @param {object} h   the trap's handle (adapter/trapped.mjs)
 * @returns {Promise<object|null|undefined>}  the region data aimed; null: given up; undefined: nothing to aim, it goes off as it is
 */
export async function aimTrap(h) {
  const activity = h?.token ? activityNow(h.token.actor, h.trap.activity) : null;
  return asksAim(h?.trap, activity ? areaOf(activity, h.scene) : null) ? aim(activity, h.token) : undefined;
}

/**
 * « Orient the shot… » (TRP-165): the same aim, of which only the direction is kept.
 * @param {TokenDocument} token
 * @param {string} [id]   the trap's activity
 * @returns {Promise<number|null>}  degrees; null: given up
 */
export async function aimDirection(token, id="") {
  const data = tokenAims(token, id) ? await aim(activityNow(token.actor, id), token) : null;
  return shotDirection(data?.shapes[0].rotation);
}

/** Is an aim waiting on this client (read by the scenarios)? */
export const trapAimOpen = () => !!open;

export function registerTrapAim() {
  routeClaim("dnd5e.createMeasuredTemplate", "trap: the place aimed", onPlaced);
  routeClaim("preCreateRegion", "trap: the place aimed", onPreCreateRegion);
  route(TARGETING_HOOK, "trap: aim given up", onTargeting);
  // The activity used in earnest meanwhile, from its sheet: the aim left open is not that one's.
  route("dnd5e.preUseActivity", "trap: aim given up", activity => { if ( activity?.uuid === open?.activity ) close(null); });
}
