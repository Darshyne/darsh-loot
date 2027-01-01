/**
 * TRP-159: the line of a trap that acts each round. It is an event of the Core's initiative (its §250), not a combatant: no token nor
 * actor, so no creature rule reads it, the Core's veto on trap tokens (TRN-161) is not touched, and no turn marker lands on a hidden trap.
 *
 * The active GM keeps the lines of a scene's running combat in step with its traps (`syncLines`): when a combat starts, a trap is
 * changed, placed, removed, put out of play or rearmed by its delay. Hidden from the players, the trap has a hidden line, which Foundry's
 * tracker and the Combat UI show to the GM alone; spotted, the same line shows with its name. The lines go with their combat.
 *
 * At its turn the trap strikes whoever is in its effect, at once, then the turn passes; with nobody there, nothing happens and nothing is
 * said. Any other line (left by a combat started before TRP-151) is played once as before.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { perScene } from "./coalesce.mjs";
import { engineCombatEvents, engineEventKey, EVENT_TURN_HOOK } from "../adapter/engine.mjs";
import { trapHandle, trapMasked, anyKnown, sceneTrapTokens, isTrapToken } from "../adapter/trapped.mjs";
import { trapReplacing } from "../adapter/trap-backup.mjs";
import { combatOn, roundTargets, LINE_KEY as KEY } from "../adapter/trap-rounds.mjs";
import { actsEachRound, hasLine, lineOf, linePlan, someoneElse } from "../core/trap-rounds.mjs";
import { stillImage } from "./trap-images.mjs";
import { tokenState } from "./trap-token-state.mjs";
import { armedNow, fireTrap, resolveTrap } from "./traps.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;
/** The trap of a line, by uuid; null for any other combatant. */
const trapOf = combatant => { const key = engineEventKey(combatant); return key?.startsWith(KEY) ? key.slice(KEY.length) : null; };

/** The combats this client has seen started. */
const started = new Set();
/** Those that have just started, by id, with the scenes whose traps have not had their first turn yet (it may already be past). */
const fresh = new Map();
/** The traps whose initiative was changed in their window since the last pass. */
const retimed = new Set();

const active = h => hasLine(h, { masked: trapMasked(h), armed: armedNow(h) });

const wantedLine = h => lineOf({ uuid: h.uuid, name: h.name || loc("PointTargets.Trap"), img: stillImage(h, tokenState(h)),
  initiative: h.trap.initiative, known: anyKnown(h), noImage: h.trap.noImage });

/** The lines of this scene's trap tokens in a combat. */
const linesOf = (api, combat, scene) => api.events(combat).map(c => ({ combatant: c, trap: trapOf(c) }))
  .filter(l => l.trap?.startsWith(`${scene.uuid}.Token.`))
  .map(({ combatant: c, trap }) => ({ id: c.id, trap, name: c.name, img: c.img, initiative: c.initiative, hidden: c.hidden === true }));

/** The scene's traps, their lines in its running combat. Any other combat holds none of them. */
async function syncNow(scene) {
  const api = engineCombatEvents();
  if ( !api || !game.scenes.has(scene.id) ) return;
  const now = combatOn(scene);
  const wanted = now ? sceneTrapTokens(scene).map(trapHandle).filter(active).map(wantedLine) : [];
  const late = new Set(retimed), first = now?.combatant?.id;
  for ( const combat of [...game.combats] ) {
    const plan = linePlan((combat === now) ? wanted : [], linesOf(api, combat, scene), late);
    for ( const id of plan.remove ) await api.removeEvent(id, combat);
    if ( plan.update.length ) await combat.updateEmbeddedDocuments("Combatant", plan.update.map(u => ({ _id: u.id, ...u.changes })));
    for ( const line of plan.add ) {
      const { trap, ...shown } = line;
      await api.addEvent({ combat, ...shown, rounds: null, key: KEY + trap, data: { trap } });
    }
  }
  for ( const uuid of late ) if ( uuid.startsWith(`${scene.uuid}.`) ) retimed.delete(uuid);
  if ( now && fresh.get(now.id)?.delete(scene.id) ) await playPassed(now, scene, first);
}

const queued = perScene(async scene => {
  try { await syncNow(scene); }
  catch(err) { log.warn("trap lines in the tracker:", err.message); }
});

/** Bring the lines of this scene's combat in step with its traps. The active GM's client only; the last call's end is awaited. */
export const syncLines = scene => ((isActiveGM() && scene) ? queued(scene) : Promise.resolve());

/**
 * The combat has just started, on the first combatant that was there: a trap whose line comes before it would lose its first round. Its
 * turn is played now; the turn itself is not moved.
 */
