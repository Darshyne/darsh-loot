/**
 * The trap of a container opened in free mode (lot 6, TRP-58). The opener is the player's assigned character: when it has a token on
 * the scene, the trap goes off on that token exactly as for any opener (runtime/traps.mjs `springTrap`); with no token, nothing goes off
 * by itself — the active GM is told and decides (set it off, or not). Kept apart from runtime/traps.mjs, which it only calls.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { askGM, freeReceiver } from "./take.mjs";
import { springTrap, trapArmed, fireTrap } from "./traps.mjs";
import { trapHandle, anyKnown, trapMasked } from "../adapter/trapped.mjs";
import { freeModeFor } from "../adapter/free-mode.mjs";
import { triggersOn } from "../core/traps.mjs";

const FREE_SPRING_QUERY = `${MODULE_ID}.freeSpring`;

const asHandle = x => ((x?.kind && x.doc) ? x : trapHandle(x));

/** Would this trap go off for an opener at this moment? (not a zone trap, not out of play, armed, set for this moment) */
const wouldFire = (h, moment) => !!h && (h.kind !== "zone") && !trapMasked(h) && trapArmed(h) && triggersOn(h.trap, moment);

/* -------------------------------------------- */
/*  At the GM                                   */
/* -------------------------------------------- */

/**
 * At the GM: the trap of this container, opened (or failed to pick) by `looter`. A token: as for any opener. A character with no token
 * (free mode): the GM is asked, and nothing goes off meanwhile. Returns true when the trap went off now.
 * @param {RegionBehavior|object} target  The trapped container, or its handle.
 * @param {TokenDocument|Actor} looter
 * @param {"open"|"pick"} moment
 */
export async function springFor(target, looter, moment) {
  if ( !(looter instanceof Actor) ) return springTrap(target, looter, moment);
  const h = asHandle(target);
  if ( wouldFire(h, moment) ) askGMToDecide(h, looter);
  return false;
}

/** The traps the GM is being asked about now (one window per trap). */
const asking = new Set();

/** The GM's window: set the trap off (as the GM's own « Fire », no target) or leave it armed. Does not hold the player's gesture. */
function askGMToDecide(h, actor) {
  if ( asking.has(h.uuid) ) return;
  asking.add(h.uuid);
  const esc = text => foundry.utils.escapeHTML(String(text ?? ""));
  const container = h.name || loc("TrappedTrap.ThisContainer");
  foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "das-themed"],
    window: { title: loc("FreeMode.TrapTitle"), icon: "fa-solid fa-burst" },
    content: `<p>${esc(loc("FreeMode.TrapText", { name: actor.name, container }))}</p>`,
    buttons: [
      { action: "fire", label: loc("FreeMode.TrapFire"), icon: "fa-solid fa-burst" },
      { action: "hold", label: loc("FreeMode.TrapHold"), icon: "fa-solid fa-hand", default: true }
    ],
    rejectClose: false
  }).then(choice => {
    log.info(`trap ${h.name || h.kind}: opened in free mode by ${actor.name} with no token — the GM chose « ${choice ?? "hold"} »`);
    if ( choice === "fire" ) return fireTrap(h, null, { gm: true });
    return null;
  }).catch(err => log.warn("free-mode trap:", err.message))
    .finally(() => asking.delete(h.uuid));
}

/** At the GM: a player opened this trapped container in free mode. The GM checks free mode and the opener itself. */
async function handleFreeSpring({ target }, { user }) {
  const h = asHandle(fromUuidSync(target, { strict: false }));
  const scene = h?.scene ?? null;
  if ( !h || !scene || !freeModeFor(scene, user) ) throw new Error(loc("Refus.Introuvable"));
  return { fired: await springFor(h, freeReceiver(scene, user), "open") };
}

/* -------------------------------------------- */
/*  At the player                               */
/* -------------------------------------------- */

/** At the player, in free mode: tell the GM a trapped container was opened (the GM decides who opened and what happens). */
export function requestFreeSpring(target) {
  const h = asHandle(target);
  if ( !h || !wouldFire(h, "open") ) return Promise.resolve(null);
  return askGM(FREE_SPRING_QUERY, handleFreeSpring, { target: h.uuid });
}

/**
 * At the player, in free mode with no token, before opening a container whose trap is spotted and armed for one of these moments:
 * open anyway, or give up. Disarming needs a token (runtime/traps.mjs `requestDisarm`): the GM deals with it. True: open.
 */
export async function freeTrapGate(target, moments=["open"]) {
  const h = asHandle(target);
  if ( !h || !anyKnown(h) || !trapArmed(h) || !moments.some(m => triggersOn(h.trap, m)) ) return true;
  const name = foundry.utils.escapeHTML(h.name || loc("TrappedTrap.ThisContainer"));
  const choice = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "das-themed"],
    window: { title: loc("TrappedTrap.GateTitle"), icon: "fa-solid fa-burst" },
    content: `<p>${loc("TrappedTrap.GateText", { name })}</p>`,
    buttons: [
      { action: "open", label: loc("TrappedTrap.GateOpen"), icon: "fa-solid fa-triangle-exclamation" },
      { action: "cancel", label: loc("TrapZone.ConfirmNo"), default: true }
    ],
    rejectClose: false
  }).catch(() => null);
  return choice === "open";
}

export function registerFreeTrapInit() {
  CONFIG.queries[FREE_SPRING_QUERY] = handleFreeSpring;
}
