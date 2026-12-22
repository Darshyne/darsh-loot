/**
 * OBJ-54, TRP-119: what Loot has under a token or a door the user right-clicks — a chest, a pile, a trap, a lever — each a portrait of the
 * Core's menu (hook `pointTargets`, its spec MNU-130 to MNU-133), with the entries it has in the menu of its square. So a character
 * standing on a chest opens it.
 *
 * The owner's rule: « un loot masqué aux joueurs (hors jeu) ne peut pas être vu avec cette méthode ». A portrait is an existence: for a
 * player, nothing is pushed for a thing out of play, to be found, or out of their sight, nor for a trap not spotted. Not declared
 * either: what has its own portrait already — a trapped door, a corpse, a merchant, a trap token. A trapped chest is one portrait.
 * Asked several times per right-click: nothing here but reading.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { route } from "./router.mjs";
import { POINT_TARGETS_HOOK } from "../adapter/engine.mjs";
import { containerSource } from "../adapter/sources.mjs";
import { sceneContainers } from "../adapter/container-behavior.mjs";
import { behaviorConcealed } from "../adapter/hidden.mjs";
import { clickTrapsOn, anyKnown } from "../adapter/trapped.mjs";
import { trapsUnder, elementUnder } from "../adapter/trap-place.mjs";
import { pointSeen, regionFloor } from "../adapter/sight.mjs";
import { trapPlacesAt, disarmEntry } from "./trap-ground-menu.mjs";
import { trapChestEntries } from "./place-menu.mjs";
import { gmTrapEntries } from "./traps.mjs";
import { mechanismsOn, actuatedName } from "./mechanisms.mjs";
import { containerEntries, mechanismEntries } from "./thing-entries.mjs";

/** The frame on the map: the box of a region, a tile or a token, in scene pixels. */
function boundsOf(place) {
  const b = (place?.documentName === "Region") ? place.bounds : place?.object?.bounds;
  return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : undefined;
}

/** The image of a chest or a pile: its tile's, when this user sees that tile. */
function tileImage(region) {
  const flags = region.flags?.[MODULE_ID];
  const tile = region.parent?.tiles.get(flags?.pile?.tile ?? flags?.tile ?? "");
  return (tile && (game.user.isGM || !tile.hidden)) ? (tile.texture?.src || undefined) : undefined;
}

/** The chests and piles there, as the cursor finds them: `sceneContainers` leaves out for a player what is out of play or to be found. */
function chestTargets(token, point) {
  return sceneContainers(canvas.scene)
    .filter(b => b.region?.viewed && b.region.polygonTree.testPoint(point) && pointSeen(point, regionFloor(b.region)))
    .map(b => ({ id: b.uuid, name: containerSource(b).name || loc("Window.Container"), img: tileImage(b.region), icon: "fa-solid fa-box", bounds: boundsOf(b.region),
      entries: () => [...containerEntries(b, token), ...trapChestEntries(b)] }));
}

/** The traps there: the spotted ones this user sees, every one for the GM. */
function trapTargets(token, point, chests) {
  const found = new Map();
  for ( const { h, place } of trapPlacesAt(point) ) if ( !found.has(h.uuid) ) found.set(h.uuid, { h, place, known: true });
  if ( game.user.isGM ) for ( const h of trapsUnder(point) ) {
    if ( !found.has(h.uuid) ) found.set(h.uuid, { h, place: [h.triggerRegion, h.source?.doc, h.effectRegion].find(p => elementUnder(p, point)) });
  }
  const out = [];
  for ( const { h, place, known } of found.values() ) {
    if ( chests.has(h.uuid) || (h.token?.object?.visible && elementUnder(h.token, point)) ) continue;   // its chest's portrait, its token's
    // The trap of a lever is that lever: one portrait, both sets of entries.
    const lever = clickTrapsOn(h.triggerRegion).some(t => t.uuid === h.uuid) ? h.triggerRegion : null;
    // A trap's own name tells what it does: only the GM reads it.
    out.push({ lever, id: `${h.uuid}#trap`, name: (game.user.isGM && h.name) || loc("PointTargets.Trap"), icon: "fa-solid fa-burst", bounds: boundsOf(place),
      entries: () => [...((known && token) ? [disarmEntry(h, token)] : []), ...(lever ? mechanismEntries(lever, token, point) : []), ...gmTrapEntries(h)] });
  }
  return out;
}

/** The levers and mechanisms there. For a player, a region that only holds a trap not spotted yet is not one. */
function leverTargets(token, point, done) {
  const shown = region => game.user.isGM || mechanismsOn(region, "click").some(b => !behaviorConcealed(b)) || clickTrapsOn(region).some(anyKnown);
  return canvas.scene.regions.filter(r => !done.has(r) && r.viewed && r.polygonTree.testPoint(point) && shown(r) && mechanismEntries(r, token, point).length)
    .map(r => ({ id: `${r.uuid}#lever`, name: actuatedName(r), icon: "fa-solid fa-hand", bounds: boundsOf(r), entries: () => mechanismEntries(r, token, point) }));
}

/** `pointTargets`: with no token in hand, a player has nothing to do anything with. */
export function onPointTargets(targets, { token, point }={}) {
  if ( !point || !canvas.scene || (!token && !game.user.isGM) ) return;
  const chests = chestTargets(token, point);
  const traps = trapTargets(token, point, new Set(chests.map(c => c.id)));
  targets.push(...chests, ...traps.map(({ lever, ...target }) => target), ...leverTargets(token, point, new Set(traps.map(t => t.lever))));
}

export function registerPointTargets() {
  route(POINT_TARGETS_HOOK, "menu: portraits of what lies under a token", onPointTargets);
}
