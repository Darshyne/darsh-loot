/**
 * Option « cachée » (SPEC §3.12) : cachettes, leviers et passages secrets, portes secrètes et murs éthérés.
 *
 * - Une zone DAS cachée et pas encore trouvée n'existe pas pour les joueurs (adapter/container-behavior.mjs,
 *   zone-behaviors.mjs, contrôles du MJ) ; sa région cache aussi **ses tuiles** et **désactive ses comportements du cœur**
 *   (une trappe : « Téléporter le token »), et les rend à la découverte. Les valeurs d'origine sont notées sur la
 *   région (`flags.darsh-loot.concealed`) : recacher remet tout.
 * - Un mur caché (réglages sur le mur) est révélé à la découverte : porte secrète → porte ordinaire, mur éthéré → il
 *   cesse de bloquer la vue et la lumière (valeurs d'origine en `flags.darsh-loot.revealed`).
 * - Découverte par la **Perception passive** d'un personnage qui bouge (chez le MJ, jamais montrée) ou par une **fouille
 *   active** (« Fouiller les environs », jets cachés aux joueurs, un essai par objet et par personnage). Elle arrête tous les
 *   déplacements de la scène.
 */
import { MODULE_ID, loc, log, setting, sceneSetting } from "../shared.mjs";
import { feetToSceneUnits } from "../core/units.mjs";
import { route } from "./router.mjs";
import { askGM } from "./take.mjs";
import { passiveFinds, searchReach, searchWait, withTry, revealWall, discoveryKey, normalizeHidden, HIDDEN_SKILLS, spottedMark, spottedFor, containFit } from "../core/hidden.mjs";
import { searchSkills, judgeSearch, untried, addedDie } from "../core/search-report.mjs";
import { concealedThings, reaches, passiveScore, playerToken, wallHidden, readersOf } from "../adapter/hidden.mjs";
import { TOKEN_MENU_HOOK, engineStopWalks, engineBudgetIssues, engineSpend, engineTimer, engineSearchItem, engineUseSearch, engineSearchDie } from "../adapter/engine.mjs";
import { concealedTraps } from "../adapter/trapped.mjs";
import { aimable, aimScene, aimDistance, aimName } from "./search-aim.mjs";
import { isDasZone, syncRegion, syncTrapParts } from "./concealed-regions.mjs";
import { feedbackCard, SOUNDS } from "./feedback.mjs";
import { markSearch, takeMark } from "./search-marks.mjs";
import { rollSearch, reportSearch } from "./search-rolls.mjs";

/** Tout ce qui est encore caché sur une scène : zones et murs cachés, et pièges de coffre ou de porte (0.16.0). */
const hiddenThings = scene => [...concealedThings(scene), ...concealedTraps(scene)];

const SEARCH_QUERY = `${MODULE_ID}.search`, HALT_QUERY = `${MODULE_ID}.halt`;

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/** Une zone DAS change : recachée par le MJ (« trouvée » décoché), ses essais s'effacent ; puis la région suit. */
function onUpdateBehavior(behavior, changes) {
  if ( !isActiveGM() || !isDasZone(behavior) ) return;
  // Un piège (ou un coffre piégé) : sa source recachée efface ses essais ; ses régions et tuiles suivent.
  const sourceHidden = foundry.utils.getProperty(changes, "system.source.hidden") ?? foundry.utils.getProperty(changes, "system.trap.source.hidden");
  if ( sourceHidden && ((sourceHidden.found === false) || (sourceHidden.enabled === false)) && behavior.getFlag(MODULE_ID, "sourceTried") ) {
    behavior.unsetFlag(MODULE_ID, "sourceTried");
  }
  if ( foundry.utils.hasProperty(changes, "system.trap") || [`${MODULE_ID}.trap`, `${MODULE_ID}.trapTrigger`].includes(behavior.type) ) {
    syncTrapParts(behavior.parent?.parent);
  }
  // Le piège d'un coffre recaché : ses essais s'effacent (ceux du coffre lui-même restent).
  const trapHidden = foundry.utils.getProperty(changes, "system.trap.hidden");
  if ( trapHidden && ((trapHidden.found === false) || (trapHidden.enabled === false)) && behavior.getFlag(MODULE_ID, "trapTried") ) {
    behavior.unsetFlag(MODULE_ID, "trapTried");
  }
  const hidden = foundry.utils.getProperty(changes, "system.hidden");
  if ( hidden === undefined ) return;
  if ( (hidden.found === false) || (hidden.enabled === false) ) {
    if ( behavior.getFlag(MODULE_ID, "tried") ) behavior.unsetFlag(MODULE_ID, "tried");
  }
  syncFoundTile(behavior);
  syncRegion(behavior.parent);
}

