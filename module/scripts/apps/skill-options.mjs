import { hiddenSkills } from "../core/hidden.mjs";
import { disarmCheckChoices } from "../core/trap-disarm.mjs";
import { loc } from "../shared.mjs";

/** Shared by the trap windows, the wall form and the tile dialog. */
export function skillOptions(selected, { disarm=false }={}) {
  const choices = disarm ? disarmCheckChoices() : hiddenSkills();
  const first = disarm ? ["thief", "prc", "arc", "inv"] : ["prc", "arc", "inv"];
  const esc = foundry.utils.escapeHTML;
  const label = id => game.i18n.localize(choices[id]);
  const option = id => `<option value="${esc(id)}" ${id === selected ? "selected" : ""}>${esc(label(id))}</option>`;
  const rest = Object.keys(choices).filter(id => !first.includes(id))
    .sort((a, b) => label(a).localeCompare(label(b), game.i18n.lang));
  const top = first.map(option).join("");
  return rest.length ? `${top}<hr><optgroup label="${esc(loc("Hidden.Skills"))}">${rest.map(option).join("")}</optgroup>` : top;
}
