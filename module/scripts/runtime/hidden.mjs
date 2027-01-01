/**
 * « cachée » option (SPEC §3.12): hiding places, secret levers and passages, secret doors and ethereal walls.
 *
 * - A hidden DAS area not yet found does not exist for players (adapter/container-behavior.mjs,
 *   zone-behaviors.mjs, GM checks); its region also hides **its tiles** and **disables its core behaviours**
 *   (a trapdoor: « Téléporter le token »), and gives them back on discovery. The original values are noted on the
 *   region (`flags.darsh-loot.concealed`): hiding again restores everything.
 * - A hidden wall (settings on the wall) is revealed on discovery: secret door → ordinary door, ethereal wall → it
 *   stops blocking sight and light (original values in `flags.darsh-loot.revealed`).
 * - Discovery through the **passive Perception** of a moving character (on the GM side, never shown) or through an **active
 *   search** (« Fouiller les environs », rolls hidden from players, one try per object and per character). It stops all
 *   movements on the scene.
 */
import { MODULE_ID, loc, log, setting, sceneSetting } from "../shared.mjs";
import { feetToSceneUnits } from "../core/units.mjs";
import { route } from "./router.mjs";
import { askGM } from "./take.mjs";
import { passiveFinds, searchReach, searchWait, withTry, revealWall, discoveryKey, normalizeHidden, HIDDEN_SKILLS } from "../core/hidden.mjs";
import { searchSkills, judgeSearch, untried, addedDie } from "../core/search-report.mjs";
import { concealedThings, reaches, passiveScore, playerToken, wallHidden, readersOf } from "../adapter/hidden.mjs";
import { TOKEN_MENU_HOOK, engineStopWalks, engineBudgetIssues, engineSpend, engineTimer, engineSearchItem, engineUseSearch, engineSearchDie } from "../adapter/engine.mjs";
import { concealedTraps } from "../adapter/trapped.mjs";
import { aimable, aimScene, aimDistance, aimName } from "./search-aim.mjs";
import { isDasZone, syncRegion, syncTrapParts } from "./concealed-regions.mjs";
import { feedbackCard, SOUNDS } from "./feedback.mjs";
import { markSearch, takeMark } from "./search-marks.mjs";
import { rollSearch, reportSearch } from "./search-rolls.mjs";

/** Everything still hidden on a scene: hidden areas and walls, and chest or door traps (0.16.0). */
const hiddenThings = scene => [...concealedThings(scene), ...concealedTraps(scene)];

const SEARCH_QUERY = `${MODULE_ID}.search`, HALT_QUERY = `${MODULE_ID}.halt`;

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/** A DAS area changes: hidden again by the GM (« trouvée » unchecked), its tries are erased; then the region follows. */
function onUpdateBehavior(behavior, changes) {
  if ( !isActiveGM() || !isDasZone(behavior) ) return;
  // A trap (or a trapped chest): its source hidden again erases its tries; its regions and tiles follow.
  const sourceHidden = foundry.utils.getProperty(changes, "system.source.hidden") ?? foundry.utils.getProperty(changes, "system.trap.source.hidden");
  if ( sourceHidden && ((sourceHidden.found === false) || (sourceHidden.enabled === false)) && behavior.getFlag(MODULE_ID, "sourceTried") ) {
    behavior.unsetFlag(MODULE_ID, "sourceTried");
  }
  if ( foundry.utils.hasProperty(changes, "system.trap") || [`${MODULE_ID}.trap`, `${MODULE_ID}.trapTrigger`].includes(behavior.type) ) {
    syncTrapParts(behavior.parent?.parent);
  }
  // The trap of a chest hidden again: its tries are erased (those of the chest itself remain).
  const trapHidden = foundry.utils.getProperty(changes, "system.trap.hidden");
  if ( trapHidden && ((trapHidden.found === false) || (trapHidden.enabled === false)) && behavior.getFlag(MODULE_ID, "trapTried") ) {
    behavior.unsetFlag(MODULE_ID, "trapTried");
  }
  const hidden = foundry.utils.getProperty(changes, "system.hidden");
  if ( hidden === undefined ) return;
  if ( (hidden.found === false) || (hidden.enabled === false) ) {
    if ( behavior.getFlag(MODULE_ID, "tried") ) behavior.unsetFlag(MODULE_ID, "tried");
  }
  syncRegion(behavior.parent);
}

