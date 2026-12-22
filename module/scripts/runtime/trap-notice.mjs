/**
 * Lot 5d (TRP-102): the one notice about trap tokens — once per world, at the first load by an active GM, to the connected GMs only, in a
 * notification that stays until closed (a whisper would reach every client, with the names of the traps): how many
 * there are and on which scenes, that they work as before, where « Replace this token with a zone trap… » is, and the copies kept of
 * tokens already replaced. Nothing is changed on any trap. A world with no trap token gets no notice, and none later.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { sceneTrapTokens } from "../adapter/trapped.mjs";
import { trapBackups } from "../adapter/trap-backup.mjs";
import { tellGMs } from "./feedback.mjs";

const TOLD = "trapTokensTold";

/** At `init`: the hidden world setting that remembers the notice. */
export function registerTrapNoticeInit() {
  game.settings.register(MODULE_ID, TOLD, { scope: "world", config: false, type: Boolean, default: false });
}

/** At `ready`, once per world. Resolves to true when the GMs were told. */
export async function tellTrapTokens() {
  if ( !game.users.activeGM?.isSelf || game.settings.get(MODULE_ID, TOLD) ) return false;
  const scenes = game.scenes.map(scene => ({ name: scene.name, count: sceneTrapTokens(scene).length })).filter(s => s.count);
  const copies = game.scenes.map(scene => trapBackups(scene).map(b => ({ name: b.name, scene: scene.name }))).flat();
  const total = scenes.reduce((sum, s) => sum + s.count, 0);
  const send = (total + copies.length) > 0;
  if ( send ) {
    const list = rows => `${rows.join(", ")}.`;
    tellGMs([`${loc("TrapNotice.Title")}.`,
      ...(total ? [loc("TrapNotice.Count", { count: total }), list(scenes.map(s => loc("TrapNotice.Scene", s))), loc("TrapNotice.Works"), loc("TrapNotice.Where")] : []),
      ...(copies.length ? [loc("TrapNotice.Copies"), list(copies.map(c => loc("TrapNotice.Copy", c)))] : [])].join(" "), { permanent: true });
  }
  await game.settings.set(MODULE_ID, TOLD, true);
  log.info(`trap tokens: ${total} on ${scenes.length} scene(s), ${copies.length} copy(ies) kept${send ? ", the GMs told" : ""}`);
  return send;
}
