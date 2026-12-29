/**
 * Open a loot source (corpse or container) and keep the open windows up to date.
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
 * Opens a source's window for the acting token: search (corpse, container, after the roll the first time),
 * pickpocketing (a living NPC's pockets) or shop (merchant).
 */
export async function openSource(source, looter=actingToken()) {
  if ( !source?.exists() ) {
    // A dead merchant or at 0 HP: say so instead of doing nothing (Discord, 2026-11-19).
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
 * Go there, then open (« Commercer » menu, §3.7): out of reach, the character first walks along the engine's path
 * (§3.9); the window opens anyway — it says « trop loin » if they could not get there.
 */
export async function visitSource(source, looter=actingToken()) {
  const free = !game.user.isGM && freeSource(source, game.user);   // lot 6: no walk in free mode
  if ( looter && !free && canApproach() && (source.distance(looter) > sceneSetting("reach", looter.parent)) ) await approachSource(source, looter);
  return openSource(source, looter);
}

/* ---- open windows ---- */

const openWindows = () => [...LootWindow.open.values(), ...StealWindow.open.values(), ...NpcStealWindow.open.values(), ...ShopWindow.open.values()];
const looterOf = app => app.looter ?? app.thief;
/** A window's character: that of its token, or the actor itself (shop without a token, §3.7). */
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
  // The « mort » status set or removed (a heal, a resurrection): close the window.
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
  // A deleted region (an emptied pile) only fires its own hook: close its containers' windows.
  route("deleteRegion", "search windows", region => {
    for ( const app of openWindows() ) if ( app.source.doc?.parent === region ) app.refresh();
  });
  // A starting combat shuts the door on pickpocketing.
  for ( const hook of ["updateCombat", "deleteCombat"] ) {
    route(hook, "pickpocket windows", () => { for ( const app of [...StealWindow.open.values(), ...NpcStealWindow.open.values()] ) app.refresh(); });
  }
}