/* -------------------------------------------- */
/*  A hidden wall                               */
/* -------------------------------------------- */

/** On the GM side: a hidden wall that is found is revealed; hidden again (« trouvé » unchecked), it takes back its original values. */
async function syncWall(wall) {
  const h = wallHidden(wall);
  const revealed = wall.getFlag(MODULE_ID, "revealed");
  try {
    if ( h.enabled && h.found && !revealed ) {
      const change = revealWall(wall);
      if ( change ) await wall.update({ ...change.update, [`flags.${MODULE_ID}.revealed`]: change.original });
    } else if ( revealed && (!h.enabled || !h.found) ) {
      await wall.update({ ...revealed, [`flags.${MODULE_ID}.-=revealed`]: null, [`flags.${MODULE_ID}.-=tried`]: null });
    }
  } catch(err) {
    log.warn("hidden wall:", err.message);
  }
}

function onUpdateWall(wall, changes) {
  if ( !isActiveGM() ) return;
  // The trap of a door hidden again: its tries are erased.
  const trapHidden = foundry.utils.getProperty(changes, `flags.${MODULE_ID}.trap.hidden`);
  if ( trapHidden && ((trapHidden.found === false) || (trapHidden.enabled === false)) && wall.getFlag(MODULE_ID, "trapTried") ) {
    wall.unsetFlag(MODULE_ID, "trapTried");
  }
  const sourceHidden = foundry.utils.getProperty(changes, `flags.${MODULE_ID}.trap.source.hidden`);
  if ( sourceHidden && ((sourceHidden.found === false) || (sourceHidden.enabled === false)) && wall.getFlag(MODULE_ID, "sourceTried") ) {
    wall.unsetFlag(MODULE_ID, "sourceTried");
  }
  if ( foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.trap`) ) syncTrapParts(wall.parent);
  if ( foundry.utils.getProperty(changes, `flags.${MODULE_ID}.hidden`) === undefined ) return;
  syncWall(wall);
}

/* -------------------------------------------- */
/*  Discovery                                   */
/* -------------------------------------------- */

/** On the GM side: the object is found by this character — revealed, message, and all movements on the scene stop. */
async function reveal(thing, finder) {
  await thing.markFound();
  const text = thing.hidden.text || loc(`Hidden.Found.${discoveryKey(thing.kind)}`);
  const ChatMessage = foundry.documents.ChatMessage.implementation;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ token: finder }),
    content: `<p>${foundry.utils.escapeHTML(text)}</p>`,
    whisper: readersOf(finder.actor)
  });
  log.info(`${finder.name} finds ${thing.key}`);
  haltScene(finder.parent);
  Hooks.callAll(`${MODULE_ID}.found`, thing, finder);   // lot 1b: runtime/discovery-ping.mjs (OBJ-47)
}

/** The distances of a hidden object (passive detection, search radius), written in feet, in this scene's unit. */
function inSceneUnits(hidden, scene) {
  const h = normalizeHidden(hidden);
  const units = scene?.grid?.units;
  return { ...h, passive: feetToSceneUnits(h.passive, units), radius: feetToSceneUnits(h.radius, units) };
}

/**
 * On the GM side: a player character moved — does their passive Perception (or Investigation) find anything?
 * Nothing is shown as long as nothing is found.
 */
async function onMoveToken(token, changes) {
  if ( !isActiveGM() || !playerToken(token) ) return;
  if ( !["x", "y", "elevation", "level"].some(k => k in changes) ) return;
  let found = 0;
  for ( const thing of hiddenThings(token.parent) ) {
    // The object's distances written in feet, compared in the scene's unit (darsh-loot#1).
    const h = inSceneUnits(thing.hidden, token.parent);
    if ( !passiveFinds(h, thing.distance(token), passiveScore(token.actor, h.skill)) ) continue;
    if ( !reaches(token, thing, h.passive) ) continue;
    await reveal(thing, token);
    found++;
  }
  // 2026-10-28 (user feedback): found in passing, the table sees and hears it too — « remarque quelque chose », like the
  // search; what is found is still told only to the character's player (`reveal`).
  if ( found ) await feedbackCard(token, loc("Hidden.FoundCard", { name: token.name }), { kind: "gain", icon: "fa-solid fa-eye",
    sound: SOUNDS.discover, float: loc("Hidden.FloatFound") });
}

/* -------------------------------------------- */
/*  Active search                               */
/* -------------------------------------------- */

/**
 * « Fouiller les environs » for this token: on the GM side, each hidden object within reach (radius stopped by walls) is tested
 * with its skill, roll hidden from the player; the player only receives « Vous remarquez … » or « Vous ne remarquez rien de
 * spécial ».
 * `die` (OBJ-60): what the engine's window added, already in `perception`.
 * `waited`: announced, and its bar run, before the engine's roll (`waitForSearchBar`).
 * TRP-114: `aim`, a container or a door — « Search for traps »: the same search for that one object.
 */
export async function requestSearch(token, { perception=null, aim=null, waited=false, die=null }={}) {
  if ( !token ) { ui.notifications.warn(loc("Window.NoLooter")); return null; }
  // Core#327 ("One Search", runtime/search-merged.mjs): Loot's own entries use the engine's Search item, which comes back here with its total.
  if ( (perception === null) && setting("searchMerge") && engineSearchItem(token.actor) ) {
    return engineUseSearch(engineSearchItem(token.actor), { aim: aim?.uuid ?? null });
  }
  // 0.14.5: what would refuse the search is said before waiting (the GM rechecks everything afterwards); then the chat, the ping around the
  // token and, outside combat, the bar of the search duration — a movement interrupts it.
  const refusal = (perception === null) ? searchRefusal(token) : null;
  if ( refusal ) { ui.notifications.warn(refusal); return null; }
  if ( !waited ) await announceSearch(token, aim);
  // The GM gets the search as it starts, waits for its whole duration, then rolls (OBJ-51, `search`). Moving interrupts it, on both sides.
  const delayMs = waited ? 0 : searchDuration() * 1000;
  // OBJ-60: the GM's client asks this player what to add to the search, an ally may be asked too: no « the GM has not answered » meanwhile.
  const choice = ((perception === null) && engineSearchDie.available(token.actor)) ? DIE_CHOICE_MS : 0;
  const [result, done] = await Promise.all([
    askGM(SEARCH_QUERY, handleSearch, { token: token.uuid, delayMs, perception, aim: aim?.uuid ?? null, die }, { timeout: delayMs + 20000 + choice }),
    waited || searchDelay(token)
  ]);
  if ( !done || result?.interrupted ) { ui.notifications.info(loc("Hidden.Interrupted", { name: token.name })); return null; }
  if ( result && !result.found ) ui.notifications.info(aim ? loc("Hidden.NothingOn", { name: foundry.utils.escapeHTML(aimName(aim)) }) : loc("Hidden.Nothing"));
  return result;
}

/**
 * « One Search »: the announcement and the bar, before the engine rolls; then the GM notes what is within reach, which the roll is judged on
 * wherever the character stands by then. False: the character moved (or stands too far from what it aims at), no roll, its player is told.
 */
export async function waitForSearchBar(token, aim=null) {
  await announceSearch(token, aim);
  if ( !(await searchDelay(token)) ) {
    ui.notifications.info(loc("Hidden.Interrupted", { name: token.name }));
    return false;
  }
  if ( !game.users.activeGM ) return true;
  const marked = await askGM(SEARCH_QUERY, handleSearch, { token: token.uuid, mark: true, aim: aim?.uuid ?? null });
  return !!marked || !aim;
}

/** How long the choice of a die may take (the engine's window, then an ally's). */
const DIE_CHOICE_MS = 90000;

/** The duration of a search, in real seconds: the setting outside combat, nothing in combat (the action is enough). */
const searchDuration = () => ((game.combat?.started === true) ? 0 : Math.max(0, Number(setting("searchDuration")) || 0));

/** 0.16.1: the two clocks of the search delay (`searchWait`): world time and real time. */
const searchClock = () => ({ world: game.time.worldTime, real: Date.now() });

/** What refuses this token's search, in plain words (same rule as on the GM side, `handleSearch`), or null. */
function searchRefusal(token) {
  const actor = token.actor;
  if ( !actor ) return loc("Refus.Introuvable");
  const issues = engineBudgetIssues(actor, "action");
  if ( issues.length ) return loc("Notice.Refused", { reason: loc(`Hidden.Budget.${issues[0]}`, { name: actor.name }) });
  if ( game.combat?.started === true ) return null;
  const wait = searchWait(actor.getFlag(MODULE_ID, "lastSearch"), searchClock(), setting("searchCooldown"));
  return (wait > 0) ? loc("Notice.Refused", { reason: loc("Hidden.Cooldown", { name: actor.name, minutes: Math.ceil(wait / 60) }) }) : null;
}

/** The public message « X fouille les environs », and a ping the size of the search radius around the token (seen by everyone). */
async function announceSearch(token, aim=null) {
  const text = aim ? loc("Hidden.SearchingTraps", { name: token.name, object: aimName(aim) }) : loc("Hidden.Searching", { name: token.name });
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ token, actor: token.actor }),
    content: `<p><i class="fa-solid fa-magnifying-glass"></i> ${foundry.utils.escapeHTML(text)}</p>`
  });
  pingAround(token);
}

/**
 * A "pulse" ping around the token, with the search's diameter. `canvas.ping` broadcasts it to all clients
 * (client/canvas/board.mjs:1871-1891); style and `pull` forced, so that a held key makes it neither an alert nor a re-centring.
 */
function pingAround(token) {
  const placeable = token.object;
  if ( !placeable || !canvas.ready ) return;
  const size = Math.max(canvas.grid.size, 2 * sceneSetting("searchRadius", placeable.document.parent) * canvas.dimensions.distancePixels);
  canvas.ping(placeable.center, { style: CONFIG.Canvas.pings.types.PULSE, pull: false, size, duration: 1500, rings: 2 })
    .catch(() => {});
}

/**
 * Outside combat, the search duration (setting `searchDuration`, in real seconds): the engine's timer above the token, seen by the
 * whole table (fallback: a progress bar for the player, ui.notifications `progress`) and a ping every 2.5 s. Returns false if the
 * token moved in the meantime (search interrupted). In combat, nothing to wait for: the Search action is enough.
 */
async function searchDelay(token) {
  const seconds = searchDuration();
  if ( seconds <= 0 ) return true;
  const start = { x: token._source.x, y: token._source.y, elevation: token._source.elevation };
  const label = loc("Hidden.SearchingBar", { name: token.name });
  const timer = engineTimer(token, { seconds, label: loc("Timer.Search"), icon: "eye" });
  const bar = timer ? null : ui.notifications.info(label, { progress: true });
  const began = Date.now();
  let lastPing = began;
  const moved = () => !token.parent || (token._source.x !== start.x) || (token._source.y !== start.y) || (token._source.elevation !== start.elevation);
  try {
    while ( (Date.now() - began) < (seconds * 1000) ) {
      await new Promise(resolve => setTimeout(resolve, 100));
      if ( moved() ) { timer?.stop(); return false; }
      bar?.update({ pct: Math.min(1, (Date.now() - began) / (seconds * 1000)) });
      if ( (Date.now() - lastPing) >= 2500 ) { lastPing = Date.now(); pingAround(token); }   // no sound while searching (owner, 2026-12-26: the rustle every few seconds was unpleasant)
    }
    return true;
  } finally {
    bar?.update({ pct: 1 }); bar?.remove?.();
  }
}

/** The characters whose search the GM is currently running (actor UUID). */
const searching = new Set();

/**
 * One search at a time per character. The delay (`lastSearch`) and the spent action are only written along the way: a
 * second request arriving during the duration of the first (double click on the HUD button) passed the same checks and
 * launched a second series of rolls against the same hidden objects.
 */
async function handleSearch(payload, { user }) {
  const token = fromUuidSync(payload.token, { strict: false });
  if ( !token?.actor ) throw new Error(loc("Refus.Introuvable"));
  if ( !token.actor.testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
  const marked = Number.isFinite(payload.perception) ? takeMark(token, payload.aim) : null;
  if ( payload.aim && !marked ) {
    const doc = fromUuidSync(payload.aim, { strict: false });
    if ( !aimable(doc) || (aimScene(doc) !== token.parent) ) throw new Error(loc("Refus.Introuvable"));
    if ( aimDistance(doc, token) > sceneSetting("reach", token.parent) ) throw new Error(loc("Refus.Loin"));
  }
  if ( payload.mark ) { markSearch(token, payload.aim, inReach(token, payload.aim).map(thing => thing.key)); return { marked: true }; }
  const key = token.actor.uuid;
  if ( searching.has(key) ) throw new Error(loc("Hidden.Searching", { name: token.name }));
  searching.add(key);
  try { return await search(token, { ...payload, marked }); }
  finally { searching.delete(key); }
}

/**
 * An engine older than 0.308.0 rolls before the bar: moving away once the total is known does not give the try back. What that total misses
 * keeps its try, and the delay between two searches runs.
 */
async function keepMisses(actor, things, perception, inCombat) {
  if ( !inCombat ) await actor.setFlag(MODULE_ID, "lastSearch", searchClock());
  for ( const thing of things ) {
    if ( (thing.hidden.skill === "prc") && (perception < thing.hidden.dc) ) await thing.doc.setFlag(MODULE_ID, thing.triedFlag, withTry(thing.tried, actor.id));
  }
}

/** The hidden things this search is about, from where the token stands, the tries already used included. Aimed (TRP-114): that object's trap only. */
function inReach(token, aim) {
  const scene = token.parent, radius = sceneSetting("searchRadius", scene);
  return hiddenThings(scene).filter(thing => (!aim || (thing.doc.uuid === aim)) && reaches(token, thing, searchReach(inSceneUnits(thing.hidden, scene), radius)));
}

async function search(token, { delayMs=0, perception=null, aim=null, marked=null, die=null }) {
  const actor = token.actor, scene = token.parent;
  const merged = (setting("searchMerge") === true) && Number.isFinite(perception);   // Core#327: the engine spent the action, rolled Perception
  // In combat, the search is the Search action (PHB 2024): the engine says whether it is possible and counts it.
  const issues = merged ? [] : engineBudgetIssues(actor, "action");
  if ( issues.length ) throw new Error(loc(`Hidden.Budget.${issues[0]}`, { name: actor.name }));
  // 0.14.4: outside combat, a search takes time — delay in minutes of world time (setting `searchCooldown`), per
  // character; in combat, the Search action is enough.
  const inCombat = game.combat?.started === true;
  const wait = (inCombat || merged) ? 0 : searchWait(actor.getFlag(MODULE_ID, "lastSearch"), searchClock(), setting("searchCooldown"));
  if ( wait > 0 ) throw new Error(loc("Hidden.Cooldown", { name: actor.name, minutes: Math.ceil(wait / 60) }));
  if ( !merged ) await engineSpend(actor, "action");
  // A quarter of a second more than the bar, which starts on the searcher's client: it is full before the dice.
  const duration = Math.min(Math.max(0, Number(delayMs) || 0), 60000);
  const deadline = Date.now() + (duration ? duration + 250 : 0);
  const start = { x: token._source.x, y: token._source.y, elevation: token._source.elevation };
  const moved = () => !token.parent || (token._source.x !== start.x) || (token._source.y !== start.y) || (token._source.elevation !== start.elevation);
  // Read again at the end: what was found, disarmed or put out of play meanwhile is no longer searched for.
  const within = () => marked ? hiddenThings(scene).filter(thing => marked.has(thing.key)) : inReach(token, aim);
  const atStart = merged ? untried(within(), actor.id) : [];
  // OBJ-51 (owner, 2026-12-22): the roll comes at the end of the duration, never before (it used to leave early so that the 3D dice
  // stopped with the bar). A move at any moment of it, even back to the start, means no roll at all.
  for ( let left; (left = deadline - Date.now()) > 0; ) {
    await new Promise(resolve => setTimeout(resolve, Math.min(100, left)));
    if ( !moved() ) continue;
    if ( merged ) await keepMisses(actor, atStart, perception, inCombat);
    return { interrupted: true, found: 0 };
  }
  const reached = new Set(within().map(thing => thing.key));
  // OBJ-60: one window whatever is about to be rolled; what is searched is what was within reach when it opened.
  const added = addedDie(merged ? die : await engineSearchDie.ask(actor));
  const things = hiddenThings(scene).filter(thing => reached.has(thing.key));
  // Always a roll, even with nothing hidden: neither the missing dice nor a faster answer gives that away (2026-10-28). One per skill,
  // hidden from the players (OBJ-55 to OBJ-59, runtime/search-rolls.mjs), against the DC of each thing. A try already used is not said to them.
  const rolled = await rollSearch(token, searchSkills(untried(things, actor.id)), merged ? perception : null, added);
  if ( !inCombat ) await actor.setFlag(MODULE_ID, "lastSearch", searchClock());
  const verdicts = judgeSearch(things, actor.id, rolled.totals);
  let found = 0;
  for ( const { thing, outcome } of verdicts ) {
    if ( outcome === "found" ) { await reveal(thing, token); found++; }
    else if ( outcome === "missed" ) await thing.doc.setFlag(MODULE_ID, thing.triedFlag, withTry(thing.tried, actor.id));
  }
  // 0.17.2 (DAS rules of 2026-10-27): the outcome is seen and heard by everyone — « remarque quelque chose » or « rien »; what is
  // found is still told only to the character's player (`reveal`).
  await feedbackCard(token, loc(found ? "Hidden.FoundCard" : "Hidden.NothingCard", { name: token.name }), {
    kind: found ? "gain" : "ended", icon: "fa-solid fa-magnifying-glass", sound: found ? SOUNDS.discover : null,
    float: loc(found ? "Hidden.FloatFound" : "Hidden.FloatNothing") });
  await reportSearch(token, rolled, verdicts, aim ? fromUuidSync(aim, { strict: false }) : null, added);
  return { found };
}

/* -------------------------------------------- */
/*  Everything stops                            */
/* -------------------------------------------- */

/**
 * On the GM side: all movements on this scene stop, on all clients. Only the client that launched a
 * movement can stop it (`TokenDocument#stopMovement`, documents/token.mjs:762): each stops its own.
 */
export function haltScene(scene) {
  for ( const user of game.users.filter(u => u.active) ) {
    if ( user.isSelf ) handleHalt({ scene: scene.uuid });
    else user.query(HALT_QUERY, { scene: scene.uuid }, { timeout: 5000 }).catch(err => log.warn("movement halt:", err.message));
  }
}

/** On each client: stop the engine walks and the movements it launched on this scene. */
function handleHalt({ scene: uuid }, { user=null }={}) {
  // Only a GM stops others' movements (haltScene); from a player, the query is dropped.
  if ( user && !user.isSelf && !user.isGM ) { log.warn(`halt query from ${user.name} refused: only a GM sends it`); return false; }
  const scene = fromUuidSync(uuid, { strict: false });
  if ( !scene ) return false;
  engineStopWalks();
  for ( const token of scene.tokens ) {
    const movement = token.movement;
    if ( movement?.user?.isSelf && ["pending", "paused"].includes(movement.state) ) {
      try { token.stopMovement(); } catch(err) { log.warn(`stopping ${token.name}:`, err.message); }
    }
  }
  return true;
}

/* -------------------------------------------- */
/*  Gestures: token HUD, engine menu            */
/* -------------------------------------------- */

/** « Fouiller les environs » button in the HUD of one's own token (player or GM), outside combat as in combat. */
function onRenderTokenHUD(hud, html) {
  const token = hud.document;
  if ( !token?.isOwner || !token.actor ) return;
  const column = html.querySelector(".col.left");
  if ( !column || column.querySelector(".dlo-search") ) return;
  const button = document.createElement("button");
  button.type = "button"; button.className = "control-icon dlo-hud dlo-search";
  button.dataset.tooltip = loc("Hidden.Search");
  button.setAttribute("aria-label", button.dataset.tooltip);
  button.innerHTML = `<i class="fa-solid fa-magnifying-glass" inert></i>`;
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    requestSearch(token);
  });
  column.append(button);
}

