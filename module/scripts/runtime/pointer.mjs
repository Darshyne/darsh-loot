/**
 * Mouse on the map (SPEC §3.1, §3.2, §3.12): cursor on hovering a corpse, a container or a "DAS · …" area,
 * click to search or to use the area.
 *
 * In combat the left click belongs to the Core (basic attack on a foe, moving on the ground — dnd5e-combat ui/pointer.mjs; SPEC §4),
 * except, since 0.25.0, on a corpse, a chest or a pile within reach when the world setting `combatLoot` lets them open
 * (core/combat-loot.mjs); out of reach a chest or a pile leaves the click to the Core (it moves the character), a corpse opens nothing
 * and still keeps the press from the Core's click attack. Listeners in the capture phase on the document, before the canvas, like the
 * Core. A token under the mouse comes before a region.
 *
 * What the cursor shows is what the click does (owner, 2026-12-23): the hover (`shownCursor`) and the press (`pressAt`) follow one rule.
 * A corpse or a merchant that shows our cursor is never the Core's to attack, even when this click does not open it (`clickToLoot` off:
 * searching stays on the right click, the owner again the same day; out of reach in combat). A chest or a pile that shows our cursor
 * is never the Core's to walk onto either (« Rien, comme un cadavre », the owner, same day) — except in combat and out of reach, where
 * the Core moves the character there since 0.25.0. What lies under a creature shows a cursor only when the click opens it (never
 * « too far ») — otherwise the click is that creature's, and always when that creature is a living enemy the Core's click attacks
 * (`sourceAt`).
 */
import { route, routeClaim } from "./router.mjs";
import { openSource, visitSource } from "./open.mjs";
import { setting, sceneSetting, loc } from "../shared.mjs";
import { searchableCorpse, actingToken, lootView } from "../adapter/dnd5e.mjs";
import { inHand, standing, tokenAt, underMouse } from "./pointer-tokens.mjs";
import { tokenHolds, regionUnder } from "../adapter/under.mjs";
import { mayHaveTreasure } from "../adapter/treasure.mjs";
import { corpseSource, containerSource, merchantSource, zoneSource, trapSource, leverSource } from "../adapter/sources.mjs";
import { requestDisarm, gmTrapEntries } from "./traps.mjs";
import { closedInCombat, containerEntries, mechanismEntries } from "./thing-entries.mjs";
import { trapHandle, disarmOffered, isTrapToken, isTokenTrap, clickTrapsOn } from "../adapter/trapped.mjs";
import { trapPlaceAt, disarmEntry, trapGroundEntries, openSquareMenu } from "./trap-ground-menu.mjs";
import { merchantToken } from "../adapter/shop.mjs";
import { canApproach, approachSource } from "./approach.mjs";
import { CLAIM_CLICK_HOOK, TOKEN_MENU_HOOK, GROUND_MENU_HOOK, TARGETING_HOOK, engineTargeting } from "../adapter/engine.mjs";
import { sceneContainers } from "../adapter/container-behavior.mjs";
import { sceneZones, MECHANISM_ZONE } from "../adapter/zone-behaviors.mjs";
import { activatesOn } from "../core/mechanisms.mjs";
import { throttleLatest } from "../core/pace.mjs";
import { runZone } from "./zones.mjs";
import { actuate } from "./mechanisms.mjs";
import { setHover } from "./highlight.mjs";
import { combatLootMode } from "../core/combat-loot.mjs";
import { freeHere } from "../adapter/free-mode.mjs";

const inCombat = () => game.combat?.started === true;
const onBoard = event => !!canvas.ready && (event.target === canvas.app?.view);
const plain = event => !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
/** The GM only opens a container from the token layer: the editing tools keep their clicks. */
const tokenLayer = () => canvas.activeLayer === canvas.tokens;
const LONG_PRESS_MS = 350;

/* ---- what is under the mouse (the tokens: runtime/pointer-tokens.mjs) ---- */

/** The source, marked when a creature stands on it: a living token there, over a corpse, a merchant or what lies on the ground. */
function marked(source, covered) {
  if ( source && covered ) source.covered = true;
  return source;
}

/**
 * The container under this point of the scene. Only the regions of the viewed level (V14: `viewed`,
 * client/documents/abstract/canvas-document.mjs:86); planar test, elevation counts in the reach.
 */
