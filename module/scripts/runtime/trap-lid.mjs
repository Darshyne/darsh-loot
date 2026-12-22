/**
 * TRP-113: a chest's trap goes off, its lid closes — the windows of those who search it close on every client. Told to each client, not
 * read from the trap's own update: set off twice at the same world time, that update changes nothing and Foundry sends none.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { LootWindow } from "../apps/loot-window.mjs";

const LID_QUERY = `${MODULE_ID}.closeLid`;

/** Here: the windows of those who search this container. A locked one shows only its lock: kept. */
export function closeLidHere(uuid) {
  const doc = fromUuidSync(uuid, { strict: false });
  if ( !doc || doc.system?.locked ) return;
  for ( const app of [...LootWindow.open.values()] ) if ( (app.source.doc === doc) && app.looter ) app.close();
}

/** At a GM's: on every client. */
export function closeLid(uuid) {
  for ( const user of game.users.filter(u => u.active) ) {
    if ( user.isSelf ) closeLidHere(uuid);
    else user.query(LID_QUERY, { uuid }, { timeout: 5000 }).catch(err => log.warn("chest windows not closed:", err.message));
  }
}

export function registerTrapLid() {
  CONFIG.queries[LID_QUERY] = ({ uuid }, { user }) => {
    if ( user.isGM ) closeLidHere(uuid);
    return true;
  };
}
