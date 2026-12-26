/**
 * Test scenes 1 to 3: the steps, in French, as the owner reads them. One source for the GM's journal in the world and for the protocol file
 * (protocol.mjs). `who`: J (the player's browser) or MJ. `do`: one gesture; `see`: what the screen shows.
 */
const TRAP_CLOSED = "« {{TrappedTrap.Door.StaysClosed}} »";

const DOORS = {
  key: "portes", title: "Portes", checks: "Un joueur ne se sert d'une porte que de près. Le MJ, lui, n'est jamais refusé.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  steps: [
    { who: "J", do: "Cliquez l'icône de la porte « 1–2 ». L'Aventurière est à une case.", see: "La porte s'ouvre. Vous entendez la porte." },
    { who: "J", do: "Cliquez de nouveau la même icône.", see: "La porte se ferme. Vous l'entendez." },
    { who: "J", do: "Cliquez l'icône de la porte « 3 », loin à droite.", see: "« {{core:Porte.TropLoin}} » La porte ne bouge pas. Aucun bruit de porte." },
    { who: "J", do: "Cliquez l'icône de la porte « 4–5 ». Elle est verrouillée, et loin.", see: "La même phrase : « {{core:Porte.TropLoin}} » Aucun bruit. Rien ne dit qu'elle est verrouillée." },
    { who: "J", do: "Faites un clic droit sur l'icône de la même porte « 4–5 ».", see: "Le menu propose « {{core:Menu.Ouvrir}} ». Il ne montre ni « Crocheter » ni « Forcer ». Fermez-le avec Échap." },
    { who: "MJ", do: "Posez le Familier juste devant la porte « 6 ». Puis, côté joueur, cliquez l'icône de cette porte.", see: "La porte s'ouvre, même si l'Aventurière est loin : un seul token du joueur suffit." },
    { who: "MJ", do: "Posez l'Aventurière juste devant la porte « 7 ». Puis, côté joueur, cliquez l'icône de cette porte.", see: "Vous entendez la poignée. La porte reste fermée. Aucun « Trop loin… »." },
    { who: "J", do: "Faites un clic droit sur la même icône. Lisez le menu, puis choisissez « {{core:Menu.Ouvrir}} ».", see: "Le menu montre maintenant « {{core:Menu.Crocheter}} » et « {{core:Menu.Forcer}} ». Après « {{core:Menu.Ouvrir}} » : « {{core:Porte.Verrouillee}} »" },
    { who: "MJ", do: "Cliquez l'icône de la porte « 9 » pour la fermer. Ne sélectionnez aucun token.", see: "La porte se ferme aussitôt. Aucun refus : le MJ peut tout, de partout." },
    { who: "J", do: "Regardez le mur au point « 10 ».", see: "Aucune icône de porte. Côté MJ, la même place montre une porte secrète." },
    { who: "MJ", set: "DAS · Core, onglet « {{core:Reglages.Onglet.movement}} » : décochez « {{core:Reglage.doorReach.Nom}} ». Reculez l'Aventurière et le Familier.", do: "Côté joueur, cliquez l'icône de la porte « 11 ».", see: "La porte s'ouvre de loin. Recochez ensuite le réglage." },
    { who: "J", do: "Sélectionnez l'Aventurière, loin de la porte « 12 » mais sans mur entre elles. Clic droit sur la case derrière la porte, puis « {{core:Menu.SeDeplacer}} ».", see: "Elle marche jusqu'à la porte et s'arrête devant. « {{core:Porte.Verrouillee}} » Vous entendez la poignée." }
  ]
};