/* -------------------------------------------- */
/*  La tuile d'une zone trouvée                 */
/* -------------------------------------------- */

const tileBusy = new Set();

/**
 * Chez le MJ : la zone porte une tuile choisie (`system.hidden.tile`, une image) qui apparaît quand elle est trouvée, posée dans la
 * région sans être déformée (« contain », la plus grande possible, centrée), et s'efface quand la zone est recachée. L'id de la tuile
 * créée est gardé en `flags.darsh-loot.foundTile`.
 */
async function syncFoundTile(behavior) {
  const region = behavior.parent, scene = region?.parent;
  if ( !scene || tileBusy.has(behavior.uuid) ) return;
  tileBusy.add(behavior.uuid);
  try {
    const h = normalizeHidden(behavior.system.hidden);
    const id = behavior.getFlag(MODULE_ID, "foundTile");
    let existing = id ? scene.tiles.get(id) : null;
    const show = h.enabled && h.found && !!h.tile && !behavior.disabled;
    // Sur Foundry v14 la tuile doit porter les niveaux et l'élévation de la région, sinon elle n'est affichée nulle part.
    const levels = [...(region.levels ?? [])].map(l => l.id ?? l);
    const sameLevels = existing && (existing.levels.size === levels.length) && levels.every(l => existing.levels.has?.(l) ?? existing.levels.includes?.(l));
    const stale = existing && (!show || (existing.texture.src !== h.tile) || !sameLevels);
    if ( stale ) { await existing.delete(); existing = null; }
    if ( !show && id ) await behavior.unsetFlag(MODULE_ID, "foundTile");
    if ( show && !existing ) {
      const texture = await foundry.canvas.loadTexture(h.tile);
      const b = region.bounds;
      const box = containFit({ x: b.x, y: b.y, width: b.width, height: b.height }, { width: texture?.width, height: texture?.height });
      if ( !box ) return;
      const [tile] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: h.tile }, ...box, hidden: false, levels, elevation: region.elevation?.bottom ?? 0 }]);
      await behavior.setFlag(MODULE_ID, "foundTile", tile.id);
    }
  } catch(err) {
    log.warn("found tile:", err.message);
  } finally {
    tileBusy.delete(behavior.uuid);
  }
}

/* -------------------------------------------- */
/*  Un mur caché                                */
/* -------------------------------------------- */

/** Chez le MJ : un mur caché trouvé est révélé ; recaché (« trouvé » décoché), il reprend ses valeurs d'origine. */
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
  // Le piège d'une porte recaché : ses essais s'effacent.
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
/*  Découverte                                  */
/* -------------------------------------------- */

/** Chez le MJ : l'objet est trouvé par ce personnage — révélé, message, et tous les déplacements de la scène s'arrêtent. */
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
  await spot(thing, finder);
  haltScene(finder.parent);
  Hooks.callAll(`${MODULE_ID}.found`, thing, finder);   // lot 1b: runtime/discovery-ping.mjs (OBJ-47)
}

/* -------------------------------------------- */
/*  Signaler la découverte                      */
/* -------------------------------------------- */

const SPOT_QUERY = `${MODULE_ID}.spot`;

/** Le centre, en pixels de la scène, de ce qui vient d'être trouvé (région, mur ou tuile), ou null. */
function spotCenter(place) {
  if ( !place ) return null;
  if ( place.documentName === "Wall" ) { const [ax, ay, bx, by] = place.c; return { x: (ax + bx) / 2, y: (ay + by) / 2 }; }
  if ( place.documentName === "Tile" ) return { x: place.x + (place.width / 2), y: place.y + (place.height / 2) };
  const b = place.bounds;
  return b ? { x: b.x + (b.width / 2), y: b.y + (b.height / 2) } : null;
}

/**
 * Chez le MJ : ce qui vient d'être trouvé est signalé par un ping chez ceux qui doivent le voir (réglage `discoveryVisibility` : les
 * joueurs du personnage ou toute la table ; le MJ toujours).
 */
