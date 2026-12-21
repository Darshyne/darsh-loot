/**
 * Lot 3d — hazards (mould, gas, brambles, fire): a trap variant (TRP-53 to TRP-56, TRP-87). Pure rules, no Foundry.
 *
 * A hazard is a « DAS · Trap » zone whose `variant` is `hazard`. It is visible to everyone from the moment it is placed, it acts on
 * the creature that enters it or starts its turn inside — at most once per combat turn —, it never stops anyone, never starts a combat,
 * never pauses, never needs rearming, and it can be disarmed only when its `disarmable` box is ticked (off by default).
 *
 * The « once per turn » memory (`hazardHits`) is `{ turn, ids }`: the key of the last combat turn the hazard hit in, and the ids of the
 * tokens it hit in that turn (an array, replaced whole on each write). Out of combat there is no key: each entry counts (the core sends
 * `tokenMoveIn` once per entry into the region, so crossing several squares of the same hazard counts once).
 */

export const HAZARD = "hazard";
export const VARIANTS = Object.freeze(["trap", HAZARD]);

/** An empty « once per turn » memory. */
export const NO_HITS = Object.freeze({ turn: "", ids: Object.freeze([]) });

/** Is this trap's settings object a hazard? */
export const isHazard = trap => trap?.variant === HAZARD;

/** A non-disarmable hazard refuses every disarm attempt (TRP-56): the box is off by default. */
export const disarmRefused = trap => isHazard(trap) && (trap.disarmable !== true);

/**
 * The key of the current combat turn: `combat id:round:turn`; null out of combat (no started combat on the scene).
 * @param {{id: string, round: number, turn: number, started?: boolean}|null} combat
 */
export function turnKey(combat) {
  if ( !combat?.id || (combat.started === false) ) return null;
  return `${combat.id}:${Number(combat.round) || 0}:${Number(combat.turn) || 0}`;
}

/** Is this token due a hit now? Out of combat (no key): always. In combat: not if it was already hit in this very turn. */
export function hitDue(hits, tokenId, key) {
  if ( !tokenId ) return false;
  if ( !key || (hits?.turn !== key) ) return true;
  return !(hits.ids ?? []).includes(tokenId);
}

/**
 * The memory after hitting this token: the ids of this turn plus this one; a new turn starts a new list (an earlier turn's key can
 * never match again). Out of combat nothing needs remembering: null (no write).
 */
export function hitsAfter(hits, tokenId, key) {
  if ( !key || !tokenId ) return null;
  const ids = (hits?.turn === key) ? (hits.ids ?? []).filter(id => id !== tokenId) : [];
  return { turn: key, ids: [...ids, tokenId] };
}

/**
 * The changes that turn a trap zone into a hazard (or back): `variant`, `disarmable`, and — for a hazard — visible from the start
 * (TRP-53: its detection is switched off and it counts as found) and set off by any creature (the smallest size).
 * @param {{hazard?: boolean, disarmable?: boolean}} options
 */
export function hazardChanges({ hazard=true, disarmable=false }={}) {
  const hazardHits = { turn: "", ids: [] };
  if ( !hazard ) return { variant: "trap", disarmable: false, hazardHits };
  return { variant: HAZARD, disarmable: disarmable === true, hazardHits, "hidden.enabled": false, "hidden.found": true, minSize: "tiny" };
}
