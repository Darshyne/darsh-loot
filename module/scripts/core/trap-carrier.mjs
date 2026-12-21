/**
 * Lot 3c review: a new trap put on a container or a door (`createTrap({ carrier })`), pure. The new trap is born as any new trap is:
 * armed, hidden (trigger and origin to discover), locked, with a clean state — not the leftovers of an earlier trap on that object
 * (disarmed, found, gone off). An object whose trap is still live keeps it: the creation is refused, nothing is overwritten.
 */

/**
 * Is the object's present trap still live — switched on, not disarmed, and not spent for good (gone off with no rearm)?
 * @param {object|null|undefined} trap   `system.trap` of a container, `flags.darsh-loot.trap` of a door.
 */
export function carrierTrapLive(trap) {
  if ( trap?.enabled !== true || trap.disarmed === true ) return false;
  return !((trap.armed === false) && ((trap.rearm ?? "never") === "never"));
}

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
    source: { uuid: null, hidden: { enabled: true, found: false } }
  };
}

/** The marks of an earlier trap's failed searches, cleared with it (flag keys of this module). */
export const CARRIER_TRAP_MARKS = Object.freeze(["trapTried", "sourceTried"]);
