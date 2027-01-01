/**
 * TRP-116: may the GM open what this trap launches from the trap window, and which dnd5e sheet that is. A premium trap is not edited
 * from there, neither in its compendium nor through its world copy, which every trap that names it shares (TRP-112). A duplicate the GM
 * made of that copy is theirs to change (TRP-168).
 */
import { MODULE_ID } from "../shared.mjs";
import { isTrapCreatureType } from "../core/traps.mjs";
import { isDuplicate } from "../core/simple-trap-model.mjs";
import { isPremium, packageOf, sourcesOf } from "../core/trap-export-link.mjs";

const fromPremium = uuids => uuids.some(uuid => { const id = packageOf(uuid); return !!id && isPremium(id); });

/** Does this actor come from a premium module's trap? */
const premiumTrap = actor => isTrapCreatureType(actor.system?.details?.type) && fromPremium(sourcesOf(actor));

/** Is the text of this actor a premium module's: one in its compendium, or any copy of it? */
export const premiumText = actor => fromPremium([actor.uuid, ...sourcesOf(actor)]);

/**
 * Why this trap actor is not edited from the window.
 * @param {Actor} actor
 * @returns {"compendium"|"copy"|null}  null: it may be
 */
export function lockedTrapActor(actor) {
  if ( actor.pack ) return "compendium";
  if ( isDuplicate(actor) ) return null;
  return ((actor.getFlag(MODULE_ID, "trapCopy") === true) || premiumTrap(actor)) ? "copy" : null;
}

/** The sheet of what the trap launches: the chosen activity's, or the whole actor's when the choice is automatic (or gone). */
export function trapSheetOf(actor, activityId) {
  const activity = activityId ? actor.items.contents.map(i => i.system.activities?.get(activityId)).find(Boolean) : null;
  return activity?.sheet ?? actor.sheet;
}
