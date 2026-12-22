/** The protocol file, from the same steps as the GM's journals (steps-*.mjs). Pure: returns the text. */
import { STEPS, whoText } from "./build.mjs";
import { INTRO, OUTRO } from "./protocol-texts.mjs";
import { PREFIX } from "./kit.mjs";
import { fill } from "./words.mjs";

const cell = s => fill(s).replaceAll("|", "\\|");
const row = (s, i) => `| ${i + 1} | ${whoText(s.who)} | ${s.after ? "*(après la dernière fusion du Core)* " : ""}${s.set ? `**Réglage — ${cell(s.set)}**<br>` : ""}${cell(s.do)} | ${cell(s.see)} | ☐ | |`;

export function protocol() {
  const scenes = STEPS.map((sheet, i) => [`## Scène ${i + 1} — ${sheet.title}`, "", `Scène à ouvrir : « ${PREFIX}${sheet.title} ».`, "", `**Ce qu'elle vérifie.** ${sheet.checks}`, "", `**Qui.** ${sheet.need}`, "",
    ...(sheet.before ? [`**Avant de commencer.** ${sheet.before}`, ""] : []), "| N° | Qui | Geste | Résultat attendu | OK | Remarque |", "|---|---|---|---|---|---|", ...sheet.steps.map(row), ""].join("\n"));
  return fill(`${INTRO}\n${scenes.join("\n")}\n${OUTRO}`);
}
