/**
 * « Fouiller les environs » : Perception ou Investigation — et, hors combat, la fouille minutieuse si le MJ a activé la règle
 * optionnelle. Décide seulement du choix.
 */

/**
 * @param {{ title: string, perception: string, investigation: string, thorough?: string|null }} labels  Textes déjà traduits ;
 *   `thorough` absent : pas de fouille minutieuse proposée.
 * @returns {Promise<"prc"|"inv"|"thorough"|null>}  null quand le joueur a fermé la fenêtre.
 */
export async function askSearchSkill({ title, perception, investigation, thorough=null }) {
  const buttons = [
    { action: "prc", label: perception, icon: "fa-solid fa-eye", default: true },
    { action: "inv", label: investigation, icon: "fa-solid fa-magnifying-glass" },
    ...(thorough ? [{ action: "thorough", label: thorough, icon: "fa-solid fa-hourglass-half" }] : [])
  ];
  const answer = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "das-themed", "dlo-search-skill"],
    window: { title, icon: "fa-solid fa-magnifying-glass" },
    content: "",
    buttons,
    rejectClose: false
  });
  return ["prc", "inv", "thorough"].includes(answer) ? answer : null;
}
