/**
 * Opening a source of loot: what happens before anything is shown or taken (`prepareLoot`), the containers this user only looked
 * at, and the one gate a character's gesture on a container goes through (`openFirst`): a take, sharing its coins, a deposit —
 * from its window or dropped on it on the map. Owner's rule: a trapped chest never opens without its trap first.
 */
import { ensureRolled } from "./treasure.mjs";
import { passHold } from "./end-loot.mjs";
import { ensureContainer } from "./containers.mjs";
import { trapGate, requestSpring } from "./traps.mjs";
import { requestFreeSpring, freeTrapGate } from "./free-trap.mjs";
import { gmOpensAnyway } from "./trap-release.mjs";
import { playForAll, SOUNDS, tellStaysClosed } from "./feedback.mjs";
import { LootWindow } from "../apps/loot-window.mjs";
import { containerSounds } from "../adapter/container-behavior.mjs";
import { freeSource } from "../adapter/free-mode.mjs";
import { resolveSource } from "../adapter/sources.mjs";
import { sceneSetting } from "../shared.mjs";

/** 2026-12-23: the containers this user only looked at — shown, not opened —, by uuid. */
const unopened = new Set();

/**
 * A player who only looks at this source: no character in hand, or one out of reach (the window's own « too far »,
 * apps/loot-window.mjs). The GM opens from anywhere; free mode has no reach.
 */
export const fromAfar = (source, looter) => !game.user.isGM && !freeSource(source, game.user)
  && (!looter?.parent || (source.distance(looter) > sceneSetting("reach", looter.parent)));

/** Is this container open in front of this user: its window is shown, and it was really opened, not only looked at? */
const openHere = source => LootWindow.open.has(source.key) && !unopened.has(source.doc.uuid);

/** The openings in flight, by container. */
const opening = new Map();

/** The gate is a player's: a GM's own window is always really opened, and a GM stocks a chest from a sheet without its trap. */
const gated = source => !game.user.isGM && (source?.kind === "container") && !openHere(source);

/**
 * Before a character's gesture on a container: the chest is opened first (its spotted trap asked about, its trap, its sound), by
 * `looter` — the character who really acts, which a deposit only knows once the drop is read (runtime/deposit.mjs) — unless it is
 * open in front of this user already. Still too far: the gesture goes to the GM client as it is, which refuses it, and
 * `openIfForced` opens the chest if the player overrides that refusal. False: it stays closed (its trap went off, the player gave
 * up, the GM client did not answer) and nothing is done.
 */
export async function openFirst(source, looter) {
  if ( !gated(source) || fromAfar(source, looter) ) return true;
  return prepareLoot(source, looter);
}

/**
 * « Do it anyway » on a refused gesture (runtime/force.mjs; sharing the coins and a deposit may be forced from afar): the gesture
 * goes through, so a container that is not open in front of this user is opened first, by the character the request names — when
 * that character is too far. Within reach `openFirst` opened it before the request (a wall, a combat cost forced: not twice).
 */
export async function openIfForced(payload) {
  const source = (payload?.source?.kind === "container") ? resolveSource(payload.source) : null;
  const looter = (gated(source) && payload.looter) ? fromUuidSync(payload.looter, { strict: false }) : null;
  return !looter || !fromAfar(source, looter) || prepareLoot(source, looter);
}

/**
 * What happens when a corpse or a container is opened, before anything is shown or taken: the treasure is rolled (once), a
 * trapped chest goes off or asks first, the chest gets its contents, and it is heard. Returns false when it stays closed: the
 * player gave up (a spotted trap), its trap went off (TRP-113), or its trap could not be asked (no answer from the GM client).
 * `look` (2026-12-23): a container looked at from afar is not opened — it gets its contents to show, and nothing else happens.
 * One opening in flight per container: a second gesture made meanwhile waits for the first (one question, one trap, one sound).
 */
export function prepareLoot(source, looter, { look=false }={}) {
  if ( look || (source.kind !== "container") ) return prepare(source, looter, look);
  const key = source.doc.uuid;
  if ( !opening.has(key) ) opening.set(key, prepare(source, looter, false).finally(() => opening.delete(key)));
  return opening.get(key);
}

async function prepare(source, looter, look) {
  if ( source.kind === "corpse" ) {
    // Lot 3: a corpse held for the end-of-combat loot — the player is told the GM is preparing it, and may force.
    if ( !(await passHold(source.doc)) ) return false;
    await ensureRolled(source.doc);
    playForAll(SOUNDS.rummage, 0.6);   // 2026-10-28: searching a corpse is heard
  }
  else if ( look ) {
    await ensureContainer(source.doc);
    if ( !source.locked() ) unopened.add(source.doc.uuid);   // locked: its trap waits for the lock to give, as within reach
  }
  else {
    // 0.16.0: a trapped chest goes off when it is opened (unlocked: otherwise when its lock gives). Spotted, the player chooses
    // first: disarm, open anyway, give up.
    if ( looter && !source.locked() ) {
      // Lot 6 (TRP-58): in free mode the GM decides who opened; a character with no token cannot disarm from here.
      const free = !game.user.isGM && freeSource(source, game.user);
      const gate = game.user.isGM || ((looter instanceof Actor) ? freeTrapGate(source.doc, ["open"]) : trapGate(source.doc, looter, ["open"]));
      if ( !(await gate) ) return false;
      const trap = await (free ? requestFreeSpring(source.doc) : requestSpring(source.doc, looter, "open"));
      // A player's request left without an answer (no GM, no answer, refused): its trap first, so it stays closed. A GM is never kept out.
      if ( !trap && !free && !game.user.isGM ) return false;
      const anyway = game.user.isGM && !trap?.fired && trap?.playing && (await gmOpensAnyway(source));
      if ( !anyway && (trap?.fired || trap?.playing) ) { tellStaysClosed(source.name, trap); return false; }   // TRP-113
    }
    await ensureContainer(source.doc);
    if ( source.locked() ) return true;   // its lock speaks in its place, and it is still to open
    // 2026-10-28: the chest opens with the sound chosen in its configuration (the doors' ones).
    playForAll(containerSounds(source.doc)?.open);
    unopened.delete(source.doc.uuid);
  }
  return true;
}
