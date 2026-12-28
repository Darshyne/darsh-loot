/**
 * TRP-172: a trap set off by hand by a GM (« Set off »). No window: who it strikes is read from the trap, and only a trap that hits
 * « whoever sets it off » asks the GM to point at that creature. Pure.
 */

/**
 * The favour the GM gives the trap's attack roll, by the keys dnd5e's own rolls use: Alt + click Advantage, Ctrl + click (or Cmd)
 * Disadvantage; both, or neither: none.
 * @param {{ altKey?: boolean, ctrlKey?: boolean, metaKey?: boolean }|null} event
 * @returns {"advantage"|"disadvantage"|null}
 */
export function favourOf(event) {
  const alt = event?.altKey === true, ctrl = (event?.ctrlKey === true) || (event?.metaKey === true);
  if ( alt === ctrl ) return null;
  return alt ? "advantage" : "disadvantage";
}

/**
 * Must the GM say which creature it strikes? Not a hazard (whoever is inside), nor a trap with a zone, with its attack's own area, or
 * that hits the creatures around its object: those say it themselves.
 * @param {{ hazard: boolean, zone: boolean, area: boolean, around: boolean }} trap
 */
export const asksWho = ({ hazard, zone, area, around }) => !hazard && !zone && !area && !around;

/** The activities that act on creatures alone: with nobody to strike, their card would only show a roll for no one. */
const ON_CREATURES = new Set(["attack", "check", "damage", "heal", "save"]);

/**
 * TRP-197: a trap that goes off on nobody. Is its activity still played, beside the line that says nobody is hit? Set off by a creature
 * or a mechanism, one that can do something without a target (a summoning, a spell, an alarm) is; by the GM's hand, never (TRP-172).
 */
export const playsOnNobody = (activityType, gm) => !gm && !ON_CREATURES.has(activityType);

/**
 * The mode each target carries for the engine, so that the trap's attack roll gets this favour: a target's mode is that of its own
 * roll, and the engine inverts it on the attack made against it. A save is asked with no favour: the keys are the attack's.
 * @returns {Record<string, "advantage"|"disadvantage">}  target UUID → mode
 */
export function targetModes(favour, activityType, uuids) {
  if ( !favour || (activityType !== "attack") ) return {};
  const mode = (favour === "advantage") ? "disadvantage" : "advantage";
  return Object.fromEntries(uuids.map(uuid => [uuid, mode]));
}
