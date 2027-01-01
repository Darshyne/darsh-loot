/**
 * TRP-212: the zone of a trap token that is the same whoever sets it off, for the effects that go on: its drawn zone, else its attack's own
 * area when nothing but the trap gives its direction. Null otherwise: nobody can say where it would be between two strikes.
 */
import { asksAim, strikesWithArea } from "../core/trap-attack-area.mjs";
import { layAttackArea, tokenArea } from "./trap-attack-area.mjs";

/** What each token's attack area was laid from, and the region: laying it reads the walls and every token, and this is asked at each move. */
const laid = new WeakMap();
let walls = 0;
/** The walls changed: each attack area is laid again when next asked for. */
export const wallsChanged = () => { walls++; };

/** @returns {RegionDocument|null}   the second kind is in memory only */
export function loopArea(h) {
  if ( !h?.token ) return null;
  if ( h.effectRegion ) return h.effectRegion;
  const area = strikesWithArea(h.trap) ? tokenArea(h.token, h.trap.activity) : null;
  if ( !area || asksAim(h.trap, area) ) return null;
  const { x, y, width, height, elevation, level } = h.token._source, key = JSON.stringify([x, y, width, height, elevation, level, h.trap.direction, h.trap.activity, area, walls]);
  if ( laid.get(h.token)?.key !== key ) laid.set(h.token, { key, region: layAttackArea(h)?.region ?? null });
  return laid.get(h.token).region;
}
