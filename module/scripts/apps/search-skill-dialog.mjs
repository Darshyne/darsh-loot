/**
 * « Fouiller les environs » (issue Core#327) : Perception ou Investigation ; puis, hors combat avec la règle optionnelle, la
 * proposition d'une fouille minutieuse ; chez le MJ, sa validation. Ces fenêtres décident seulement du choix.
 */

const { DialogV2 } = foundry.applications.api;

/**
 * @param {{ title: string, perception: string, investigation: string }} labels  Textes déjà traduits.
 * @returns {Promise<"prc"|"inv"|null>}  null quand le joueur a fermé la fenêtre.
 */
export async function askSearchSkill({ title, perception, investigation }) {
  const answer = await DialogV2.wait({
    classes: ["dlo-loot", "das-themed", "dlo-search-skill"],
    window: { title, icon: "fa-solid fa-magnifying-glass" },
    content: "",
    buttons: [
      { action: "prc", label: perception, icon: "fa-solid fa-eye", default: true },
      { action: "inv", label: investigation, icon: "fa-solid fa-magnifying-glass" }
    ],
    rejectClose: false
  });
  return ["prc", "inv"].includes(answer) ? answer : null;
}

/**
 * Oui / non, sans valeur par défaut piégeuse : fermer la fenêtre vaut « non ».
 * @param {{ title: string, content: string, yes: string, no: string, icon?: string }} labels  Textes déjà traduits (`content` : HTML).
 * @returns {Promise<boolean>}
 */
export async function askYesNo({ title, content, yes, no, icon="fa-solid fa-hourglass-half" }) {
  const answer = await DialogV2.wait({
    classes: ["dlo-loot", "das-themed", "dlo-search-thorough"],
    window: { title, icon },
    content,
    buttons: [
      { action: "yes", label: yes, icon: "fa-solid fa-hourglass-half" },
      { action: "no", label: no, icon: "fa-solid fa-xmark", default: true }
    ],
    rejectClose: false
  });
  return answer === "yes";
}
