/**
 * Showing an object's ambience image (lot 2, OBJ-35 to OBJ-39): the GM's gesture alone, from the right-click menu of a cell (container,
 * pile, trap zone), a door or a trap token. Owner's decisions of 2026-12-20: never available to players, never shown by itself, no
 * button anywhere, nothing in place of a missing image. So, against the suite's rule: no entry in the players' menu, on purpose.
 *  - on screen: a query to each chosen player, whose client opens the core's image window; only they see and hear it;
 *  - in the chat: one card, whispered to the chosen players or public; a click enlarges it.
 */
import { MODULE_ID, log, loc, setting } from "../shared.mjs";
import { route } from "./router.mjs";
import { handoutMessage, handoutMode, handoutRecipients } from "../core/handout.mjs";
import { handoutOf, handoutsAt, handoutOwnerName } from "../adapter/handout.mjs";
import { isTrapToken } from "../adapter/trapped.mjs";
import { GROUND_MENU_HOOK, DOOR_MENU_HOOK, TOKEN_MENU_HOOK } from "../adapter/engine.mjs";
import { askHandout, handoutMedia } from "../apps/handout-dialog.mjs";
import { handoutFieldset, HANDOUT_SECTION } from "../apps/handout-fields.mjs";
import { decorateSection } from "../apps/trap-config.mjs";
import { SOUNDS } from "./feedback.mjs";

const SHOW_QUERY = `${MODULE_ID}.handoutShow`;
/** A card older than this (the log loading) makes no sound. */
const FRESH_MS = 10000;

/* ---- at whoever sees it ---- */

/** The page sound, on this client alone: a player who was not shown the image must not learn that one was. */
function pageSound() {
  Promise.resolve(foundry.audio.AudioHelper.play({ src: SOUNDS.page, volume: 0.8, loop: false }, false))
    .catch(err => log.warn("handout sound:", err.message));
}

/** The core's image window. No `uuid` (the title would be hidden from a player), no `caption` (it would be written twice). */
function popout({ src, caption }) {
  return new foundry.applications.apps.ImagePopout({ src, window: { title: caption || loc("Handout.Untitled") } }).render({ force: true });
}

/** At a player: only a GM may open a window here. */
function handleShow(data, { user }={}) {
  const handout = handoutMessage(data);
  if ( !user?.isGM || !handout ) return false;
  popout(handout);
  pageSound();
  return true;
}

/* ---- at the GM ---- */

/** On screen: the names of the players whose client opened the window, and of those whose client did not answer. */
async function showOnScreen(handout, players) {
  const answers = await Promise.all(players.map(user => user.query(SHOW_QUERY, handout, { timeout: 10000 })
    .catch(err => { log.warn(`ambience image not shown to ${user.name}:`, err.message); return false; })));
  const names = wanted => players.filter((_user, i) => (answers[i] === true) === wanted).map(u => u.name);
  return { shown: names(true), missed: names(false) };
}

/** In the chat: one card; whispered when only some players are meant to see it. */
function showInChat(handout, players) {
  const caption = handout.caption ? `<figcaption>${foundry.utils.escapeHTML(handout.caption)}</figcaption>` : "";
  return ChatMessage.implementation.create({
    content: `<figure class="darsh-loot-handout">${handoutMedia(handout, "controls loop muted")}${caption}</figure>`,
    whisper: players?.map(u => u.id) ?? [],
    flags: { [MODULE_ID]: { handout: true } }
  });
}

/**
 * GM: show the ambience image of an object (the behavior of a container or a trap zone, a door's wall, a token).
 * @param {{ mode?: "screen"|"chat", users?: string[]|null, self?: boolean }} [options]  mode: the world setting by default ;
 *   users: player ids, null for everyone ; self: on screen, also open it here.
 * @returns {Promise<number>}  How many players it was shown to (in the chat: connected players who can read the card).
 */
export async function showHandout(doc, { mode, users=null, self=false }={}) {
  if ( !game.user.isGM ) { log.warn("ambience image: GM only"); return 0; }
  const handout = handoutOf(doc);
  if ( !handout ) { ui.notifications.warn(loc("Handout.None")); return 0; }
  const players = handoutRecipients(game.users, users);
  if ( handoutMode(mode, setting("handoutMode")) === "chat" ) {
    // Nobody ticked is not « everyone »: an empty whisper would be public.
    if ( users && !players.length ) { ui.notifications.warn(loc("Handout.Nobody")); return 0; }
    await showInChat(handout, users ? players : null);
    return players.length;
  }
  if ( self ) popout(handout);
  if ( !players.length ) { if ( !self ) ui.notifications.warn(loc("Handout.Nobody")); return 0; }
  const { shown, missed } = await showOnScreen(handout, players);
  if ( shown.length ) ui.notifications.info(loc("Handout.Shown", { players: shown.join(", ") }));
  if ( missed.length ) ui.notifications.warn(loc("Handout.Missed", { players: missed.join(", ") }));
  return shown.length;
}

