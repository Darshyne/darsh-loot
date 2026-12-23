/**
 * Ouvrir une source de butin (cadavre ou conteneur) et tenir les fenêtres ouvertes à jour.
 */
import { route } from "./router.mjs";
import { requestTake } from "./take.mjs";
import { requestShareCoins } from "./share.mjs";
import { acceptsDeposit, depositDropped } from "./deposit.mjs";
import { ensureRolled } from "./treasure.mjs";
import { passHold } from "./end-loot.mjs";
import { ensureContainer, requestUnlock } from "./containers.mjs";
import { trapGate, requestSpring } from "./traps.mjs";
import { requestSteal, preparePocket } from "./theft.mjs";
import { actingToken } from "../adapter/dnd5e.mjs";
import { LootWindow } from "../apps/loot-window.mjs";
import { StealWindow } from "../apps/steal-window.mjs";
import { NpcStealWindow } from "../apps/npc-steal-window.mjs";
import { ShopWindow } from "../apps/shop-window.mjs";
import { SHOP_ACTIONS } from "./shop.mjs";
import { canApproach, approachSource } from "./approach.mjs";
import { sceneSetting, loc } from "../shared.mjs";
import { playForAll, SOUNDS, tellStaysClosed } from "./feedback.mjs";
import { containerSounds } from "../adapter/container-behavior.mjs";
import { freeSource, freeLooter } from "../adapter/free-mode.mjs";
import { sceneOfSource } from "../adapter/party.mjs";
import { closeLidHere } from "./trap-lid.mjs";
import { gmOpensAnyway } from "./trap-release.mjs";
import { requestFreeSpring, freeTrapGate } from "./free-trap.mjs";
import { onForced } from "./force.mjs";

/**
 * 2026-12-23: the containers this client only looked at — shown, not opened —, by uuid. The first thing a character really does with
 * one opens it (its trap, its sound): a gesture within reach, or one forced from afar (« do it anyway »).
 */
const unopened = new Map();

/**
 * A player who only looks at this source: no character in hand, or one out of reach (the window's own « too far »,
 * apps/loot-window.mjs). The GM opens from anywhere; free mode has no reach.
 */
const fromAfar = (source, looter) => !game.user.isGM && !freeSource(source, game.user)
  && (!looter?.parent || (source.distance(looter) > sceneSetting("reach", looter.parent)));

/**
 * Before a gesture on a container only looked at so far: open it. False: it stays closed (its trap went off, or the player gave up).
 * Still too far: the gesture goes to the GM client as it is, which refuses it — and `openIfForced` opens the chest if the player
 * overrides that refusal.
 */
async function opened(source, looter) {
  if ( !unopened.has(source.doc?.uuid) || fromAfar(source, looter) ) return true;
  return prepareLoot(source, looter);
}
const acting = run => async (source, looter, ...rest) => ((await opened(source, looter)) ? run(source, looter, ...rest) : null);

/**
 * « Do it anyway » on a container only looked at so far (runtime/force.mjs; sharing the coins and a deposit may be forced from afar):
 * the gesture goes through, so the chest is opened first, by the character the request names. False: it stays closed, nothing is done.
 */
async function openIfForced(payload) {
  const source = unopened.get(payload?.source?.uuid);
  const looter = source ? fromUuidSync(payload.looter, { strict: false }) : null;
  return !looter || prepareLoot(source, looter);
}

const HANDLERS = { onTake: acting(requestTake), onUnlock: requestUnlock, onShareCoins: acting(requestShareCoins),
  canDeposit: source => acceptsDeposit(source), onDeposit: acting(depositDropped) };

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
 * What happens when a corpse or a container is opened, before anything is shown or taken: the treasure is rolled (once), a
 * trapped chest goes off or asks first, the chest gets its contents, and it is heard. Returns false when the player gave up
 * (a spotted trap). Lot 1: also the first step of a gesture made from the menu, without the window (« Share the coins »).
 * `look` (2026-12-23): a container looked at from afar is not opened — it gets its contents to show, and nothing else happens.
 */
export async function prepareLoot(source, looter, { look=false }={}) {
  if ( source.kind === "corpse" ) {
    // Lot 3: a corpse held for the end-of-combat loot — the player is told the GM is preparing it, and may force.
    if ( !(await passHold(source.doc)) ) return false;
    await ensureRolled(source.doc);
    playForAll(SOUNDS.rummage, 0.6);   // 2026-10-28 : la fouille d'un cadavre s'entend
  }
  else if ( look ) {
    await ensureContainer(source.doc);
    if ( !source.locked() ) unopened.set(source.doc.uuid, source);   // locked: its trap waits for the lock to give, as within reach
  }
  else {
    // 0.16.0 : un coffre piégé part quand on l'ouvre (s'il n'est pas verrouillé : sinon, quand la serrure cède). Repéré, le joueur
    // choisit d'abord : désamorcer, ouvrir quand même, renoncer.
    if ( looter && !source.locked() ) {
      // Lot 6 (TRP-58): in free mode the GM decides who opened; a character with no token cannot disarm from here.
      const free = !game.user.isGM && freeSource(source, game.user);
      const gate = game.user.isGM || ((looter instanceof Actor) ? freeTrapGate(source.doc, ["open"]) : trapGate(source.doc, looter, ["open"]));
      if ( !(await gate) ) return false;
      const trap = await (free ? requestFreeSpring(source.doc) : requestSpring(source.doc, looter, "open"));
      const anyway = game.user.isGM && !trap?.fired && trap?.playing && (await gmOpensAnyway(source));
      if ( !anyway && (trap?.fired || trap?.playing) ) { tellStaysClosed(source.name, trap); return false; }   // TRP-113
    }
    await ensureContainer(source.doc);
    // 2026-10-28 : le coffre s'ouvre avec le son choisi dans sa configuration (ceux des portes) ; verrouillé, la serrure parle à sa place.
    if ( !source.locked() ) playForAll(containerSounds(source.doc)?.open);
    unopened.delete(source.doc.uuid);
  }
  return true;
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