const TRAPPED = {
  key: "pieges", title: "Portes et coffres piégés", checks: "Le piège part d'abord. La porte ou le coffre reste fermé, et s'ouvre à l'essai suivant.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  before: "Dans « {{SettingsWindow.Title}} », onglet « {{SettingsWindow.Tab.traps}} », décochez « {{Settings.AdvancedTraps.Name}} ». Chaque piège de cette scène fait toujours 5 dégâts : regardez les points de vie.",
  steps: [
    { who: "J", do: "Cliquez l'icône de la porte « 1–2 ». L'Aventurière est devant.", see: `L'Aventurière perd 5 points de vie. ${TRAP_CLOSED} La porte est toujours fermée.` },
    { who: "J", do: "Attendez deux secondes, puis cliquez de nouveau la même icône.", see: "La porte s'ouvre. Aucun nouveau dégât." },
    { who: "MJ", do: "Posez l'Aventurière juste devant la porte « 3–4 ». Puis, côté joueur, cliquez l'icône de cette porte.", see: "Le joueur voit la fenêtre « {{TrappedTrap.GateTitle}} », avec « {{TrappedTrap.GateDisarm}} » et « {{TrappedTrap.GateOpen}} ». Laissez-la ouverte." },
    { who: "MJ", do: "Éloignez l'Aventurière de plusieurs cases. Puis, côté joueur, cliquez « {{TrappedTrap.GateOpen}} ».", see: "« {{core:Porte.TropLoin}} » La porte reste fermée. Aucun dégât." },
    { who: "MJ", do: "Posez le Familier (Très petit) juste devant la porte « 5 ». Éloignez l'Aventurière et le Halfelin. Puis, côté joueur, cliquez l'icône.", see: "Le Familier perd 5 points de vie. La porte reste fermée. Pour une porte, la taille ne compte pas." },
    { who: "J", do: "Faites marcher le Familier sur la dalle « 6–7 ».", see: "Rien ne se passe : il est trop petit pour cette dalle." },
    { who: "J", do: "Faites marcher le Halfelin (Petit) sur la même dalle.", see: "La dalle se déclenche : le Halfelin perd 5 points de vie." },
    { who: "MJ", do: "Posez l'Aventurière à côté du coffre « 8–9 ». Puis, côté joueur, clic droit sur le coffre et « {{Window.SearchContainer}} ».", see: "Elle perd 5 points de vie. « {{TrappedTrap.StaysClosed|name=Coffre ancien}} »" },
    { who: "J", do: "Clic droit sur le coffre, puis « {{Window.SearchContainer}} », encore une fois.", see: "La fenêtre « {{Window.Title|name=Coffre ancien}} » s'ouvre. Elle montre une lanterne." },
    { who: "MJ", do: "Posez l'Aventurière juste devant la porte « 10–11 ». Son piège se réarme tout seul. Puis, côté joueur, cliquez l'icône.", see: "Elle perd 5 points de vie. La porte reste fermée." },
    { who: "J", do: "Attendez deux secondes, cliquez de nouveau l'icône, puis « {{TrappedTrap.GateOpen}} ».", see: "Le piège est maintenant connu : la fenêtre « {{TrappedTrap.GateTitle}} » s'affiche. La porte s'ouvre, sans dégât. Fermez-la et recommencez : le piège repart, car il s'est réarmé." },
    { who: "MJ", set: "DAS · Core, onglet « {{core:Reglages.Onglet.movement}} » : décochez « {{core:Reglage.doorReach.Nom}} ». Éloignez tous les tokens de la porte « 12 ».", do: "Côté joueur, cliquez l'icône de la porte « 12 ».", see: "La porte reste fermée. Le MJ reçoit : « {{TrappedTrap.Door.SetOffFromAfar|user=claude player}} » (avec le nom de votre joueur). Recochez ensuite le réglage." },
    { who: "MJ", set: "DAS · Loot & Trade, onglet « {{SettingsWindow.Tab.traps}} » : cochez « {{Settings.AdvancedTraps.Name}} ». Posez l'Aventurière devant la porte « 13 ».", do: "Côté joueur, cliquez l'icône de la porte.", see: "La porte reste fermée. Un combat commence, et le piège y a son tour. À ce tour, la fenêtre « {{TrapWindow.Title|name=Fléchette}} » s'ouvre chez le MJ, avec « {{TrapWindow.Fire}} ». Si ce n'est pas encore à lui, le MJ clique « tour suivant ». Laissez la fenêtre ouverte." },
    { who: "MJ", do: "Sans lancer le piège, cliquez l'icône de la même porte, puis « {{TrappedTrap.GateOpen}} ».", see: "La fenêtre « {{TrappedTrap.ReleaseTitle}} » s'affiche. Après « {{TrappedTrap.GateOpen}} », la porte s'ouvre. Fermez les fenêtres, supprimez le combat, enlevez la pause s'il y en a une, et décochez « {{Settings.AdvancedTraps.Name}} »." }
  ]
};