function containerAt(point) {
  return regionAt(sceneContainers(canvas.scene), point);
}

/** The "DAS · …" area under this point (SPEC §3.12), same rules as a container. */
function zoneAt(point) {
  // Step 13: a plate (mechanism that only goes off on entry) cannot be clicked.
  const zones = sceneZones(canvas.scene).filter(b => (b.type !== MECHANISM_ZONE) || activatesOn(b.system.activation, "click"));
  return regionAt(zones, point);
}

/**
 * Step 13 (issue darsh-loot#4): the region under this point that is a trap's click trigger (a lever, a booby-trapped button), without
 * « DAS · Mécanisme » (that one goes through `zoneAt`). For a player: only what they see, not a hidden region.
 */
function leverAt(point) {
  for ( const region of canvas.scene?.regions ?? [] ) {
    if ( (region.hidden && !game.user.isGM) || !regionUnder(region, point) ) continue;
    if ( clickTrapsOn(region).length ) return region;
  }
  return null;
}

/** The GM without a selected token keeps their editing click on a lever or a mechanism (nothing goes off while preparing the map). */
const gmPreparing = () => game.user.isGM && !gmToken();

function regionAt(behaviors, point) {
  for ( const behavior of behaviors ) {
    // 0.17.0: a player does not find a chest through the fog, a wall or a roof (adapter/sight.mjs).
    if ( regionUnder(behavior.region, point) ) return behavior;
  }
  return null;
}

/**
 * What this token offers to a left click: a corpse that has a cursor (something to take, the right to search), a merchant's shop for a
 * plain click (§3.7) while it has one (closed in a combat); null for anything else — a dead creature with nothing to take, a
 * merchant whose shop is closed, a creature one does not control: the next one below is read.
 */
function tokenSource(event, doc) {
  const source = searchableCorpse(doc) ? corpseSource(doc) : ((plain(event) && merchantToken(doc)) ? merchantSource(doc) : null);
  return cursorFor(source) ? source : null;
}

/**
 * The source under the mouse. Pickpocketing is no longer a mouse gesture (« Voler » in the context menu, SPEC §3.3).
 * Nothing when a living enemy that the Core's click attacks is struck there (`underMouse`): the click and the cursor are its own.
 * Otherwise the pile is read from the top, the order of the menu's portraits (owner, 2026-12-23): the first token with something to
 * offer, the next below when the top one has nothing (an empty corpse on a corpse to search, on a chest), then what lies on the ground.
 */
function sourceAt(event, { point, tokens, own, enemy }=underMouse(event)) {
  if ( enemy ) return null;
  // 0.14.2 (session feedback): for the GM, the left click on a token stays the core's — selection, HUD. Searching a body:
  // « Fouiller le corps » on right-click (the engine's menu). OBJ-52: one's own token keeps its click, a chest or a corpse under it too.
  if ( own ) return null;
  for ( const t of tokens ) {
    const source = tokenSource(event, t.document);
    if ( source ) return marked(source, tokens.some(other => (other !== t) && standing(other)));
  }
  // A token one does not control lets the container underneath show (an undead standing on the belongings it just
  // dropped, §3.4).
  if ( !tokenLayer() ) return null;
  const ground = groundSourceAt(point), covered = tokens.some(standing);
  // TRP-160: a trap token never takes the click of the creature standing on it; its menu is the right-click's.
  if ( covered && (ground?.kind === "trap") && isTokenTrap(trapHandle(ground.doc)) ) return null;
  return marked(ground, covered);
}

/** What lies on the ground under this point: a container, a zone, a lever, a spotted trap. */
function groundSourceAt(point) {
  const behavior = containerAt(point);
  if ( behavior ) return containerSource(behavior);
  const zone = zoneAt(point);
  if ( zone && !((zone.type === MECHANISM_ZONE) && gmPreparing()) ) return zoneSource(zone);
  const lever = leverAt(point);
  if ( lever && !gmPreparing() ) return leverSource(lever);
  // A spotted trap is disarmed with a click (SPEC §3.12): its trigger, or (0.17.0) its source.
  const trap = trapPlaceAt(point);
  return trap ? trapSource(trap.h.doc, trap.place, trap.h) : null;
}

/* ---- curseur ---- */

function setCursor(kind) {
  if ( (document.body.dataset.darshLootCursor ?? null) === kind ) return;
  if ( kind ) document.body.dataset.darshLootCursor = kind;
  else delete document.body.dataset.darshLootCursor;
}

