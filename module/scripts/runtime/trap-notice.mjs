/**
 * Lot 5d (TRP-102): the one message about trap tokens — once per world, at the first load by an active GM, to the GMs only: how many
 * there are and on which scenes, that they work as before, where « Replace this token with a zone trap… » is, and the copies kept of
 * tokens already replaced. Nothing is changed on any trap. A world with no trap token gets no message, and none later.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { sceneTrapTokens } from "../adapter/trapped.mjs";
import { trapBackups } from "../adapter/trap-backup.mjs";

const TOLD = "trapTokensTold";

/** At `init`: the hidden world setting that remembers the message. */
export function registerTrapNoticeInit() {
  game.settings.register(MODULE_ID, TOLD, { scope: "world", config: false, type: Boolean, default: false });
}

/** At `ready`, once per world. Resolves to true when the message was sent. */
export async function tellTrapTokens() {
  if ( !game.users.activeGM?.isSelf || game.settings.get(MODULE_ID, TOLD) ) return false;
  const scenes = game.scenes.map(scene => ({ name: scene.name, count: sceneTrapTokens(scene).length })).filter(s => s.count);
  const copies = game.scenes.map(scene => trapBackups(scene).map(b => ({ name: b.name, scene: scene.name }))).flat();
  const total = scenes.reduce((sum, s) => sum + s.count, 0);
  // Sent already by a GM who left before noting it: noted only. (Two GMs' clients within the same second are not told apart.)
  const send = ((total + copies.length) > 0) && ![...game.messages.values()].some(m => m.getFlag?.(MODULE_ID, "trapNotice"));
  if ( send ) {
    const escape = foundry.utils.escapeHTML;
    const list = rows => `<ul>${rows.map(r => `<li>${escape(r)}</li>`).join("")}</ul>`;
    const tokens = total ? `<p>${escape(loc("TrapNotice.Count", { count: total }))}</p>${list(scenes.map(s => loc("TrapNotice.Scene", s)))}`
      + `<p>${escape(loc("TrapNotice.Works"))}</p><p>${escape(loc("TrapNotice.Where"))}</p>` : "";
    const kept = copies.length ? `<p>${escape(loc("TrapNotice.Copies"))}</p>${list(copies.map(c => loc("TrapNotice.Copy", c)))}` : "";
    await ChatMessage.implementation.create({
      whisper: game.users.filter(u => u.isGM).map(u => u.id), speaker: { alias: loc("TrapDelete.Speaker") },
      flags: { [MODULE_ID]: { trapNotice: true } },
      content: `<p><strong>${escape(loc("TrapNotice.Title"))}</strong></p>${tokens}${kept}`
    });
  }
  // Written after the message: a failed message is tried again at the next load, rather than lost.
  await game.settings.set(MODULE_ID, TOLD, true);
  log.info(`trap tokens: ${total} on ${scenes.length} scene(s), ${copies.length} copy(ies) kept${send ? ", the GMs told" : ""}`);
  return send;
}
