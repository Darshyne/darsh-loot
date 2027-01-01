/**
 * Treasure roll on first search (SPEC §3.1, step 2): the active GM rolls once per corpse,
 * the result is remembered on the actor (`flags.darsh-loot.rolled`, in the delta of an unlinked token).
 */
import { MODULE_ID, setting, log } from "../shared.mjs";
import { searchableCorpse } from "../adapter/dnd5e.mjs";
import { isRolled, rollTreasure } from "../adapter/treasure.mjs";
import { livingNPC } from "../adapter/theft.mjs";
import { heldBy, keepSpecialWeapons } from "../adapter/end-loot.mjs";

const ROLL_QUERY = `${MODULE_ID}.roll`;

/** Rolls in progress on the GM side, by token UUID: two simultaneous searches make only one. */
const pending = new Map();

/** Before opening the window: make sure the corpse has been rolled. Never throws. */
export async function ensureRolled(corpse) {
  if ( !setting("autoTreasure") || !corpse.actor || isRolled(corpse.actor) ) return;
  const gm = game.users.activeGM;
  if ( !gm ) return;
  try {
    if ( gm.isSelf ) await handleRoll({ corpse: corpse.uuid });
    else await gm.query(ROLL_QUERY, { corpse: corpse.uuid }, { timeout: 15000 });
  } catch(err) {
    log.warn("could not roll treasure:", err.message);
  }
}

/** On the GM side. A dead NPC (search) or a living one (pickpocketing, §3.3): the treasure rolled while alive is not rolled twice. */
async function handleRoll({ corpse: uuid }, { user=null }={}) {
  const corpse = fromUuidSync(uuid);
  if ( !corpse?.actor || !(searchableCorpse(corpse) || livingNPC(corpse)) || isRolled(corpse.actor) ) return null;
  // Lot 3: a corpse held for the end-of-combat loot is rolled when the GM validates, not at the first search.
  if ( heldBy(corpse) ) return null;
  // From a player: only if the GM has left automatic rolling, and with a creature of theirs on the scene; the contents are not
  // returned to them (they see it by opening, like everyone).
  if ( user && !user.isSelf && !user.isGM ) {
    if ( !setting("autoTreasure") || !corpse.parent?.tokens.some(t => t.actor?.testUserPermission(user, "OWNER")) ) {
      log.warn(`treasure roll query from ${user.name} refused for ${corpse.name}`);
      return null;
    }
    await handleRoll({ corpse: uuid });
    return true;
  }
  if ( !pending.has(uuid) ) {
    // Lot 3: « keep the special weapon » holds for a corpse searched without the end-of-combat step too.
    const before = (setting("keepSpecial") && searchableCorpse(corpse)) ? keepSpecialWeapons(corpse.actor).catch(() => 0) : Promise.resolve(0);
    const run = before.then(() => rollTreasure(corpse.actor, { pockets: setting("pockets") }))
      .then(result => { log.info(`treasure of ${corpse.name}:`, result); return result; })
      .finally(() => pending.delete(uuid));
    pending.set(uuid, run);
  }
  return pending.get(uuid);
}

export function registerTreasure() {
  CONFIG.queries[ROLL_QUERY] = handleRoll;
}
