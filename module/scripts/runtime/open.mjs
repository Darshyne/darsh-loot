/**
 * Ouvrir une source de butin (cadavre ou conteneur) et tenir les fenêtres ouvertes à jour.
 */
import { route } from "./router.mjs";
import { requestTake } from "./take.mjs";
import { requestShareCoins } from "./share.mjs";
import { acceptsDeposit, depositDropped } from "./deposit.mjs";
import { requestUnlock } from "./containers.mjs";
import { prepareLoot, openFirst, openIfForced, fromAfar } from "./opening.mjs";
import { requestSteal, preparePocket } from "./theft.mjs";
import { actingToken } from "../adapter/dnd5e.mjs";
import { LootWindow } from "../apps/loot-window.mjs";
import { StealWindow } from "../apps/steal-window.mjs";
import { NpcStealWindow } from "../apps/npc-steal-window.mjs";
import { ShopWindow } from "../apps/shop-window.mjs";
import { SHOP_ACTIONS } from "./shop.mjs";
import { canApproach, approachSource } from "./approach.mjs";
import { sceneSetting, loc } from "../shared.mjs";
import { freeSource, freeLooter } from "../adapter/free-mode.mjs";
import { sceneOfSource } from "../adapter/party.mjs";
import { closeLidHere } from "./trap-lid.mjs";
import { onForced } from "./force.mjs";

/**
 * A take and sharing the coins are made by the window's character: the chest is opened first (runtime/opening.mjs). A deposit opens
 * it itself, once it knows who deposits (runtime/deposit.mjs).
 */
const acting = run => async (source, looter, ...rest) => ((await openFirst(source, looter)) ? run(source, looter, ...rest) : null);

const HANDLERS = { onTake: acting(requestTake), onUnlock: requestUnlock, onShareCoins: acting(requestShareCoins),
  canDeposit: source => acceptsDeposit(source), onDeposit: depositDropped };

/**
 * Ouvre la fenêtre d'une source pour le token qui agit : fouille (cadavre, conteneur, après le tirage la première fois),
 * vol à la tire (poches d'un PNJ vivant) ou boutique (marchand).
 */
export async function openSource(source, looter=actingToken()) {
  if ( !source?.exists() ) {
    // Un marchand mort ou à 0 PV : le dire au lieu de ne rien faire (Discord, 2026-11-19).
    if ( (source?.kind === "merchant") && source.actor ) ui.notifications.warn(loc("Shop.NotAlive", { name: source.name }));
    return null;
  }
  // Lot 6 (OBJ-40, OBJ-43): in free mode the window is the assigned character's (its token on the scene, else itself).
  if ( !game.user.isGM && freeSource(source, game.user) ) {
    looter = freeLooter(sceneOfSource(source), game.user);
    if ( !looter ) { ui.notifications.warn(loc("FreeMode.NoCharacter")); return null; }
  }
  if ( source.kind === "pocket" ) {
    await preparePocket(source);
    return StealWindow.show(source, looter, requestSteal);
  }
  if ( source.kind === "merchant" ) return ShopWindow.show(source, looter, SHOP_ACTIONS);
  const look = (source.kind === "container") && fromAfar(source, looter);
  if ( !(await prepareLoot(source, looter, { look })) ) return null;
  return LootWindow.show(source, looter, HANDLERS);
}

/**
 * Y aller, puis ouvrir (menu « Commercer », §3.7) : hors de portée, le personnage marche d'abord par le chemin du moteur
 * (§3.9) ; la fenêtre s'ouvre de toute façon — elle dit « trop loin » s'il n'a pas pu arriver.
 */
export async function visitSource(source, looter=actingToken()) {
  const free = !game.user.isGM && freeSource(source, game.user);   // lot 6: no walk in free mode
  if ( looter && !free && canApproach() && (source.distance(looter) > sceneSetting("reach", looter.parent)) ) await approachSource(source, looter);
  return openSource(source, looter);
}

/* ---- fenêtres ouvertes ---- */

const openWindows = () => [...LootWindow.open.values(), ...StealWindow.open.values(), ...NpcStealWindow.open.values(), ...ShopWindow.open.values()];
const looterOf = app => app.looter ?? app.thief;
/** Le personnage d'une fenêtre : celui de son token, ou l'acteur lui-même (boutique sans token, §3.7). */
const looterActor = app => { const l = looterOf(app); return (l instanceof Actor) ? l : (l?.actor ?? null); };

function refreshForActor(actor) {
  for ( const app of openWindows() ) {
    if ( (app.source.actor === actor) || (looterActor(app) === actor) ) app.refresh();
  }
}

function refreshForDoc(doc) {
  for ( const app of openWindows() ) {
    if ( (app.source.doc === doc) || (looterOf(app) === doc) ) app.refresh();
  }
}

export function registerWindows() {
  onForced(openIfForced);
  for ( const hook of ["createItem", "updateItem", "deleteItem"] ) {
    route(hook, "search windows", item => { if ( item.parent ) refreshForActor(item.parent); });
  }
  route("updateActor", "search windows", actor => refreshForActor(actor));
  // L'état « mort » posé ou retiré (un soin, une résurrection) : fermer la fenêtre.
  for ( const hook of ["createActiveEffect", "deleteActiveEffect"] ) {
    route(hook, "search windows", effect => { if ( effect.parent instanceof Actor ) refreshForActor(effect.parent); });
  }
  route("updateToken", "search windows", doc => refreshForDoc(doc));
  route("deleteToken", "search windows", doc => refreshForDoc(doc));
  route("updateRegionBehavior", "search windows", (doc, changes, options) => {
    // TRP-113: unlocked, but its trap went off — the lid stays closed (runtime/trap-lid.mjs closes it when the trap goes off).
    if ( options?.dloTrapSprung ) closeLidHere(doc.uuid);
    refreshForDoc(doc);
  });
  route("deleteRegionBehavior", "search windows", doc => refreshForDoc(doc));
  // Une région supprimée (un tas vidé) ne tire que son propre hook : fermer les fenêtres de ses conteneurs.
  route("deleteRegion", "search windows", region => {
    for ( const app of openWindows() ) if ( app.source.doc?.parent === region ) app.refresh();
  });
  // Un combat qui commence ferme la porte au vol à la tire.
  for ( const hook of ["updateCombat", "deleteCombat"] ) {
    route(hook, "pickpocket windows", () => { for ( const app of [...StealWindow.open.values(), ...NpcStealWindow.open.values()] ) app.refresh(); });
  }
}
