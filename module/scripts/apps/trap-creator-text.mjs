/** TRP-209: the screen « Its text » of the « Create a trap » window: the summary as it will be written, and the GM's own words. */
import { loc } from "../shared.mjs";
import { summaryList } from "../core/trap-creator-text.mjs";

/** What the summary tells: the last screen's lines, but the name. */
const told = lines => lines.filter(l => l.step !== "look");

/** What the list of steps and the last screen say of it. */
export const textSaid = ({ text }) => loc((text === null) ? "TrapCreator.Text.Kept" : text ? "TrapCreator.Text.Both" : "TrapCreator.Text.Summary");

export const textContext = ({ text }, lines) => ({ text, kept: text === null, lines: told(lines) });

/** The biography to write, or null: the text of a compendium's trap stays as it is. */
export function biographyText({ text }, lines) {
  if ( text === null ) return null;
  const safe = foundry.utils.escapeHTML;
  return summaryList(told(lines).map(({ label, value }) => loc("TrapCreator.Text.Line", { label: `<strong>${safe(label)}</strong>`, value: safe(value) }))) + text;
}

/** Follows the editor of this screen: `{ read }` gives what the GM changed in it, or undefined — the editor alone may write the same text otherwise. */
export function followEditor(element) {
  const editor = element.querySelector('prose-mirror[name="text"]');
  if ( !editor ) return null;
  let shown = editor.value;
  editor.addEventListener("open", () => { shown = editor.value; }, { once: true });
  return { read: () => ((editor.value === shown) ? undefined : editor.value) };
}
