/**
 * TRP-172: what a GM's own « Set off » needs before and after the trap goes off (runtime/traps.mjs `gmFire`), in a combat or out of one:
 * - a trap that hits « whoever sets it off » strikes the creatures the GM targets already, else the one the GM clicks; given up (right
 *   click, Escape, another scene), nothing happened and the trap stays armed;
 * - with nobody to strike, the chat says it went off all the same, as for a trap set off by anything else (TRP-197).
 * The rules are pure: core/trap-by-hand.mjs. Free mode (runtime/free-trap.mjs) goes the same way: its opener has no token.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { asksWho } from "../core/trap-by-hand.mjs";
import { strikesWithArea } from "../core/trap-attack-area.mjs";
import { isHazard } from "../core/hazards.mjs";
import { tokenArea } from "../adapter/trap-attack-area.mjs";
import { isTrapToken, ownTrapName, publicTrapName, spottedBefore } from "../adapter/trapped.mjs";
import { engineObjectToken } from "../adapter/engine.mjs";
import { pickCreature } from "./pick.mjs";

const isCreature = doc => !isTrapToken(doc) && !engineObjectToken(doc);

/**
 * The creatures a trap set off by hand strikes, when the trap cannot say it itself.
 * @param {object} h  the trap's handle (adapter/trapped.mjs)
 * @returns {Promise<TokenDocument[]|null|undefined>}  undefined: the trap says it, or launches nothing (TRP-111); null: given up, nothing
 *   goes off; `[]`: the GM is not viewing its scene, nobody can be pointed at
 */
export async function victimsByHand(h) {
  if ( !h.trap.actor ) return undefined;
  const area = strikesWithArea(h.trap) && !!tokenArea(h.token, h.trap.activity);
  if ( !asksWho({ hazard: isHazard(h.trap), zone: !!h.effectRegion, area, around: h.trap.effectMode === "openerAround" }) ) return undefined;
  if ( !canvas?.ready || (canvas.scene !== h.scene) ) {
    log.warn(`trap ${h.name || h.kind}: this GM is not viewing its scene, no creature can be pointed at`);
    return [];
  }
  const targeted = [...game.user.targets].map(t => t.document).filter(isCreature);
  if ( targeted.length ) return targeted;
  const picked = await pickCreature("Pick.PromptVictim", token => isCreature(token.document));
  return picked ? [picked.document] : null;
}

/**
 * The name the players read on the card of a trap that goes off, or null: « Trap ». One they had spotted has its real name (TRP-177); any
 * other is a chest by the chest's name, a hazard by its own.
 */
export function publicOwnName(h) {
  const own = (!isHazard(h.trap) && spottedBefore(h)) ? ownTrapName(h) : "";
  if ( own ) return own;
  const name = publicTrapName(h);
  return (name === loc("TrapZone.ThisTrap")) ? null : name;
}

/**
 * It went off on nobody: one line under the name the players may read. Always public, whatever this GM's chat mode (TRP-197): a trap that
 * goes off in front of the players is an event of the table.
 */
export function tellNobody(h) {
  return ChatMessage.implementation.create({
    speaker: { alias: publicTitle(h) },
    content: `<p><i class="fa-solid fa-burst"></i> ${foundry.utils.escapeHTML(loc("TrapByHand.Nobody"))}</p>`,
    flags: { [MODULE_ID]: { trapNobody: h.uuid } }
  }, { messageMode: "public" });
}

/** What the players may call this trap at the head of a card: « Trap » while it has no name of its own to show. */
export const publicTitle = h => publicOwnName(h) ?? loc("PointTargets.Trap");
