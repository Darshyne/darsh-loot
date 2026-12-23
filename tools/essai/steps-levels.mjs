/** Test scene 8: the steps, in French. Same shape as steps-doors.mjs. */
const LEVELS = {
  key: "etages", title: "Deux étages", checks: "Deux étages l'un au-dessus de l'autre : chaque menu, coffre, piège et porte ne concerne que son étage.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  before: "Le rez-de-chaussée a un sol vert, l'étage un sol brun. Le MJ change d'étage avec les deux noms affichés sous la barre des scènes, en haut à gauche. La vue du joueur suit son personnage.",
  steps: [
    { who: "J", do: "Sélectionnez l'Aventurière. Clic droit sur l'escalier « 1 », puis « {{core:Menu.Monter|level=Étage}} ».", see: "Elle marche jusqu'à l'escalier et arrive à l'étage. Le sol devient brun. Aucune fenêtre ne demande de confirmer." },
    { who: "J", do: "Clic droit sur le Garde « 2 ». Un autre Garde est juste en dessous, au rez-de-chaussée.", see: "Aucun portrait à gauche du menu. Le Garde du rez-de-chaussée n'est cité nulle part." },
    { who: "J", do: "Clic droit sur le coffre « 3 », puis « {{Window.SearchContainer}} ».", see: "L'Aventurière va au coffre. La fenêtre « Coffre de l'étage » s'ouvre, pas celle du coffre d'en dessous. Fermez-la." },
    { who: "J", do: "Faites glisser l'Aventurière sur la case « 4 ». Un piège est juste en dessous, au rez-de-chaussée.", see: "Rien ne se passe. Elle ne perd aucun point de vie." },
    { who: "MJ", do: "Affichez l'étage. Cliquez la porte « 5 ».", see: "La porte de l'étage s'ouvre." },
    { who: "MJ", do: "Affichez le rez-de-chaussée. Regardez la porte « 6 », juste en dessous.", see: "Elle est restée fermée." },
    { who: "J", do: "Clic droit sur l'escalier « 7 », puis « {{core:Menu.Descendre|level=Rez-de-chaussée}} ».", see: "L'Aventurière redescend. Le sol redevient vert." },
    { who: "J", do: "Clic droit sur le Garde « 8 ».", see: "Aucun portrait à gauche du menu. Le Garde de l'étage n'est cité nulle part." },
    { who: "J", do: "Faites glisser l'Aventurière sur la case « 9 ».", see: "Cette fois, le piège se déclenche : elle perd 5 points de vie." }
  ]
};

export const LEVEL_STEPS = [LEVELS];
