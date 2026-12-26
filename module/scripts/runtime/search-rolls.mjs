/**
 * The rolls of a search, at the active GM's (OBJ-55 to OBJ-59): the program's, and hidden from every player, the searcher included.
 * - Players: one card with question marks, whatever the number of rolls. It holds no roll at all: a message that holds one, even whispered,
 *   is drawn on every client, and Dice So Nice may show its real dice there (its world setting `hide3dDiceOnSecretRolls`, off).
 *   With « One Search » that card is the engine's, for its own Perception roll: nothing is added to it.
 * - GMs: one whispered message with every roll and every hidden thing within reach. It holds no roll either: Foundry shows a whispered
 *   message to nobody else, unless there is a roll in it.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { HIDDEN_SKILLS, discoveryKey } from "../core/hidden.mjs";
import { engineHiddenRoll } from "../adapter/engine.mjs";
import { docName } from "../adapter/trap-group.mjs";
import { showDiceLocally } from "../adapter/dice.mjs";
import { aimName } from "./search-aim.mjs";

const esc = text => foundry.utils.escapeHTML(String(text ?? ""));

/** « A roll was made »: the markup dnd5e gives a roll its reader may not see (`Roll#render` with `isPrivate`). */
const hiddenRollCard = token => ChatMessage.implementation.create({
  speaker: ChatMessage.implementation.getSpeaker({ token, actor: token.actor }),
  flavor: esc(loc("Hidden.RollCard")),
  content: `<div class="dice-roll secret-roll"><div class="dice-result"><div class="dice-formula">???</div><h4 class="dice-total">?</h4></div></div>`,
  sound: CONFIG.sounds?.dice,
  flags: { [MODULE_ID]: { searchRoll: true } }
});

/**
 * Roll these skills, all without a message, and marked hidden for the engine: its offers after a check (Heroic Inspiration…) quote the skill
 * and the total to the player. `perception`: the engine's total when it rolled Perception itself. Otherwise the « ??? » card is
 * posted here, and the 3D dice of Perception roll on this GM's screen alone. The other skills show no dice and make nothing wait: the
 * players would see that this search takes longer.
 * @returns {Promise<Record<string, number|null>>}   skill → total
 */
export async function rollSearch(token, skills, perception=null) {
  const merged = Number.isFinite(perception), totals = {};
  let shown = null;
  for ( const skill of skills ) {
    if ( merged && (skill === "prc") ) { totals.prc = perception; continue; }
    const roll = (await token.actor.rollSkill({ skill, rolls: [{ options: engineHiddenRoll() }] }, { configure: false }, { create: false }))?.[0];
    totals[skill] = roll?.total ?? null;
    if ( skill === "prc" ) shown = roll;
  }
  if ( !merged ) {
    await hiddenRollCard(token);
    await showDiceLocally(shown);
  }
  return totals;
}

/** A hidden thing in the GM's words: what it is, and its name when it has one. */
function thingLabel(thing) {
  const isWall = thing.doc.documentName === "Wall", kind = discoveryKey(thing.kind);
  const label = loc(`Hidden.Report.Kind.${(isWall && (kind === "Trap")) ? "TrapDoor" : kind}`);
  const name = isWall ? "" : docName(thing.doc);
  return name ? loc("Hidden.Report.Named", { kind: label, name }) : label;
}

/**
 * The message a search leaves the GMs (OBJ-57).
 * @param {TokenDocument} token
 * @param {Record<string, number|null>} totals
 * @param {object[]} verdicts    core/search-report.mjs `judgeSearch`
 * @param {object|null} aim      the container or door of « Search for traps »
 */
export async function reportSearch(token, totals, verdicts, aim=null) {
  const skillName = skill => game.i18n.localize(HIDDEN_SKILLS[skill]);
  const title = aim ? loc("Hidden.Report.TitleAimed", { name: token.name, object: aimName(aim) }) : loc("Hidden.Report.Title", { name: token.name });
  const rolls = Object.entries(totals).map(([skill, total]) => loc("Hidden.Report.Roll", { skill: skillName(skill), total: total ?? "—" }));
  const lines = verdicts.map(({ thing, skill, dc, outcome }) => loc("Hidden.Report.Thing",
    { thing: thingLabel(thing), skill: skillName(skill), dc, outcome: loc(`Hidden.Report.Outcome.${outcome}`) }));
  const list = lines.length ? `<ul>${lines.map(line => `<li>${esc(line)}</li>`).join("")}</ul>`
    : `<p>${esc(aim ? loc("Hidden.Report.NoneAimed") : loc("Hidden.Report.None"))}</p>`;
  try {
    await ChatMessage.implementation.create({
      whisper: game.users.filter(u => u.isGM).map(u => u.id),
      speaker: ChatMessage.implementation.getSpeaker({ token, actor: token.actor }),
      content: `<p><i class="fa-solid fa-magnifying-glass"></i> <strong>${esc(title)}</strong></p><p>${rolls.map(esc).join("<br>")}</p>${list}`,
      flags: { [MODULE_ID]: { searchReport: true } }
    });
  } catch(err) { log.warn("the GMs' message about a search was not created:", err.message); }
}
