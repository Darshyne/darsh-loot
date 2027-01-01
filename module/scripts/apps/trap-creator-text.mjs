/** TRP-209: the screen « Its text » of the « Create a trap » window: the summary as it will be written, and the GM's own words. */
import { loc } from "../shared.mjs";
import { summaryList } from "../core/trap-creator-text.mjs";

/** What the summary tells: the last screen's lines, but the name. */
const told = lines => lines.filter(l => l.step !== "look");

/** What the list of steps and the last screen say of it. */
export const textSaid = ({ text }) => loc((text === null) ? "TrapCreator.Text.Kept" : text ? "TrapCreator.Text.Both" : "TrapCreator.Text.Summary");

/** `seen`: players may open the sheet of the trap being changed, and read this text there. */
export const textContext = ({ text, edit }, lines, seen) => ({ text, kept: text === null, keptHint: loc(edit ? "TrapCreator.Text.KeptHint" : "TrapCreator.Text.KeptHintCopy"),
  lines: told(lines), seen: seen && (text !== null) });

/** The biography to write, or null: the text of a compendium's trap stays as it is. */
export function biographyText({ text }, lines) {
  if ( text === null ) return null;
  const safe = foundry.utils.escapeHTML;
  return summaryList(told(lines).map(({ label, value }) => loc("TrapCreator.Text.Line", { label: `<strong>${safe(label)}</strong>`, value: safe(value) }))) + text;
}

/** Follows the editor of this screen: `{ read }` gives its text, as it was given when the GM left or made it so again — the editor alone may write the same text otherwise. */
export function followEditor(element) {
  const editor = element.querySelector('prose-mirror[name="text"]');
  if ( !editor ) return null;
  const given = editor.value;
  let shown = given;
  editor.addEventListener("open", () => { shown = editor.value; }, { once: true });
  return { read: () => ((editor.value === shown) ? given : editor.value) };
}
