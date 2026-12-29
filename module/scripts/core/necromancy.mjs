/**
 * Necromancy (SPEC §3.4) — pure rules, tested by tests/necromancy.test.mjs.
 *
 * *Animate Dead* (PHB 2024): "a pile of bones or the corpse of a Small or Medium humanoid", within
 * 10 ft, becomes a Skeleton or a Zombie (Monster Manual 2024) under the caster's control. *Finger of Death* raises a
 * killed humanoid as a Zombie. The module provides the act; the engine announces the spell cast on its target (generic hook
 * `dnd5e-combat.summonOnTargets`, its §118) and this module raises the corpse (runtime/necromancy.mjs).
 */

/** Undead that are raised: identifiers of the `dnd-monster-manual.actors` pack, the same in `dnd5e.actors24` (SRD 2024). */
export const UNDEAD = {
  skeleton: "mmSkeleton000000",
  zombie: "mmZombie00000000"
};

/** Range of Animate Dead, in feet. */
export const SPELL_RANGE_FT = 10;

/** Allowed sizes (CONFIG.DND5E.actorSizes). */
export const RAISABLE_SIZES = new Set(["sm", "med"]);

/**
 * The spells that raise a corpse, by dnd5e identifier (PHB 2024, "summon" activities):
 *  - *Animate Dead*: Skeleton and Zombie profiles, 10 ft, Small or Medium humanoid;
 *  - *Finger of Death*: « Relever un zombi » activity, range "any" (the spell killed the target), a humanoid of
 *    any size.
 * `rangeFt` null: no range limit.
 */
export const RAISING_SPELLS = Object.freeze({
  "animate-dead": Object.freeze({ kinds: Object.freeze(["skeleton", "zombie"]), rangeFt: SPELL_RANGE_FT, sizes: RAISABLE_SIZES }),
  "finger-of-death": Object.freeze({ kinds: Object.freeze(["zombie"]), rangeFt: null, sizes: null })
});

/**
 * Can this corpse be raised? A Small or Medium humanoid (Animate Dead, and the GM's button); by
 * `spell`, that spell's rules.
 */
export function canAnimate({ type, size }, spell=null) {
  const sizes = spell ? (RAISING_SPELLS[spell]?.sizes ?? null) : RAISABLE_SIZES;
  if ( spell && !RAISING_SPELLS[spell] ) return false;
  return (type === "humanoid") && (!sizes || sizes.has(size));
}

/**
 * The undead a spell raises, according to the summon profile chosen by the player (dnd5e window): a spell with a single
 * undead gives it; otherwise the profile is read from the actor it designates (`…phbmobSkeleton00`, whatever the language),
 * then from its name. null: none.
 * @param {string} spell                                  dnd5e identifier of the spell.
 * @param {{uuid?: string, name?: string}|null} profile
 */
export function undeadKindOf(spell, profile) {
  const kinds = RAISING_SPELLS[spell]?.kinds;
  if ( !kinds ) return null;
  if ( kinds.length === 1 ) return kinds[0];
  for ( const text of [profile?.uuid, profile?.name] ) {
    const found = kinds.find(kind => new RegExp(kind, "i").test(String(text ?? "")));
    if ( found ) return found;
  }
  return null;
}

/** Moved to core/units.mjs (0.15.3); re-exported for existing callers. */
export { METRIC_UNITS, feetToSceneUnits } from "./units.mjs";
