/**
 * The trap token (spec section 12, TRP-142 to TRP-149): a trap dropped on the scene is one hidden token that carries everything. Pure.
 *
 * What tells such a token from a trap token of 0.17 is `effectOn` in its settings (`flags.darsh-loot.trap`):
 *  - `"opener"`: it hits whoever sets it off — the state of a dropped trap;
 *  - `"cells"`: it hits the creatures on the token's own squares;
 *  - `"attack"`: it strikes with the area its attack defines (core/trap-attack-area.mjs, TRP-157) — a dropped trap whose attack has one;
 *  - absent: a token of 0.17, whose own squares are its trigger and its effect area, with its former menu (TRP-154).
 * An effect area drawn or chosen (`effectRegion`) wins over the first three.
 */

/** What the effect of a trap token can be without a region of its own. */
export const EFFECT_CHOICES = Object.freeze(["opener", "cells", "attack"]);

/** The stored choice, or null for a trap token of 0.17 (or any other carrier). */
export const effectOnOf = raw => (EFFECT_CHOICES.includes(raw?.effectOn) ? raw.effectOn : null);

/**
 * The settings a dropped trap is born with (TRP-143): those of its actor's prototype token (DCs, rearm, sound…), in play, armed, never
 * found, and with no region or source of its own — a prototype may name those of another trap. A prototype that says « not hidden »
 * keeps saying so: its GM chose a trap in plain sight.
 * The zones the actor carries stay the actor's: the token has the regions laid from them (TRP-203).
 * @param {object|null|undefined} prototype  `prototypeToken.flags.darsh-loot.trap`
 */
export function bornTrap(prototype) {
  const raw = structuredClone(prototype ?? {});
  return {
    ...raw, enabled: true, effectOn: effectOnOf(raw) ?? "opener", triggerRegion: null, effectRegion: null, zones: null, linked: true, masked: false,
    armed: true, disarmed: false, destroyed: false, triggeredAt: null, struck: null, ...(raw.soundCut ? { soundCut: false } : {}), direction: null,   // a direction is given on the scene (TRP-165)
    hidden: { ...(raw.hidden ?? {}), found: false },
    // One thing to find: the token is found with its trigger, wherever a drawn trigger stands (TRP-147, one single state).
    source: { ...(raw.source ?? {}), uuid: null, likeTrigger: true, hidden: { ...(raw.source?.hidden ?? {}), found: false } }
  };
}

/**
 * TRP-195: is this token being made from the data of a trap already placed (a paste, a duplicate)? Its data carry the mark every placed
 * trap wears. The same trap put back (a deletion undone, a cut pasted elsewhere: `keepId`; a restore, a conversion) is no copy.
 * @param {object} [own]      the module's flags in the data it is made from
 * @param {object} [options]  of the creation
 */
export const isTrapCopy = (own, options) => (own?.trapObject === true) && !options?.keepId && !options?.isUndo && !options?.dloTrapDelete;

/**
 * TRP-195: the settings of a pasted trap: a fresh trap with those of the original, its direction and its grouping included, and none of
 * its zones. A trap token of 0.17 stays one.
 */
export const copiedTrap = raw => ({ ...bornTrap(raw), effectOn: effectOnOf(raw), direction: raw?.direction ?? null, linked: raw?.linked !== false });

/** The setting that names the region of a part (« trigger » or « effect »). */
export const partField = part => ((part === "trigger") ? "triggerRegion" : "effectRegion");

/** How far a token turned, in degrees, between -180 (excluded) and 180; 0 when it did not. */
export function turnBy(before, after) {
  const angle = ((((Number(after) || 0) - (Number(before) || 0)) % 360) + 360) % 360;
  return (angle > 180) ? angle - 360 : angle;
}

/**
 * What a part of the trap token is now.
 * @param {"trigger"|"effect"} part
 * @param {string|null} effectOn
 * @param {boolean} zone  has it a region of its own?
 * @returns {"zone"|"cells"|"opener"|"attack"}
 */
export function partChoice(part, effectOn, zone) {
  if ( zone ) return "zone";
  return ((part === "effect") && effectOnOf({ effectOn })) || "cells";
}