/**
 * A source's cursor: "loot" within reach, "locked" locked, "shop" a merchant, "far" too far; nothing if it is empty and
 * has nothing left to roll, in combat, or without the right to search.
 */
function cursorFor(source) {
  // The engine's targeting comes before searching (§3.4, 2026-10-09): *Animate Dead* targets the corpse one would search.
  if ( !source || closedInCombat(source.kind) || engineTargeting() ) return null;
  const actor = source.actor;
  if ( source.kind === "zone" ) return zoneCursor(source);
  if ( source.kind === "trap" ) return trapCursor(source);
  if ( source.kind === "lever" ) return zoneCursor({ ...source, doc: { system: { reach: true } } });
  if ( source.kind === "merchant" ) {
    if ( freeHere(source) ) return "shop";   // lot 6 (OBJ-40): free mode, no reach
    const me = actingToken();
    if ( me && (source.distance(me) <= sceneSetting("reach", me.parent)) ) return "shop";
    return tooFar(me);
  }
  if ( source.kind === "corpse" ) {
    if ( !game.user.isGM && (setting("whoLoots") === "gm") ) return null;
    if ( lootView(actor).empty && !(setting("autoTreasure") && mayHaveTreasure(actor)) ) return null;
  } else if ( source.doc.system.rolled && !source.locked() && actor && lootView(actor).empty ) return null;
  if ( !game.user.isGM && !freeHere(source) ) {
    const me = actingToken();
    if ( !me || (source.distance(me) > sceneSetting("reach", me.parent)) ) return tooFar(me);
  }
  // The GM has no reach limit; but with a selected token out of reach, they walk there like a player
  // (user decision 2026-09-30) — without a selection, they open from afar (preparation).
  else if ( game.user.isGM && gmToken() && canApproach() && (source.distance(gmToken()) > sceneSetting("reach", gmToken().parent)) ) {
    return "go";   // lot 6: GM only (a player in free mode reaches this branch too, and walks nowhere)
  }
  return source.locked() ? "locked" : "loot";
}

/**
 * The cursor of a "DAS · …" area: "use" within reach (or if the area requires no reach), "go" / "far" otherwise. The
 * GM has the same rules as for a container: no limit, unless they selected a token out of reach.
 */
function zoneCursor(source) {
  if ( !source.doc.system.reach ) return "use";
  if ( !game.user.isGM ) {
    const me = actingToken();
    return (me && (source.distance(me) <= sceneSetting("reach", me.parent))) ? "use" : tooFar(me);
  }
  if ( gmToken() && canApproach() && (source.distance(gmToken()) > sceneSetting("reach", gmToken().parent)) ) return "go";
  return "use";
}

/** The cursor of a spotted trap: "disarm" within reach, "go" / "far" otherwise (the GM: as for an area). */
function trapCursor(source) {
  const cursor = zoneCursor({ ...source, doc: { system: { reach: true } } });
  return (cursor === "use") ? "disarm" : cursor;
}

/**
 * 2026-10-28 (user request, like the engine's click-to-move and click-to-attack): per-device setting `clickToLoot` —
 * « jamais » (the default: right-click offers « Fouiller »), « à portée » (the click opens what is within reach, without walking) or
 * « y aller » (the click walks to within reach then opens). **Hover stays** in all cases (the cursor shows what can
 * be searched — user feedback); only the click follows the setting, otherwise it stays the core's (selection, dragging). Outside « y
 * aller », an object out of reach shows « trop loin » rather than « y aller ». The "DAS · …" areas (macro, scene, document) are always
 * clickable: that is their gesture. The GM without a selected token still opens from afar (preparation), even at « jamais ».
 */
function clickMode() {
  const mode = setting("clickToLoot");
  return ["off", "reach", "walk"].includes(mode) ? mode : "off";
}

/** The hover cursor of a source nothing stands on. */
function openCursor(source) {
  const cursor = cursorFor(source);
  if ( !cursor || ["zone", "lever"].includes(source.kind) ) return cursor;
  return ((cursor === "go") && (clickMode() !== "walk")) ? "far" : cursor;
}

/** The hover cursor. Under a creature, only what the click opens: otherwise the click, and so the cursor, are that creature's. */
export function shownCursor(source) {
  return source?.covered ? clickCursor(source) : openCursor(source);
}