/** The menu's gesture: ask how and to whom, then show. */
async function chooseAndShow(doc) {
  const handout = handoutOf(doc);
  if ( !handout ) return;
  const players = handoutRecipients(game.users).map(u => ({ id: u.id, name: u.name }));
  const choice = await askHandout({ handout, mode: handoutMode(setting("handoutMode")), players });
  if ( choice ) await showHandout(doc, choice);
}

/* ---- the right-click menu ---- */

/** The GM's entries for these documents: one per ambience image, named only when there are several. */
function menuEntries(docs) {
  if ( !game.user.isGM ) return [];
  const withImage = docs.filter(doc => handoutOf(doc));
  return withImage.map(doc => ({ icon: "fa-solid fa-image", run: () => chooseAndShow(doc),
    label: (withImage.length > 1) ? loc("Handout.MenuNamed", { name: handoutOwnerName(doc) }) : loc("Handout.Menu") }));
}

/** A cell: containers, piles, trap zones. No token is needed (the Core may send none to a GM: Core #470). */
function onGroundMenu(entries, { point }={}) {
  if ( game.user.isGM && point ) entries.push(...menuEntries(handoutsAt(canvas.scene, point)));
}

function onDoorMenu(entries, { wall }={}) {
  entries.push(...menuEntries([wall?.document ?? wall]));
}

function onTokenMenu(entries, { target }={}) {
  const token = target?.document ?? target;
  if ( isTrapToken(token) ) entries.push(...menuEntries([token]));
}

/* ---- the settings windows of a door and of a trap token ---- */

/** The section, put right after the trap's own (runtime/traps.mjs, routed before this file). */
function addSection(root, anchor, raw) {
  if ( !game.user.isGM || !anchor || root.querySelector(".dlo-handout-fields") ) return null;
  const fieldset = handoutFieldset(raw);
  decorateSection(fieldset, HANDOUT_SECTION);
  anchor.after(fieldset);
  return fieldset;
}

const rootOf = (app, html) => ((html instanceof HTMLElement) ? html : app.element);

function onRenderWallConfig(app, html) {
  const root = rootOf(app, html);
  if ( addSection(root, root?.querySelector(".dlo-wall-trap"), app.document?.getFlag(MODULE_ID, "handout")) ) app.setPosition?.({ height: "auto" });
}

/** A token, or an actor's prototype token (each placed token then starts with that image): shown while the « Trap » box is ticked. */
function onRenderTokenConfig(app, html) {
  const root = rootOf(app, html);
  const trap = root?.querySelector(".dlo-token-trap");
  const placed = app.document?.documentName === "Token";
  const source = placed ? app.document : (app.actor ?? app.document?.actor ?? app.token?.actor)?.prototypeToken;
  const fieldset = addSection(root, trap, source?.flags?.[MODULE_ID]?.handout);
  const toggle = trap?.querySelector(`[name="flags.${MODULE_ID}.trap.enabled"]`);
  if ( !fieldset || !toggle ) return;
  const fold = () => { fieldset.hidden = !toggle.checked; };
  toggle.addEventListener("change", fold);
  fold();
}

/* ---- the chat card ---- */

/** A click on the card's picture opens it in the image window, for whoever clicks and nobody else. */
function onRenderMessage(message, html) {
  if ( !message.getFlag?.(MODULE_ID, "handout") ) return;
  const img = html.querySelector?.(".darsh-loot-handout img");
  if ( !img ) return;
  img.dataset.tooltip = loc("Handout.Enlarge");
  img.addEventListener("click", () => popout({ src: img.getAttribute("src"),
    caption: html.querySelector(".darsh-loot-handout figcaption")?.textContent ?? "" }));
}

/** The card arriving: the page sound, only for those who can read it. */
function onCreateMessage(message) {
  if ( !message.getFlag?.(MODULE_ID, "handout") || !message.visible || ((Date.now() - (message.timestamp ?? 0)) > FRESH_MS) ) return;
  pageSound();
}

export function registerHandoutInit() {
  CONFIG.queries[SHOW_QUERY] = handleShow;
}

/** After `registerTraps`: the section goes below the trap's, which must already be in the window. */
export function registerHandout() {
  route(GROUND_MENU_HOOK, "menu: show an ambience image", onGroundMenu);
  route(DOOR_MENU_HOOK, "menu: show an ambience image", onDoorMenu);
  route(TOKEN_MENU_HOOK, "menu: show an ambience image", onTokenMenu);
  route("renderWallConfig", "ambience image settings", onRenderWallConfig);
  route("renderTokenConfig", "ambience image settings", onRenderTokenConfig);
  route("renderPrototypeTokenConfig", "ambience image settings", onRenderTokenConfig);
  route("renderChatMessageHTML", "ambience image: enlarge", onRenderMessage);
  route("createChatMessage", "ambience image: sound", onCreateMessage);
}