const SEARCH = {
  key: "fouille", title: "Fouiller", checks: "La barre avance d'abord, puis un seul jet. Bouger annule. Chaque personnage n'a qu'un essai.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  before: "Dans « {{SettingsWindow.Title}} », onglet « {{SettingsWindow.Tab.search}} », vérifiez que « {{Settings.SearchMerge.Name}} » est coché et que « {{Settings.SearchCooldown.Name}} » vaut 1.",
  steps: [
    { who: "J", do: "Clic droit sur l'Aventurière, puis « {{Hidden.Search}} ». Pendant que la barre avance, déplacez-la d'une case.", see: "« {{Hidden.Interrupted|name=Aventurière}} » Aucun dé n'est lancé." },
    { who: "MJ", do: "Remettez l'Aventurière au point « 2 ». Puis, côté joueur, refaites « {{Hidden.Search}} » sans bouger.", see: "La barre se remplit pendant 10 secondes. Le dé ne part qu'à la fin. Il n'y a qu'un seul jet." },
    { who: "J", do: "Regardez la fin de cette fouille.", see: "Dans le tchat : « {{Hidden.Found.Cache}} » Un coffre apparaît. La barre avait la couleur du thème, pas du rose. Aucun message « {{core:Chercher.Rien|name=Aventurière}} »" },
    { who: "J", do: "Refaites tout de suite « {{Hidden.Search}} ».", see: "Une fenêtre prévient : « {{Hidden.Cooldown|name=Aventurière|minutes=1}} » Renoncez." },
    { who: "MJ", set: "DAS · Loot & Trade, onglet « {{SettingsWindow.Tab.search}} » : mettez « {{Settings.SearchCooldown.Name}} » à 0. Posez l'Aventurière à côté du coffre rouge.", do: "Côté joueur, clic droit sur le coffre rouge, puis « {{Hidden.SearchTraps}} ».", see: "La barre, puis un seul jet. Dans le tchat : « {{Hidden.Found.Trap}} »" },
    { who: "MJ", do: "Posez l'Aventurière à côté du coffre bleu. Puis, côté joueur, clic droit sur ce coffre et « {{Hidden.SearchTraps}} ».", see: "« {{Hidden.NothingOn|name=Coffre bleu}} » (Il est piégé, mais trop bien caché.) Un second message dit que l'Aventurière ne trouve rien : c'est normal ici, et aux deux étapes suivantes." },
    { who: "J", do: "Recommencez la même recherche sur le coffre bleu.", see: "Exactement la même phrase. Rien ne dit que l'essai est déjà utilisé." },
    { who: "MJ", do: "Posez l'Aventurière à côté du coffre vert. Puis, côté joueur, « {{Hidden.SearchTraps}} » sur ce coffre.", see: "La même phrase, avec « Coffre vert ». Ce coffre n'a pas de piège : le joueur ne peut pas faire la différence." },
    { who: "MJ", do: "Posez l'Aventurière devant la porte « 9 ». Puis, côté joueur, clic droit sur l'icône et « {{Hidden.SearchTraps}} ».", see: "Le tchat dit « {{Hidden.SearchingTraps|name=Aventurière|object=@TrappedTrap.ThisDoor}} » Puis « {{Hidden.Found.Trap}} » Remettez le délai à 1." }
  ]
};

export const DOOR_STEPS = [DOORS, TRAPPED, SEARCH];