/**
 * What the left click will do on this source: the hover cursor if the setting allows it, otherwise null (click left to the core).
 * 0.25.0: in combat, out of reach, the click is never ours (the Core moves the character to a chest) — never « too far » here.
 */
export function clickCursor(source) {
  const cursor = openCursor(source);
  if ( inCombat() && ["far", "go"].includes(cursor) ) return null;
  if ( source.covered && (cursor === "far") ) return null;   // under a creature, « too far » opens nothing: the click is that creature's
  if ( !cursor || ["zone", "lever"].includes(source.kind) ) return cursor;
  const mode = clickMode();
  if ( (mode === "walk") || (mode === "reach") ) return cursor;
  return ((game.user.isGM && !gmToken()) || freeHere(source)) ? cursor : null;   // lot 6: in free mode one click opens
}

/** The token the GM has selected (only one), or null. */
function gmToken() {
  const controlled = canvas.tokens?.controlled ?? [];
  return (controlled.length === 1) ? controlled[0].document : null;
}

/**
 * Out of reach: "go" if the character can walk there (engine, §3.9), "far" otherwise (no character,
 * or the engine does not expose its walk yet).
 */
function tooFar(me) {
  return (me && canApproach()) ? "go" : "far";
}

let lastMove = null;

/**
 * 2026-11-05 (user request): hovering a visible interactive element puts its region (or its token, its tile outline) in a
 * very light highlight (runtime/highlight.mjs), in addition to the cursor.
 */
function hoverPlace(source) {
  if ( !source ) return null;
  if ( source.place ) return source.place;
  const doc = source.doc;
  if ( doc?.documentName === "RegionBehavior" ) return doc.region;
  return (doc?.documentName === "Token") ? doc : null;
}

function showSource(source) {
  const cursor = shownCursor(source);
  // A trap out of reach has its own « too far » picture: the crossed bag is a chest's (owner, 2026-12-26).
  setCursor(((cursor === "far") && (source?.kind === "trap")) ? "disarm-far" : cursor);
  setHover(cursor ? hoverPlace(source) : null);
}

/**
 * In combat with `combatLoot` off, or while the Core is aiming, no source has a cursor (`cursorFor`): no need to look for what is under
 * the mouse (every token, region and trap of the scene) to do nothing with it.
 */
const idle = () => (inCombat() && (combatLootMode(setting("combatLoot")) === "off")) || engineTargeting();

/**
 * Lot 0 (audit of 2026-11-26, defect 22): looking for what is under the mouse walks every token, container, zone and spotted trap
 * of the scene, with collision tests — and ran at **every** mouse move event. It now runs at most every `SCAN_MS` (the latest
 * position always gets its scan, core/pace.mjs); leaving the map or entering combat still clears the cursor at once.
 */
const SCAN_MS = 40;
const scanUnderMouse = throttleLatest(event => {
  // The event waited: the mouse may have left the map, or a combat may have started, in between.
  if ( (lastMove !== event) || !onBoard(event) || idle() ) return;
  showSource(sourceAt(event));
}, SCAN_MS);

function onPointerMove(event) {
  lastMove = event;
  if ( !onBoard(event) || idle() ) return showSource(null);
  scanUnderMouse(event);
}

/** Hovering a token: the cursor also changes without moving the mouse (token dying under the pointer). */
function onHoverToken(token, hovered) {
  if ( !hovered ) return showSource(null);
  const point = lastMove ? canvas.canvasCoordinatesFromClient({ x: lastMove.clientX, y: lastMove.clientY }) : null;
  // The mouse is on it: what the scan finds at that point decides (one's own token on that corpse, a creature standing on it).
  if ( point && tokenHolds(token, point) ) return recheck();
  showSource(searchableCorpse(token.document) && !inHand(token) ? corpseSource(token.document) : null);
}

/* ---- clic ---- */

let down = null;

/** A corpse or a merchant: the source is the token under the mouse, the one the Core's click attack would strike. */
const isToken = source => ["corpse", "merchant"].includes(source.kind);

/**
 * Does this source keep the press from the Core although this click opens nothing? Nothing stands on it, it shows our cursor, and it
 * is a corpse or a merchant (never attacked), or a chest, a pile or a spotted trap (never walked onto: disarming stays on the right
 * click). 0.25.0 stays: in combat a chest, a pile or a trap out of reach leaves the click to the Core, which moves the character.
 */
