/**
 * TRP-159: a trap that acts each round has one line in the combat tracker, and only such a trap. Pure: which traps have a line, what the
 * line says, and what to write for the lines of a combat to say so.
 */
import { effectOnOf } from "./trap-token.mjs";

/** The picture of a line whose trap the players have no image of (TRP-148). */
export const NEUTRAL_IMAGE = "icons/svg/trap.svg";

/** Is this a trap that acts each round: a trap token of section 12, ticked in its window? */
export const actsEachRound = h => (h?.kind === "token") && (h.trap?.eachRound === true) && (effectOnOf(h.trap) !== null);

/** Is it active: in play and armed (a disarmed or destroyed one is never armed, nor one gone off that does not rearm)? */
export const hasLine = (h, { masked=false, armed=false }={}) => actsEachRound(h) && armed && !masked;

/**
 * What the line of a trap says.
 * @param {{ uuid: string, name: string, img: string, initiative: number, known: boolean, noImage: boolean }} trap
 * @returns {{ trap: string, name: string, img: string, initiative: number, hidden: boolean }}   `hidden`: the GM alone sees it
 */
export const lineOf = ({ uuid, name, img, initiative, known, noImage }) => ({
  trap: uuid, name, img: (!noImage && img) || NEUTRAL_IMAGE, initiative, hidden: !known
});

/**
 * What to write for the lines of a combat to be those wanted. The initiative of a line already there is left as it is — the GM may have
 * moved it in the tracker — unless the trap's own setting has just changed.
 * @param {object[]} wanted   `lineOf`
 * @param {{ id: string, trap: string, name: string, img: string, initiative: number, hidden: boolean }[]} lines   those there now
 * @param {Set<string>} [retimed]   the traps whose initiative was changed in their window
 * @returns {{ add: object[], update: { id: string, changes: object }[], remove: string[] }}
 */
export function linePlan(wanted, lines, retimed=new Set()) {
  const add = [], update = [], kept = new Set();
  for ( const want of wanted ) {
    const line = lines.find(l => (l.trap === want.trap) && !kept.has(l.id));
    if ( !line ) { add.push(want); continue; }
    kept.add(line.id);
    const keys = ["name", "img", "hidden", ...(retimed.has(want.trap) ? ["initiative"] : [])];
    const changes = Object.fromEntries(keys.filter(k => line[k] !== want[k]).map(k => [k, want[k]]));
    if ( Object.keys(changes).length ) update.push({ id: line.id, changes });
  }
  return { add, update, remove: lines.filter(l => !kept.has(l.id)).map(l => l.id) };
}

/**
 * May the trap's turn pass? Not when no creature is left to play: with the defeated skipped, the tracker would go from trap to trap for
 * ever.
 * @param {{ event: boolean, defeated: boolean }[]} turns
 * @param {boolean} skipDefeated   the combat's setting
 */
export const someoneElse = (turns, skipDefeated) => turns.some(t => !t.event && !(skipDefeated && t.defeated));