/** « Fouiller les environs » entry of the engine's context menu, on one's own token. */
function onTokenMenu(entries, { token, target }) {
  if ( !token || (target?.document ?? target) !== (token?.document ?? token) ) return;
  if ( setting("searchMenu") === false ) return;
  const doc = token.document ?? token;
  entries.push({ icon: "fa-solid fa-magnifying-glass", label: loc("Hidden.Search"), run: () => requestSearch(doc) });
}

/* -------------------------------------------- */
/*  Settings of a hidden wall                   */
/* -------------------------------------------- */

/** « caché » fields added to a wall's configuration window (secret door or ethereal wall), on the GM side. */
function onRenderWallConfig(app, html) {
  if ( !game.user.isGM ) return;
  const root = (html instanceof HTMLElement) ? html : app.element;
  if ( !root || root.querySelector(".dlo-wall-hidden") ) return;
  const h = normalizeHidden(app.document?.getFlag(MODULE_ID, "hidden") ?? {});
  const name = key => `flags.${MODULE_ID}.hidden.${key}`;
  const L = key => loc(`Hidden.Wall.${key}`);
  const esc = text => foundry.utils.escapeHTML(String(text ?? ""));
  const fieldset = document.createElement("fieldset");
  fieldset.className = "dlo-wall-hidden";
  fieldset.innerHTML = `
    <legend>${esc(L("Legend"))}</legend>
    <p class="hint">${esc(L("Hint"))}</p>
    <div class="form-group"><label>${esc(L("Enabled"))}</label><div class="form-fields"><input type="checkbox" name="${name("enabled")}" ${h.enabled ? "checked" : ""}></div></div>
    <div class="form-group"><label>${esc(L("Skill"))}</label><div class="form-fields"><select name="${name("skill")}">
      ${Object.entries(HIDDEN_SKILLS).map(([id, label]) => `<option value="${id}" ${h.skill === id ? "selected" : ""}>${esc(game.i18n.localize(label))}</option>`).join("")}</select></div></div>
    <div class="form-group"><label>${esc(L("Dc"))}</label><div class="form-fields"><input type="number" min="1" max="40" step="1" name="${name("dc")}" value="${h.dc}" data-dtype="Number"></div></div>
    <div class="form-group"><label>${esc(L("Passive"))}</label><div class="form-fields"><input type="number" min="0" step="5" name="${name("passive")}" value="${h.passive}" data-dtype="Number"></div></div>
    <div class="form-group"><label>${esc(L("Radius"))}</label><div class="form-fields"><input type="number" min="0" step="5" name="${name("radius")}" value="${h.radius}" data-dtype="Number"></div></div>
    <div class="form-group"><label>${esc(L("Found"))}</label><div class="form-fields"><input type="checkbox" name="${name("found")}" ${h.found ? "checked" : ""}></div></div>
    <div class="form-group"><label>${esc(L("Text"))}</label><div class="form-fields"><input type="text" name="${name("text")}" value="${esc(h.text)}"></div></div>`;
  const footer = root.querySelector(".form-footer");
  if ( footer ) footer.before(fieldset);
  else root.append(fieldset);
  app.setPosition?.({ height: "auto" });
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

export function registerHiddenInit() {
  CONFIG.queries[SEARCH_QUERY] = handleSearch;
  CONFIG.queries[HALT_QUERY] = handleHalt;
}

export function registerHidden() {
  route("updateRegionBehavior", "hidden zone", onUpdateBehavior);
  route("createRegionBehavior", "hidden zone", behavior => { if ( isActiveGM() && isDasZone(behavior) ) syncRegion(behavior.parent); });
  route("createRegion", "hidden zone", region => { if ( isActiveGM() ) syncRegion(region); });
  route("deleteRegionBehavior", "hidden zone", behavior => {
    if ( !isActiveGM() || !isDasZone(behavior) ) return;
    syncRegion(behavior.parent);
    syncTrapParts(behavior.parent?.parent);
  });
  // Lot 5d: a trap token's replacement (or its way back) is over, or its copy gone: what was held meanwhile is in step again, whoever wrote it.
  route("updateScene", "trap: a replacement over", (scene, changes) => {
    if ( isActiveGM() && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.trapBackups`) ) syncTrapParts(scene);
  });
  route("updateWall", "hidden wall", onUpdateWall);
  route("updateToken", "passive Perception", onMoveToken);
  route("renderTokenHUD", "Search the surroundings button", onRenderTokenHUD);
  route("renderWallConfig", "hidden wall settings", onRenderWallConfig);
  route(TOKEN_MENU_HOOK, "menu: Search the surroundings", onTokenMenu);
}

/** For the test functions (runtime/testing.mjs). */
export { reveal, onMoveToken as passiveCheck };