function heldBack(source) {
  const cursor = source.covered ? null : shownCursor(source);
  if ( !cursor ) return false;
  if ( isToken(source) ) return true;
  return ["container", "trap"].includes(source.kind) && !(inCombat() && ["far", "go"].includes(cursor));
}

/**
 * What a left press here is to us, or null when it is none of ours: `{ source, cursor }` when it opens the source (a plain press),
 * `{ source }` alone when it opens nothing but shows our cursor (`heldBack`) — a corpse or a chest to search with a right-click, a
 * corpse out of reach in combat: Foundry keeps that press, the Core is told not to attack nor to walk there (`onClaimClick`). And `{}`
 * when the Core's click attack would strike a merchant there, on top of an enemy or under a corpse: never at its own stall (`underMouse`).
 */
function pressAt(event) {
  if ( !onBoard(event) || (event.button !== 0) || engineTargeting() || idle() ) return null;
  const under = underMouse(event);
  const source = sourceAt(event, under);
  const cursor = (source && plain(event)) ? clickCursor(source) : null;
  if ( cursor ) return { source, cursor };
  if ( source && heldBack(source) ) return { source };
  return under.stall ? {} : null;
}

/** The source this left click would open (simple gesture), or null. */
function clickedSource(event) {
  const press = pressAt(event);
  return press?.cursor ? press.source : null;
}

/**
 * A double click on a merchant's token opens its shop instead of the actor sheet (user's request, 2026-11-27) — the GM to manage the
 * stall (the sheet stays one click away in the shop), a player for their character, out of combat. The core opens the sheet on the
 * second press of a double click (MouseInteractionManager, 250 ms, 5 px): that second press is kept from it here, in the capture
 * phase on the document, before the canvas sees it.
 */
const DOUBLE_MS = 250;
let lastPress = null;

function onDoublePress(event) {
  if ( !onBoard(event) || (event.button !== 0) || !plain(event) ) { lastPress = null; return false; }
  const { tokens, own, enemy } = underMouse(event);
  const token = tokenAt(tokens);
  const kept = !game.user.isGM && own && !!token && !inHand(token);   // OBJ-52: the player's own token is there, whatever the tool
  const merchant = token && !kept && merchantToken(token.document) && (game.user.isGM || !inCombat()) && !engineTargeting() && !enemy;
  const previous = lastPress;
  lastPress = merchant ? { at: Date.now(), id: token.id, x: event.clientX, y: event.clientY } : null;
  if ( !merchant || !previous || (previous.id !== token.id) || ((Date.now() - previous.at) > DOUBLE_MS)
    || (Math.hypot(event.clientX - previous.x, event.clientY - previous.y) > 5) ) return false;
  lastPress = null;
  event.stopImmediatePropagation();
  event.preventDefault();
  const source = merchantSource(token.document);
  if ( game.user.isGM ) openSource(source, gmToken() && (gmToken() !== token.document) ? gmToken() : null);
  else visitSource(source, actingToken());
  return true;
}

/**
 * Simple left press on a source, outside combat: we keep it for ourselves (no selection or dragging of the token by the
 * core; the GM moves a corpse with Shift).
 */
function onPointerDown(event) {
  down = null;
  if ( onDoublePress(event) ) return;
  const source = clickedSource(event);
  if ( !source ) return;
  down = { x: event.clientX, y: event.clientY, at: Date.now(), source, looter: actingToken(), cursor: clickCursor(source) };
  event.stopImmediatePropagation();
  event.preventDefault();
}

/**
 * The engine asks whether it can take this click (its SPEC §39.3): no, if it opens a loot source — otherwise the engine
 * would also walk the character to the clicked point (click-to-move outside combat), whatever the order of the listeners.
 * Nor may it take the press on a corpse, a chest or a pile that shows our cursor without opening (`pressAt`): its « Basic attack on enemy
 * click » would strike the corpse under a loot cursor, its click-to-move would walk the character onto the chest. The Core asks the same question while hovering, to preview only what its click will do.
 */
function onClaimClick(event) {
  return pressAt(event) ? false : undefined;
}

