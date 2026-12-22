/**
 * « One Search », at the active GM: what each searcher had within reach when their bar ended, before the engine's roll. The engine waits for
 * the 3D dice before it says the total: whoever sees a low die and steps away is judged on where they searched, not on where they stand
 * then. A leaf, in memory.
 */
const marks = new Map();
/** Longer than any dice: a mark whose roll never came is worth nothing later. */
const MARK_MS = 120000;

/** Note what this search will be judged on. `keys`: the hidden things within reach (`thing.key`). */
export const markSearch = (token, aim, keys) => { marks.set(token.uuid, { aim: aim ?? null, keys: new Set(keys), until: Date.now() + MARK_MS }); };

/** The keys noted for this search, forgotten once read; null when there is none (an older engine, another aim). */
export function takeMark(token, aim) {
  const mark = marks.get(token.uuid);
  marks.delete(token.uuid);
  return (mark && (mark.aim === (aim ?? null)) && (mark.until >= Date.now())) ? mark.keys : null;
}