async function spot(thing, finder) {
  const owners = game.users.filter(u => !u.isGM && finder.actor?.testUserPermission(u, "OWNER")).map(u => u.id);
  const mark = spottedMark(setting("discoveryVisibility"), owners);
  const point = spotCenter(thing.level);
  if ( !point ) return;
  const payload = { scene: finder.parent.id, ...point };
  for ( const user of game.users.filter(u => u.active && spottedFor(mark, u.id, u.isGM)) ) {
    if ( user.isSelf ) handleSpot(payload);
    else user.query(SPOT_QUERY, payload, { timeout: 5000 }).catch(err => log.warn("spot ping:", err.message));
  }
}

/** Chez chacun : un ping pulse local (pas diffusé) sur ce qui vient d'être trouvé, si cette scène est affichée. */
function handleSpot({ scene, x, y }) {
  if ( !canvas.ready || (canvas.scene?.id !== scene) ) return false;
  canvas.controls.drawPing({ x, y }, { style: CONFIG.Canvas.pings.types.PULSE, user: game.user, size: 2 * canvas.grid.size, duration: 2000, rings: 3 })
    ?.catch?.(() => {});
  return true;
}

/** Les distances d'un objet caché (détection passive, rayon de fouille), écrites en pieds, dans l'unité de cette scène. */
function inSceneUnits(hidden, scene) {
  const h = normalizeHidden(hidden);
  const units = scene?.grid?.units;
  return { ...h, passive: feetToSceneUnits(h.passive, units), radius: feetToSceneUnits(h.radius, units) };
}

/**
 * Chez le MJ : un personnage de joueur a bougé — sa Perception (ou Investigation) passive trouve-t-elle quelque chose ?
 * Rien n'est montré tant que rien n'est trouvé.
 */
async function onMoveToken(token, changes) {
  if ( !isActiveGM() || !playerToken(token) ) return;
  if ( !["x", "y", "elevation", "level"].some(k => k in changes) ) return;
  let found = 0;
  for ( const thing of hiddenThings(token.parent) ) {
    // Distances de l'objet écrites en pieds, comparées dans l'unité de la scène (darsh-loot#1).
    const h = inSceneUnits(thing.hidden, token.parent);
    if ( !passiveFinds(h, thing.distance(token), passiveScore(token.actor, h.skill)) ) continue;
    if ( !reaches(token, thing, h.passive) ) continue;
    await reveal(thing, token);
    found++;
  }
  // 2026-10-28 (retour de l'utilisateur) : trouvé en passant, la table le voit et l'entend aussi — « remarque quelque chose », comme la
  // fouille ; ce qui est trouvé reste dit au seul joueur du personnage (`reveal`).
  if ( found ) await feedbackCard(token, loc("Hidden.FoundCard", { name: token.name }), { kind: "gain", icon: "fa-solid fa-eye",
    sound: SOUNDS.discover, float: loc("Hidden.FloatFound") });
}

/* -------------------------------------------- */
/*  Fouille active                              */
/* -------------------------------------------- */

/**
 * « Fouiller les environs » pour ce token : chez le MJ, chaque objet caché à portée (rayon arrêté par les murs) est testé
 * avec sa compétence, jet caché au joueur ; le joueur ne reçoit que « Vous remarquez … » ou « Vous ne remarquez rien de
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
  // 0.14.5 : ce qui refuserait la fouille se dit avant d'attendre (le MJ revérifie tout ensuite) ; puis le chat, le ping autour du
  // token et, hors combat, la barre de la durée de la fouille — un déplacement l'interrompt.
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

/** La durée d'une fouille, en secondes réelles : le réglage hors combat, rien en combat (l'action suffit). */
const searchDuration = () => ((game.combat?.started === true) ? 0 : Math.max(0, Number(setting("searchDuration")) || 0));

/** 0.16.1 : les deux horloges du délai de fouille (`searchWait`) : temps du monde et temps réel. */
const searchClock = () => ({ world: game.time.worldTime, real: Date.now() });

