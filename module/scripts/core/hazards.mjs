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
 * A hazard is ONE area, its own region: a trigger region named on the zone is cleared when it becomes a hazard (kept in the memo, given
 * back as a trap), and entry and turn start judge the creature against that region alone. The spec says « enters it or starts its turn
 * inside » and is silent on a separate trigger: the owner's decision (2026-12-21), first proposed as a default in the lot 3d review.
 * To change it, this is the one place: `false` keeps the named trigger on a hazard (runtime/hazards.mjs `turnStartStrike` then acts on
 * that trigger region, as the entry already does).
 */
export const HAZARD_ONE_AREA = true;

/** What a trap gives up when it becomes a hazard, kept in its flags (`flags.darsh-loot.beforeHazard`) to give back later. */
const memoOf = system => ({ hiddenEnabled: system?.hidden?.enabled !== false, hiddenFound: system?.hidden?.found === true,
  minSize: system?.minSize ?? "sm", triggerRegion: system?.triggerRegion ?? null,
  // Lot 3c review: its origin's own spotting too (a hazard is always visible, its origin with it).
  sourceEnabled: system?.source?.hidden?.enabled !== false, sourceFound: system?.source?.hidden?.found === true });

/**
 * Turning a trap zone into a hazard (TRP-53): `{ changes, memo }`. A hazard is one visible area: its detection is switched off and it
 * counts as found, and so does its origin (lot 3c review: shown, not to be found), any creature sets it off (the smallest size), it has no separate trigger (`HAZARD_ONE_AREA`), the « once per turn »
 * memory starts empty.
 * `memo`: what the trap had, to give back when it becomes a trap again — only when it was not a hazard already (null then: the first
 * memo stays). `system`: its settings now.
 */
export function toHazard(system, { disarmable=false }={}) {
  const changes = { variant: HAZARD, disarmable: disarmable === true, hazardHits: { turn: "", ids: [] }, "hidden.enabled": false,
    "hidden.found": true, minSize: "tiny", ...(HAZARD_ONE_AREA ? { triggerRegion: null } : {}) };
  // The origin only when it becomes one: a hazard set again (its box changed) keeps its first memo, which may predate the origin's keys
  // (a hazard made before lot 3c) — its origin then stays as it is, so toTrap gives it back unchanged.
  if ( !isHazard(system) ) Object.assign(changes, { "source.hidden.enabled": false, "source.hidden.found": true });
  return { changes, memo: isHazard(system) ? null : memoOf(system) };
}

/**
 * Turning a hazard back into a trap: the variant, the box, the memory — and what it had before (`memo`), when there is one. Without a
 * memo (a zone set by hand), its detection and size are left as they are.
 */
export function toTrap(memo=null) {
  const changes = { variant: "trap", disarmable: false, hazardHits: { turn: "", ids: [] } };
  if ( !memo ) return changes;
  // A memo written before the origin was kept (lot 3d) has no source keys: the origin's spotting is then left as it is.
  const source = ("sourceEnabled" in memo) ? { "source.hidden.enabled": memo.sourceEnabled !== false, "source.hidden.found": memo.sourceFound === true } : {};
  return { ...changes, "hidden.enabled": memo.hiddenEnabled !== false, "hidden.found": memo.hiddenFound === true,
    minSize: memo.minSize ?? "sm", triggerRegion: memo.triggerRegion ?? null, ...source };
}
