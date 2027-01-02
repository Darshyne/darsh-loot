import { hiddenSkills } from "../core/hidden.mjs";
import { disarmToolCategory, disarmToolChoices } from "../core/trap-disarm.mjs";
import { loc } from "../shared.mjs";

/** Shared by the trap windows, the wall form and the tile dialog. */
export function skillOptions(selected, { disarm=false }={}) {
  const skills = hiddenSkills();
  const tools = disarm ? disarmToolChoices() : {};
  const choices = { ...tools, ...skills };
  const first = (disarm ? ["thief", "slt", "arc"] : ["prc", "arc", "inv"]).filter(id => Object.hasOwn(choices, id));
  const esc = foundry.utils.escapeHTML;
  const label = id => game.i18n.localize(choices[id]);
  const option = id => `<option value="${esc(id)}" ${id === selected ? "selected" : ""}>${esc(label(id))}</option>`;
  const group = (list, title, allowed=Object.keys(list)) => {
    const rest = allowed.filter(id => Object.hasOwn(list, id) && !first.includes(id))
      .sort((a, b) => label(a).localeCompare(label(b), game.i18n.lang));
    return rest.length ? `<hr><optgroup label="${esc(title)}">${rest.map(option).join("")}</optgroup>` : "";
  };
  const categories = ["other", "artisan", "games", "instrument"];
  const toolGroups = categories.map(category => group(tools, loc(`TrapZone.DisarmCheck.${category}`),
    Object.keys(tools).filter(id => disarmToolCategory(id) === category))).join("");
  return first.map(option).join("") + group(skills, loc("Hidden.Skills")) + toolGroups;
}
