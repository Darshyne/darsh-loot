/**
 * TRP-212: the zone of a trap token that is the same whoever sets it off, for the effects that go on: its drawn zone, else its attack's own
 * area when nothing but the trap gives its direction. Null otherwise: nobody can say where it would be between two strikes.
 */
import { asksAim, strikesWithArea } from "../core/trap-attack-area.mjs";
import { layAttackArea, tokenArea } from "./trap-attack-area.mjs";

/** @returns {RegionDocument|null}   the second kind is in memory only */
export function loopArea(h) {
  if ( !h?.token ) return null;
  if ( h.effectRegion ) return h.effectRegion;
  const area = strikesWithArea(h.trap) ? tokenArea(h.token, h.trap.activity) : null;
  if ( !area || asksAim(h.trap, area) ) return null;
  return layAttackArea(h)?.region ?? null;
}
