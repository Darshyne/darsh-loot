/**
 * The levers of a trap that changes document: a token replaced by a zone trap in 0.28.0 and put back (TRP-103), a zone trap converted into
 * a token (TRP-154). Pure.
 */
import { normalizeAction } from "./mechanisms.mjs";

/**
 * A mechanism's actions once a trap changed document (converted, or put back): the « trap » actions that named `from` name `to`.
 * Null when none did: nothing to write.
 * @param {object[]} actions  as stored
 */
export function retargetTrapActions(actions, from, to) {
  const hit = a => { const n = normalizeAction(a); return (n.type === "trap") && (n.target === from); };
  if ( !from || !to || !(actions ?? []).some(hit) ) return null;
  return actions.map(a => (hit(a) ? { ...a, target: to } : { ...a }));
}