async function playPassed(combat, scene, first) {
  // The Core plays a line that is itself the first turn; a turn already passed by hand is the GM's.
  if ( (combat.round !== 1) || (combat.combatant?.id !== first) || trapOf(combat.combatant) ) return;
  for ( const combatant of combat.turns.slice(0, combat.turns.findIndex(c => c.id === first)) ) {
    const uuid = trapOf(combatant);
    if ( uuid?.startsWith(`${scene.uuid}.Token.`) ) await actNow(trapHandle(fromUuidSync(uuid, { strict: false })));
  }
}

/** A trap that acts each round strikes whoever is in its effect; nobody there, nothing at all. */
async function actNow(h) {
  if ( !h || !active(h) ) return false;
  const { setter, targets } = roundTargets(h);
  if ( !targets.length ) { log.info(`trap ${h.name}: its turn, nobody in its effect`); return false; }
  return fireTrap(h, setter, { choice: { targets } });
}

/* -------------------------------------------- */
/*  Its turn                                    */
/* -------------------------------------------- */

async function onEventTurn({ combat, combatant, data }={}) {
  if ( !isActiveGM() || !data?.trap ) return;
  // Lot 5d: a trap token replaced by a zone trap since keeps its turn, under the zone trap.
  const h = trapHandle(fromUuidSync(data.trap, { strict: false }) ?? trapReplacing(data.trap));
  if ( !h ) { log.warn(`trap ${data.trap}: gone, its turn is skipped`); return passTurn(combat, combatant); }
  const triggerer = data.triggerer ? fromUuidSync(data.triggerer, { strict: false }) : null;
  try { await (actsEachRound(h) ? actNow(h) : resolveTrap(h, triggerer)); }
  catch(err) { log.warn("trap:", err.message); }
  finally { await passTurn(combat, combatant); }
}

/**
 * The trap's turn is over: the next one — if the combat is still there and it is still the trap's turn. A GM who ends the combat
 * while the trap is being played used to make the turn pass on a combat that no longer exists (a console error; seen on the bench,
 * 2026-11-26). Never throws.
 */
async function passTurn(combat, combatant) {
  if ( !combat || !game.combats.get(combat.id) || (combat.combatant?.id !== combatant?.id) ) return;
  const api = engineCombatEvents();
  const turns = combat.turns.map(c => ({ event: !!api?.isEvent(c), defeated: c.isDefeated === true }));
  if ( !someoneElse(turns, combat.settings?.skipDefeated === true) ) return log.info("trap: nobody left to play after its turn, it does not pass");
  try { await combat.nextTurn(); }
  catch(err) { log.warn("trap: its turn could not be passed —", err.message); }
}

/* -------------------------------------------- */
/*  When to look again                          */
/* -------------------------------------------- */

/** The scenes a combat is about. */
const scenesOf = combat => [...new Set([combat.scene, ...combat.combatants.map(c => game.scenes.get(c.sceneId))].filter(Boolean))];

function onUpdateCombat(combat) {
  if ( !combat.started ) { started.delete(combat.id); return; }
  if ( started.has(combat.id) ) return;
  started.add(combat.id);
  const scenes = scenesOf(combat);
  if ( isActiveGM() ) fresh.set(combat.id, new Set(scenes.map(s => s.id)));   // any other GM would play them again on becoming the active one
  for ( const scene of scenes ) syncLines(scene);
}

const touchesTrap = changes => foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.trap`);

function onUpdateToken(token, changes) {
  const named = ("name" in changes) || ("texture" in changes);
  if ( !touchesTrap(changes) && !(named && isTrapToken(token)) ) return;
  if ( foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.trap.initiative`) ) retimed.add(token.uuid);
  syncLines(token.parent);
}

export function registerTrapRounds() {
  const LABEL = "trap: its line in the tracker";
  for ( const combat of game.combats ) if ( combat.started ) started.add(combat.id);
  route(EVENT_TURN_HOOK, "trap: its turn in the initiative", onEventTurn);
  route("updateCombat", LABEL, onUpdateCombat);
  route("createCombat", LABEL, onUpdateCombat);
  // The first combatant of another scene in a combat tied to none.
  route("createCombatant", LABEL, c => { if ( c.parent.started && c.sceneId ) syncLines(game.scenes.get(c.sceneId)); });
  route("deleteCombat", LABEL, combat => { started.delete(combat.id); fresh.delete(combat.id); });
  route("updateToken", LABEL, onUpdateToken);
  route("createToken", LABEL, token => { if ( isTrapToken(token) ) syncLines(token.parent); });
  route("deleteToken", LABEL, token => { if ( isTrapToken(token) ) syncLines(token.parent); });
  route("updateRegion", LABEL, (region, changes) => { if ( "hidden" in changes ) syncLines(region.parent); });   // out of play by a region
  route("updateWorldTime", LABEL, () => { for ( const combat of game.combats ) if ( combat.started ) scenesOf(combat).forEach(syncLines); });   // rearmed by its delay
  for ( const combat of game.combats ) if ( combat.started ) scenesOf(combat).forEach(syncLines);   // changed while no GM was there
}
