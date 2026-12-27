/**
 * The trap of a container opened in free mode (lot 6, TRP-58). The opener is the player's assigned character: when it has a token on
 * the scene, the trap goes off on that token exactly as for any opener (runtime/traps.mjs `springTrap`); with no token, nothing goes off
 * by itself — the active GM is told and decides (set it off, or not), and the container opens only once the GM has answered (review of
 * lot 6, point 3). Kept apart from runtime/traps.mjs, which it only calls.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { askGM, freeReceiverFor, freePending } from "./take.mjs";
import { springNow, fireNow, wentOff, trapArmed } from "./traps.mjs";
import { trapPlaying } from "./trap-playing.mjs";
import { victimsByHand } from "./trap-by-hand.mjs";
import { trapHandle, anyKnown, trapMasked } from "../adapter/trapped.mjs";
import { freeSource } from "../adapter/free-mode.mjs";
import { resolveSource } from "../adapter/sources.mjs";
import { triggersOn } from "../core/traps.mjs";

const FREE_SPRING_QUERY = `${MODULE_ID}.freeSpring`;

/** How long a player's client waits for the GM's choice (the GM may be busy at the table). */
const DECISION_WAIT_MS = 600000;

const asHandle = x => ((x?.kind && x.doc) ? x : trapHandle(x));

/** Would this trap go off for an opener at this moment? (not a zone trap, not out of play, armed, set for this moment) */
const wouldFire = (h, moment) => !!h && (h.kind !== "zone") && !trapMasked(h) && trapArmed(h) && triggersOn(h.trap, moment);

/* -------------------------------------------- */
/*  At the GM                                   */
/* -------------------------------------------- */

/**
 * At the GM, for handleUnlock (review 2, point 4): the trap of a lock opened or failed in free mode, without making the unlock's answer
 * wait for the GM's window. A token: as before, awaited. A character: the decision runs on; the container is marked as waiting
 * (`freePending`) at once, so nothing is taken from it meanwhile, and the player's open joins the same decision.
 * @returns {Promise<boolean|"pending">}  the lid stays closed (TRP-113): the trap goes off, or the GM is deciding
 */
export async function springAfterLock(target, looter, moment) {
  const token = tokenFor(asHandle(target), looter);
  if ( token ) return springNow(target, token, moment);
  springFor(target, looter, moment).catch(err => log.warn("free-mode trap after the lock:", err.message));
  return freePending.has(asHandle(target)?.doc?.uuid) ? "pending" : false;
}

/** The token that takes the trap: the opener itself, or a token of this character on the scene, linked or not. Null: none. */
const tokenFor = (h, looter) => ((looter instanceof Actor) ? (h?.scene?.tokens.find(t => t.actorId === looter.id) ?? null) : looter);

/**
 * At the GM: the trap of this container, opened (or failed to pick) by `looter`. A token: as for any opener. A character with no
 * linked token: a token of it on the scene (an unlinked one) takes the trap like any opener; with none at all (free mode), the GM is
 * asked and nothing goes off meanwhile — this waits for the answer. Returns true as soon as the trap goes off (TRP-113: not once it
 * is played, and whatever happens while it is).
 * @param {RegionBehavior|object} target  The trapped container, or its handle.
 * @param {TokenDocument|Actor} looter
 * @param {"open"|"pick"} moment
 */
export async function springFor(target, looter, moment) {
  const h = asHandle(target);
  if ( !h ) return false;
  const token = tokenFor(h, looter);
  if ( token ) return springNow(h, token, moment);
  if ( !wouldFire(h, moment) ) return false;
  return decideInTurn(h, looter, moment);
}

/** Per trap, the GM's decisions in progress: a second opener waits for the first answer, then is asked if the trap is still armed. */
const queues = new Map();

/** Per trap, opener and moment, the decision already asked (review 2, point 6): a repeated request joins it, no second window. */
const asked = new Map();

function decideInTurn(h, actor, moment) {
  const once = `${h.uuid}|${actor.id}|${moment}`;
  if ( asked.has(once) ) return asked.get(once);
  const decision = decideQueued(h, actor, moment);
  asked.set(once, decision);
  decision.then(() => asked.delete(once));
  return decision;
}

function decideQueued(h, actor, moment) {
  const key = h.uuid;
  const behind = queues.has(key);
  if ( behind ) log.info(`trap ${h.name || h.kind}: ${actor.name} opened it too, in free mode — asked after the GM's current answer`);
  const container = h.doc?.uuid ?? key;
  freePending.add(container);
  const run = (queues.get(key) ?? Promise.resolve()).then(() => {
    const fresh = asHandle(h.doc) ?? h;
    return wouldFire(fresh, moment) ? askGMToDecide(fresh, actor, moment) : false;
  });
  const tail = run.catch(err => { log.warn("free-mode trap:", err.message); return false; });
  queues.set(key, tail);
  tail.then(() => {
    if ( queues.get(key) !== tail ) return;
    queues.delete(key);
    freePending.delete(container);
  });
  return tail;
}

