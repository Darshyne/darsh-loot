/**
 * Lot 3c review: a new trap put on a container or a door (`createTrap({ carrier })`), pure. The new trap is born as any new trap is:
 * armed, hidden (trigger and origin to discover), locked, with a clean state — not the leftovers of an earlier trap on that object
 * (disarmed, found, gone off). An object carries one trap at most (TRP-110): it has room for one, a second would overwrite the first.
 */

/**
 * Does the object already carry a trap, whatever its state — armed, gone off, disarmed, out of play (TRP-110)? The same reading as
 * `trapHandle` (adapter/trapped.mjs), so an object that shows a trap's entries is never offered a new one.
 * @param {object|null|undefined} trap   `system.trap` of a container, `flags.darsh-loot.trap` of a door.
 */
export const carriesTrap = trap => trap?.enabled === true;

/**
 * Why this object takes no new trap: it carries one already (TRP-110), or it is a ground pile (OBJ-07, OBJ-50: a pile has neither
 * lock nor trap; one trapped in an older world keeps its trap, OBJ-08). Null: it takes one.
 * @param {{ trap?: object|null, pile?: boolean }} object
 * @returns {"trapped"|"pile"|null}
 */
export const newTrapRefusal = ({ trap=null, pile=false }={}) => (carriesTrap(trap) ? "trapped" : (pile ? "pile" : null));

/**
 * The trap fields a new trap on a container or door writes, nested (the caller flattens them under its prefix). No effect area: it
 * hits only whoever opens it (TRP-07). Its origin is the object itself.
 * @param {string|null} actor   The trap actor's UUID.
 */
export function carrierTrapFields(actor) {
  return {
    enabled: true, actor: actor ?? null, effectRegion: null,
    armed: true, disarmed: false, triggeredAt: null, linked: true,
    hidden: { enabled: true, found: false },
    source: { uuid: null, likeTrigger: true, hidden: { enabled: true, found: false } }
  };
}

/** The marks of an earlier trap, cleared with it (flag keys of this module): failed searches, « out of play, no trap chosen » (TRP-111). */
export const CARRIER_TRAP_MARKS = Object.freeze(["trapTried", "sourceTried", "noTrapOut"]);
