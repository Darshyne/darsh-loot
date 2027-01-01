/**
 * The traps of a square in the Core's right-click menu (`groundMenu`), with a token in hand: « Disarm the trap » for the character when
 * the trap is spotted and seen, and the GM's own entries of every trap with an element there. Moved out of runtime/pointer.mjs (lot 5,
 * review 8) with `trapPlaceAt`, which the search click reads too.
 */
import { sceneSetting, loc } from "../shared.mjs";
import { trapSource } from "../adapter/sources.mjs";
import { disarmPlaces, isTokenTrap, placeDistance } from "../adapter/trapped.mjs";
import { trapsUnder } from "../adapter/trap-place.mjs";
import { pointSeen } from "../adapter/sight.mjs";
import { tokenHolds, regionUnder } from "../adapter/under.mjs";
import { knownTrapPlaces, requestDisarm, gmTrapEntries } from "./traps.mjs";
import { canApproach, approachSource } from "./approach.mjs";
import { trapMenuEntry } from "../core/trap-menu-entry.mjs";

/** Is this spotted place (a region of the viewed level, or a visible tile or token) under this point, and seen? A token: by its shape. */
function placeUnder({ place }, point) {
  if ( place.documentName === "Region" ) return regionUnder(place, point);
  const object = place.object;
  if ( !object?.visible || !pointSeen(point, place.elevation ?? 0) ) return false;
  return (place.documentName === "Token") ? tokenHolds(object, point) : object.bounds.contains(point.x, point.y);
}

/** The spotted place of a trap under this point, or null. */
export const trapPlaceAt = point => knownTrapPlaces(canvas.scene).find(entry => placeUnder(entry, point)) ?? null;

/** Every spotted place of a trap under this point. */
export const trapPlacesAt = point => knownTrapPlaces(canvas.scene).filter(entry => placeUnder(entry, point));

/** Where the character goes to disarm: the nearest place of a trap token (TRP-149), the usual one for another trap. */
function disarmPlace(h, looter) {
  if ( !isTokenTrap(h) ) return h.token ?? h.source.doc ?? h.triggerRegion;
  return disarmPlaces(h).sort((a, b) => placeDistance(looter, a) - placeDistance(looter, b))[0];
}

/** « Disarm the trap »: the character walks there first when out of reach (Core), then the thieves' tools check. */
export function disarmEntry(h, looter) {
  return trapMenuEntry({ icon: "fa-solid fa-screwdriver-wrench", label: loc("TrappedTrap.Disarm"), run: async () => {
    const source = trapSource(h.doc, disarmPlace(h, looter), h);
    if ( canApproach() && (source.distance(looter) > sceneSetting("reach", looter.parent)) && !(await approachSource(source, looter)) ) return;
    await requestDisarm(h, looter);
  } });
}

/**
 * TRP-160: a left click on a spotted trap token opens the menu of its square, where « Disarm the trap » is chosen — a failure can set it
 * off. The Core opens that menu on a right-click alone (its API opens a token's, which would treat the trap as a creature): it is
 * given one, where the left click was.
 */
export function openSquareMenu({ clientX, clientY }) {
  const view = canvas.app.view;
  for ( const [type, buttons] of [["pointerdown", 2], ["pointerup", 0]] ) {
    view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX, clientY, button: 2, buttons,
      pointerId: 1, pointerType: "mouse", isPrimary: true, view: window }));
  }
}

/** A square's traps: spotted and seen for a player; every one for the GM (token, trigger, origin, effect area). */
export function trapGroundEntries(entries, token, point) {
  const looter = token.document ?? token;
  const done = new Set();
  const known = trapPlaceAt(point);
  if ( known && !known.h.trap.disarmed ) {
    done.add(known.h.uuid);
    entries.push(disarmEntry(known.h, looter));
    entries.push(...gmTrapEntries(known.h));
  }
  if ( !game.user.isGM ) return;
  // Lot 5b: the traps with an element under the point, on the viewed level (adapter/trap-place.mjs, shared with runtime/place-menu.mjs).
  for ( const h of trapsUnder(point) ) {
    if ( done.has(h.uuid) ) continue;
    done.add(h.uuid);
    entries.push(...gmTrapEntries(h));
  }
}