/**
 * The GM decides: set the trap off (with no opener: the character has no token) or leave it armed. Set off, it strikes at once, as the GM's
 * own « Set off » (TRP-172): the creatures in its effect area, or, set to « the opener and their neighbours », the creatures around the
 * container (adapter/trap-targets.mjs `trapTargets`); set to « the opener alone », the GM's targets or the creature clicked — given up,
 * the trap stays armed.
 */
async function askGMToDecide(h, actor, moment) {
  const esc = text => foundry.utils.escapeHTML(String(text ?? ""));
  const container = h.name || loc("TrappedTrap.ThisContainer");
  const choice = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "das-themed"],
    window: { title: loc("FreeMode.TrapTitle"), icon: "fa-solid fa-burst" },
    content: `<p>${esc(loc((moment === "pick") ? "FreeMode.TrapTextPick" : "FreeMode.TrapText", { name: actor.name, container }))}</p>
      <p class="hint">${esc(loc("FreeMode.TrapFireNote"))}</p>`,
    buttons: [
      { action: "fire", label: loc("FreeMode.TrapFire"), icon: "fa-solid fa-burst" },
      { action: "hold", label: loc("FreeMode.TrapHold"), icon: "fa-solid fa-hand", default: true }
    ],
    rejectClose: false
  });
  log.info(`trap ${h.name || h.kind}: opened in free mode by ${actor.name} with no token — the GM chose « ${choice ?? "hold"} »`);
  if ( choice !== "fire" ) return false;
  const targets = await victimsByHand(h);
  return (targets === null) ? false : fireNow(h, null, { gm: true, choice: { targets } });
}

/** At the GM: a player opens this trapped container in free mode. The GM checks free mode, the container and the opener itself. */
async function handleFreeSpring({ target }, { user }) {
  const source = resolveSource({ kind: "container", uuid: target });
  if ( !source?.exists() || !freeSource(source, user) ) throw new Error(loc("Refus.Introuvable"));
  if ( source.locked() ) throw new Error(loc("Lock.Locked"));   // review 2, point 6: the lid of a locked container does not open
  if ( trapPlaying(asHandle(source.doc)) ) return { fired: false, playing: true };   // TRP-113
  const fired = await springFor(source.doc, freeReceiverFor(source, user), "open");
  return { fired, playing: !fired && trapPlaying(asHandle(source.doc)) };   // another opener set it off meanwhile
}

/* -------------------------------------------- */
/*  At the player                               */
/* -------------------------------------------- */

/**
 * At the player, in free mode: tell the GM a trapped container is being opened, and wait for the GM's answer before opening (the GM
 * decides who opened and what happens). With no GM connected, askGM says so and the container opens with nothing to take.
 */
export async function requestFreeSpring(target) {
  const h = asHandle(target);
  const fires = wouldFire(h, "open");
  if ( !fires && !(wentOff(h) && game.users.activeGM) ) return null;
  const notice = (game.user.isGM || !fires) ? null : ui.notifications.info(loc("FreeMode.TrapWait"), { permanent: true });
  try { return await askGM(FREE_SPRING_QUERY, handleFreeSpring, { target: h.doc?.uuid ?? h.uuid }, { timeout: DECISION_WAIT_MS }); }
  finally { if ( notice ) ui.notifications.remove?.(notice); }
}

/**
 * At the player, with no token at hand (free mode, a door opened from afar), before opening a container or a door whose trap is spotted and armed for one of these moments:
 * open anyway, or give up. Disarming needs a token (runtime/traps.mjs `requestDisarm`): the GM deals with it. True: open.
 */
export async function freeTrapGate(target, moments=["open"]) {
  const h = asHandle(target);
  if ( !h || !anyKnown(h) || !trapArmed(h) || !moments.some(m => triggersOn(h.trap, m)) ) return true;
  const name = foundry.utils.escapeHTML(h.name || loc(h.wall ? "TrappedTrap.ThisDoor" : "TrappedTrap.ThisContainer"));
  const choice = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "das-themed"],
    window: { title: loc("TrappedTrap.GateTitle"), icon: "fa-solid fa-burst" },
    content: `<p>${loc("TrappedTrap.GateText", { name })}</p>`,
    buttons: [
      { action: "open", label: loc("TrappedTrap.GateOpen"), icon: "fa-solid fa-triangle-exclamation" },
      { action: "cancel", label: loc("TrapZone.ConfirmNo"), default: true }
    ],
    rejectClose: false
  }).catch(err => { log.warn("free-mode trap gate:", err.message); return null; });
  return choice === "open";
}

export function registerFreeTrapInit() {
  CONFIG.queries[FREE_SPRING_QUERY] = handleFreeSpring;
}