/** Ce qui refuse la fouille de ce token, en clair (même règle que chez le MJ, `handleSearch`), ou null. */
function searchRefusal(token) {
  const actor = token.actor;
  if ( !actor ) return loc("Refus.Introuvable");
  const issues = engineBudgetIssues(actor, "action");
  if ( issues.length ) return loc("Notice.Refused", { reason: loc(`Hidden.Budget.${issues[0]}`, { name: actor.name }) });
  if ( game.combat?.started === true ) return null;
  const wait = searchWait(actor.getFlag(MODULE_ID, "lastSearch"), searchClock(), setting("searchCooldown"));
  return (wait > 0) ? loc("Notice.Refused", { reason: loc("Hidden.Cooldown", { name: actor.name, minutes: Math.ceil(wait / 60) }) }) : null;
}

/** Le message public « X fouille les environs », et un ping de la taille du rayon de fouille autour du token (vu de tous). */
async function announceSearch(token, aim=null) {
  const text = aim ? loc("Hidden.SearchingTraps", { name: token.name, object: aimName(aim) }) : loc("Hidden.Searching", { name: token.name });
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ token, actor: token.actor }),
    content: `<p><i class="fa-solid fa-magnifying-glass"></i> ${foundry.utils.escapeHTML(text)}</p>`
  });
  pingAround(token);
}

/**
 * Un ping « pulse » autour du token, du diamètre de la fouille. `canvas.ping` le diffuse à tous les clients
 * (client/canvas/board.mjs:1871-1891) ; style et `pull` forcés, pour qu'une touche tenue n'en fasse ni une alerte ni un recentrage.
 */
function pingAround(token) {
  const placeable = token.object;
  if ( !placeable || !canvas.ready ) return;
  const size = Math.max(canvas.grid.size, 2 * sceneSetting("searchRadius", placeable.document.parent) * canvas.dimensions.distancePixels);
  canvas.ping(placeable.center, { style: CONFIG.Canvas.pings.types.PULSE, pull: false, size, duration: 1500, rings: 2 })
    .catch(() => {});
}

/**
 * Hors combat, la durée de la fouille (réglage `searchDuration`, en secondes réelles) : la minuterie du moteur au-dessus du token, vue de
 * toute la table (repli : une barre de progression chez le joueur, ui.notifications `progress`) et un ping toutes les 2,5 s. Rend false si le
 * token a bougé entre-temps (fouille interrompue). En combat, rien à attendre : l'action Fouille suffit.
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

/** Les personnages dont le MJ mène une fouille en ce moment (UUID de l'acteur). */
const searching = new Set();

/**
 * Une fouille à la fois par personnage. Le délai (`lastSearch`) et l'action dépensée ne s'écrivent qu'en cours de route : une
 * seconde demande arrivée pendant la durée de la première (double clic sur le bouton du HUD) passait les mêmes contrôles et
 * lançait une seconde série de jets contre les mêmes objets cachés.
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
  // En combat, la fouille est l'action Observation (PHB 2024) : le moteur dit si elle est possible et la décompte.
  const issues = merged ? [] : engineBudgetIssues(actor, "action");
  if ( issues.length ) throw new Error(loc(`Hidden.Budget.${issues[0]}`, { name: actor.name }));
  // 0.14.4 : hors combat, une fouille prend du temps — délai en minutes de temps du monde (réglage `searchCooldown`), par
  // personnage ; en combat, l'action Fouille suffit.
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
  // 0.17.2 (règles DAS du 2026-10-27) : l'issue se voit et s'entend chez tous — « remarque quelque chose » ou « rien » ; ce qui est
  // trouvé reste dit au seul joueur du personnage (`reveal`).
  await feedbackCard(token, loc(found ? "Hidden.FoundCard" : "Hidden.NothingCard", { name: token.name }), {
    kind: found ? "gain" : "ended", icon: "fa-solid fa-magnifying-glass", sound: found ? SOUNDS.discover : null,
    float: loc(found ? "Hidden.FloatFound" : "Hidden.FloatNothing") });
  await reportSearch(token, rolled, verdicts, aim ? fromUuidSync(aim, { strict: false }) : null, added);
  return { found };
}

/* -------------------------------------------- */
/*  Tout s'arrête                               */
/* -------------------------------------------- */

/**
 * Chez le MJ : tous les déplacements de cette scène s'arrêtent, sur tous les clients. Seul le client qui a lancé un
 * déplacement peut l'arrêter (`TokenDocument#stopMovement`, documents/token.mjs:762) : chacun arrête les siens.
 */
export function haltScene(scene) {
  for ( const user of game.users.filter(u => u.active) ) {
    if ( user.isSelf ) handleHalt({ scene: scene.uuid });
    else user.query(HALT_QUERY, { scene: scene.uuid }, { timeout: 5000 }).catch(err => log.warn("movement halt:", err.message));
  }
}