function onPointerUp(event) {
  const start = down;
  down = null;
  if ( !start || (event.button !== 0) || !onBoard(event) ) return;
  if ( Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6 ) return;
  if ( (Date.now() - start.at) > LONG_PRESS_MS ) return;   // long press: the core's ping
  if ( (start.source.kind === "trap") && isTokenTrap(trapHandle(start.source.doc)) ) return openSquareMenu(event);   // TRP-160
  if ( start.cursor === "go" ) return goThenOpen(start.source, start.looter);
  activate(start.source, start.looter);
}

/** Open a source's window, or use an area. */
function activate(source, looter) {
  if ( source.kind === "zone" ) return runZone(source.doc, looter);
  if ( source.kind === "trap" ) return requestDisarm(source.doc, looter);
  if ( source.kind === "lever" ) return actuate(source.doc, looter);
  return openSource(source, looter);
}

/** Walk within reach (engine), then open the window (or use the area) if one got there. */
let walking = false;
async function goThenOpen(source, looter) {
  if ( walking ) return;
  walking = true;
  try { if ( await approachSource(source, looter) ) await activate(source, looter); }
  finally { walking = false; }
}

/** Recompute the cursor under the mouse after a change (chest emptied, lock opened, combat started). */
function recheck() {
  if ( lastMove && canvas.ready ) showSource((onBoard(lastMove) && !idle()) ? sourceAt(lastMove) : null);
}

/** « Search the body » in the Core's right-click menu on a corpse, for the character in hand (in combat: when `combatLoot` allows it). */
function onTokenMenu(entries, { token, target }) {
  // 0.17.0: a trap token — disarm it (spotted, for the character in hand), the GM's gestures.
  if ( target && isTrapToken(target) ) {
    const h = trapHandle(target);
    const looter = (token && (token !== target)) ? token : null;
    if ( h && looter?.actor && disarmOffered(h) && !h.trap.disarmed ) entries.push(disarmEntry(h, looter));
    entries.push(...gmTrapEntries(h));
    return;
  }
  if ( !token?.actor || !target || (target === token) || closedInCombat("corpse") || !searchableCorpse(target) ) return;
  entries.push({ icon: "fa-solid fa-sack", label: loc("Window.SearchCorpse"), run: () => visitSource(corpseSource(target), token) });
}

/** 0.15.5: « Search » in the Core's menu on a cell holding a container or a pile (hook `groundMenu`); in combat when `combatLoot` allows it. */
function onGroundMenu(entries, { token, point }) {
  if ( !token?.actor || !point ) return;
  // 0.17.0: a trap on this square (in combat too) — disarm it if it is spotted and seen, the GM's gestures.
  trapGroundEntries(entries, token, point);
  // Step 13: « Actionner » a lever, a button (in combat too: the Use action), and the GM's gestures on its mechanisms.
  mechanismGroundEntries(entries, token, point);
  const behavior = containerAt(point);
  if ( behavior ) entries.push(...containerEntries(behavior, token));   // the GM's own entries too, in combat as well
}

/** The levers and mechanisms of a square: « Use » for the character in hand; reset and settings for the GM. */
function mechanismGroundEntries(entries, token, point) {
  for ( const region of canvas.scene?.regions ?? [] ) entries.push(...mechanismEntries(region, token, point));
}

export function registerPointer() {
  routeClaim(CLAIM_CLICK_HOOK, "search click", onClaimClick);
  route(TOKEN_MENU_HOOK, "menu: Search the body", onTokenMenu);
  route(GROUND_MENU_HOOK, "menu: Search a container", onGroundMenu);
  route("hoverToken", "search cursor", onHoverToken);
  route("canvasTearDown", "search cursor", () => setCursor(null));
  // The engine's targeting opening or closing under the mouse: the search cursor disappears or comes back.
  route(TARGETING_HOOK, "search cursor", () => recheck());
  // Everything that changes what a click would do without the mouse moving: a pile appearing under it, another
  // selected character (the reach changes), a creature dying, a chest emptied or opened, a combat.
  for ( const hook of ["updateRegionBehavior", "createRegionBehavior", "deleteRegionBehavior", "createRegion", "updateRegion", "deleteRegion", "createTile", "deleteTile", "updateActor",
    "createItem", "updateItem", "deleteItem", "createActiveEffect", "deleteActiveEffect", "updateToken", "controlToken",
    "updateCombat", "deleteCombat"] ) {
    route(hook, "search cursor", () => recheck());
  }
  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("pointermove", onPointerMove, { capture: true, passive: true });
}
