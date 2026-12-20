/**
 * The ambience image of an object (lot 2, OBJ-35 to OBJ-39): an optional picture and its caption that the GM shows to players
 * (« you see this »), like sharing a handout. Pure rules. It is never the object's own picture on the map: no image chosen means
 * nothing to show, and nothing stands in for it.
 */

/** How it is shown: a window on the players' screens, or a chat card. */
export const HANDOUT_MODES = Object.freeze(["screen", "chat"]);

/** A known mode, else the fallback (the world setting). */
export const handoutMode = (mode, fallback="screen") => (HANDOUT_MODES.includes(mode) ? mode : fallback);

/**
 * What leaves the GM's client: these two keys and nothing else (OBJ-38) — no name, no uuid, no setting of the object.
 * @param {object|null|undefined} raw  The flag `flags.darsh-loot.handout`, or a message received.
 * @returns {{ src: string, caption: string }|null}  null when there is no image.
 */
export function handoutMessage(raw) {
  const text = value => ((typeof value === "string") ? value.trim() : "");
  const src = text(raw?.src);
  return src ? { src, caption: text(raw.caption) } : null;
}

/**
 * Who receives it: connected players, never a GM.
 * @param {Iterable<{ id: string, active: boolean, isGM: boolean }>} users
 * @param {string[]|null} [ids]  Only these; null: every connected player.
 */
export const handoutRecipients = (users, ids=null) => Array.from(users)
  .filter(u => u.active && !u.isGM && (!ids || ids.includes(u.id)));