/** Chez chacun : arrêter les marches du moteur et les déplacements qu'on a lancés sur cette scène. */
function handleHalt({ scene: uuid }, { user=null }={}) {
  // Seul un MJ arrête les déplacements des autres (haltScene) ; d'un joueur, la requête tombe.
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
/*  Gestes : HUD du token, menu du moteur        */
/* -------------------------------------------- */

/** Bouton « Fouiller les environs » dans le HUD de son propre token (joueur ou MJ), hors combat comme en combat. */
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

/** Entrée « Fouiller les environs » du menu contextuel du moteur, sur son propre token. */
function onTokenMenu(entries, { token, target }) {
  if ( !token || (target?.document ?? target) !== (token?.document ?? token) ) return;
  if ( setting("searchMenu") === false ) return;
  const doc = token.document ?? token;
  entries.push({ icon: "fa-solid fa-magnifying-glass", label: loc("Hidden.Search"), run: () => requestSearch(doc) });
}

/* -------------------------------------------- */
/*  Raccourci de barre                          */
/* -------------------------------------------- */

/**
 * La macro « Fouiller les environs » : pour le token contrôlé du personnage (celui que la barre passe en `actor`), sinon son token
 * sur la scène, sinon le token contrôlé.
 */
export const SEARCH_MACRO_COMMAND = [
  `const api = game.modules.get("${MODULE_ID}")?.api;`,
  "if ( !api?.search ) return;",
  "const who = actor ?? game.user.character ?? null;",
  "const mine = canvas.tokens?.controlled.find(t => !who || (t.actor === who));",
  "return api.search(mine ?? who?.getActiveTokens(false, true)[0] ?? token ?? null);"
].join("\n");

/**
 * Chez le MJ actif, réglage `searchMacro` coché : crée une fois la macro de monde « Fouiller les environs », visible des joueurs,
 * qu'on glisse dans une barre (barre de macros, Barre de DAS · UI). Décocher le réglage ne la supprime pas.
 */
let searchMacroPublication = null;

export async function publishSearchMacro() {
  if ( !isActiveGM() || !setting("searchMacro") ) return null;
  if ( searchMacroPublication ) return searchMacroPublication;
  searchMacroPublication = (async () => {
    const existing = game.macros.find(m => m.getFlag(MODULE_ID, "searchMacro"));
    if ( existing ) return existing;
    return Macro.implementation.create({
      name: loc("Hidden.Search"), type: "script", scope: "global", img: "icons/tools/scribal/magnifying-glass.webp",
      command: SEARCH_MACRO_COMMAND, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
      flags: { [MODULE_ID]: { searchMacro: true } }
    });
  })();
  try { return await searchMacroPublication; }
  finally { searchMacroPublication = null; }
}

/* -------------------------------------------- */
/*  Réglages d'un mur caché                     */
/* -------------------------------------------- */

/** Champs « caché » ajoutés à la fenêtre de configuration d'un mur (porte secrète ou mur éthéré), chez le MJ. */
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
/*  Inscription                                 */
/* -------------------------------------------- */

export function registerHiddenInit() {
  CONFIG.queries[SEARCH_QUERY] = handleSearch;
  CONFIG.queries[HALT_QUERY] = handleHalt;
  CONFIG.queries[SPOT_QUERY] = (data, { user=null }={}) => {
    if ( user && !user.isSelf && !user.isGM ) return false;
    return handleSpot(data);
  };
}

export function registerHidden() {
  route("updateRegionBehavior", "hidden zone", onUpdateBehavior);
  route("createRegionBehavior", "hidden zone", behavior => {
    if ( !isActiveGM() || !isDasZone(behavior) ) return;
    syncFoundTile(behavior);
    syncRegion(behavior.parent);
  });
  route("canvasReady", "found tiles", () => {
    if ( !isActiveGM() ) return;
    for ( const region of canvas.scene?.regions ?? [] ) {
      for ( const behavior of region.behaviors ) if ( isDasZone(behavior) ) syncFoundTile(behavior);
    }
  });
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
  publishSearchMacro().catch(err => log.warn("Search the surroundings macro:", err.message));
}

/** Pour les fonctions de test (runtime/testing.mjs). */
export { reveal, onMoveToken as passiveCheck };
