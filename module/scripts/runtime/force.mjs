/**
 * « Do it anyway » (suite rule, lot 1 of 2026-11-27): a gesture the GM client refuses for a reason the table may override (too
 * far, a wall in the way) comes back with the mark of core/force.mjs. The player then reads the reason in a warning window and
 * may send the gesture again, forced; the GM is told which rule was overridden, by whom.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { isForceable, plainReason } from "../core/force.mjs";
import { askGM } from "./take.mjs";
import { tellGMs } from "./feedback.mjs";

/** The warning window: the reason, « do it anyway » or give up. Resolves to true when the player forces. */
export async function confirmForce(reason) {
  const escape = foundry.utils.escapeHTML;
  return !!(await foundry.applications.api.DialogV2.confirm({
    classes: ["dlo-loot", "das-themed"],
    window: { title: loc("Force.Title"), icon: "fa-solid fa-triangle-exclamation" },
    content: `<p class="dlo-force-reason">${escape(reason)}</p><p>${loc("Force.Question")}</p>`,
    yes: { label: loc("Force.Anyway"), icon: "fa-solid fa-hand-fist" },
    no: { label: loc("Force.GiveUp"), default: true },
    rejectClose: false
  }));
}

/**
 * What a forced gesture does first (2026-12-23: a chest only looked at from afar is opened, runtime/open.mjs): each step gets the
 * request's payload once the player has chosen « do it anyway », before the forced request is sent; false gives the gesture up.
 */
const beforeForced = [];
export const onForced = step => { beforeForced.push(step); };

/**
 * `askGM`, for a request whose handler throws forceable refusals: on such a refusal the player is asked, and the request is
 * sent again with `force: true`. Any other refusal is shown as usual.
 */
export async function askForce(name, handler, payload, options={}) {
  let reason = null;
  const answer = await askGM(name, handler, payload, { ...options, onRefusal: err => {
    if ( !isForceable(err.message) ) return false;
    reason = plainReason(err.message);
    return true;
  } });
  if ( reason === null ) return answer;
  if ( !(await confirmForce(reason)) ) return null;
  for ( const step of beforeForced ) if ( !(await step(payload)) ) return null;
  return askGM(name, handler, { ...payload, force: true }, options);
}

/**
 * A whispered note to the GMs that `user` overrode a rule — what was done, and the reason that was set aside. A GM's own is not told,
 * unless `gm`: a GM's gesture on a trap, which the other GMs must know of. That one is a notification: every client receives a whisper, and
 * it names the trap.
 */
export function tellForced(user, what, reason, { gm=false }={}) {
  if ( !reason || (user?.isGM && !gm) ) return null;
  const text = loc("Force.Told", { user: user.name, what, reason });
  if ( gm ) { tellGMs(text); return null; }
  return ChatMessage.implementation.create({
    content: `<p><i class="fa-solid fa-triangle-exclamation"></i> ${foundry.utils.escapeHTML(text)}</p>`,
    whisper: game.users.filter(u => u.isGM).map(u => u.id),
    flags: { [MODULE_ID]: { forced: true } }
  });
}
