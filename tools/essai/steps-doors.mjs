/**
 * Test scenes 1 to 3: the steps, in French, as the owner reads them. One source for the GM's journal in the world and for the protocol file
 * (protocol.mjs). `who`: J (the player's browser) or MJ. `do`: one gesture; `see`: what the screen shows. `after`: needs the Core's coming merge.
 */
const TRAP_CLOSED = "« Le piège de la porte se déclenche : elle reste fermée. Ouvrez-la de nouveau quand le piège aura fini. »";

const DOORS = {
  key: "portes", title: "Portes", checks: "Un joueur ne se sert d'une porte que de près. Le MJ, lui, n'est jamais refusé.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  steps: [
    { who: "J", do: "Cliquez l'icône de la porte « 1–2 ». L'Aventurière est à une case.", see: "La porte s'ouvre. Vous entendez la porte." },
    { who: "J", do: "Cliquez de nouveau la même icône.", see: "La porte se ferme. Vous l'entendez." },
    { who: "J", do: "Cliquez l'icône de la porte « 3 », loin à droite.", see: "« Trop loin pour ouvrir cette porte. » La porte ne bouge pas. Aucun bruit de porte." },
    { who: "J", do: "Cliquez l'icône de la porte « 4 ». Elle est verrouillée, et loin.", see: "La même phrase : « Trop loin pour ouvrir cette porte. » Aucun bruit. Rien ne dit qu'elle est verrouillée." },
    { who: "J", do: "Faites un clic droit sur l'icône de la porte « 5 » (la même).", see: "Le menu propose « Ouvrir ». Il ne montre ni « Crocheter » ni « Forcer ». Fermez-le avec Échap." },
    { who: "MJ", do: "Posez le Familier juste devant la porte « 6 ». Puis, côté joueur, cliquez l'icône de cette porte.", see: "La porte s'ouvre, même si l'Aventurière est loin : un seul token du joueur suffit." },
    { who: "MJ", do: "Posez l'Aventurière juste devant la porte « 7 ». Puis, côté joueur, cliquez l'icône de cette porte.", see: "Vous entendez la poignée. La porte reste fermée. Aucun « Trop loin… »." },
    { who: "J", do: "Faites un clic droit sur la même icône. Lisez le menu, puis choisissez « Ouvrir ».", see: "Le menu montre maintenant « Crocheter (Dextérité, outils de voleur) » et « Forcer (Force, Athlétisme) ». Après « Ouvrir » : « Cette porte est verrouillée. »" },
    { who: "MJ", do: "Cliquez l'icône de la porte « 9 » pour la fermer. Ne sélectionnez aucun token.", see: "La porte se ferme aussitôt. Aucun refus : le MJ peut tout, de partout." },
    { who: "J", do: "Regardez le mur au point « 10 ».", see: "Aucune icône de porte. Côté MJ, la même place montre une porte secrète." },
    { who: "MJ", set: "DAS · Core, onglet « Déplacement » : décochez « Portes : seulement de près ». Reculez l'Aventurière et le Familier.", do: "Côté joueur, cliquez l'icône de la porte « 11 ».", see: "La porte s'ouvre de loin. Recochez ensuite le réglage." },
    { who: "J", after: true, do: "Sélectionnez l'Aventurière, loin de la porte « 12 » mais sans mur entre elles. Clic droit sur la case derrière la porte, puis « Se déplacer ici ».", see: "Elle marche jusqu'à la porte et s'arrête devant. « Cette porte est verrouillée. » Vous entendez la poignée." }
  ]
};

const TRAPPED = {
  key: "pieges", title: "Portes et coffres piégés", checks: "Le piège part d'abord. La porte ou le coffre reste fermé, et s'ouvre à l'essai suivant.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  before: "Dans « DAS · Loot & Trade — réglages », onglet « Pièges », décochez « Mode piège avancé ». Chaque piège de cette scène fait toujours 5 dégâts : regardez les points de vie.",
  steps: [
    { who: "J", do: "Cliquez l'icône de la porte « 1–2 ». L'Aventurière est devant.", see: `L'Aventurière perd 5 points de vie. ${TRAP_CLOSED} La porte est toujours fermée.` },
    { who: "J", do: "Attendez deux secondes, puis cliquez de nouveau la même icône.", see: "La porte s'ouvre. Aucun nouveau dégât." },
    { who: "MJ", do: "Posez l'Aventurière juste devant la porte « 3–4 ». Puis, côté joueur, cliquez l'icône de cette porte.", see: "Le joueur voit la fenêtre « Piège repéré », avec « Désamorcer » et « Ouvrir quand même ». Laissez-la ouverte." },
    { who: "MJ", do: "Éloignez l'Aventurière de plusieurs cases. Puis, côté joueur, cliquez « Ouvrir quand même ».", see: "« Trop loin pour ouvrir cette porte. » La porte reste fermée. Aucun dégât." },
    { who: "MJ", do: "Posez le Familier (Très petit) juste devant la porte « 5 ». Éloignez l'Aventurière et le Halfelin. Puis, côté joueur, cliquez l'icône.", see: "Le Familier perd 5 points de vie. La porte reste fermée. Pour une porte, la taille ne compte pas." },
    { who: "J", do: "Faites marcher le Familier sur la dalle « 6–7 ».", see: "Rien ne se passe : il est trop petit pour cette dalle." },
    { who: "J", do: "Faites marcher le Halfelin (Petit) sur la même dalle.", see: "La dalle se déclenche : le Halfelin perd 5 points de vie." },
    { who: "MJ", do: "Posez l'Aventurière à côté du coffre « 8–9 ». Puis, côté joueur, clic droit sur le coffre et « Fouiller ».", see: "Elle perd 5 points de vie. « Coffre ancien : son piège se déclenche, le conteneur reste fermé. Ouvrez-le de nouveau quand le piège aura fini. »" },
    { who: "J", do: "Clic droit sur le coffre, puis « Fouiller », encore une fois.", see: "La fenêtre « Fouille : Coffre ancien » s'ouvre. Elle montre une lanterne." },
    { who: "MJ", do: "Posez l'Aventurière juste devant la porte « 10–11 ». Son piège se réarme tout seul. Puis, côté joueur, cliquez l'icône.", see: "Elle perd 5 points de vie. La porte reste fermée." },
    { who: "J", do: "Attendez deux secondes, cliquez de nouveau l'icône, puis « Ouvrir quand même ».", see: "Le piège est maintenant connu : la fenêtre « Piège repéré » s'affiche. La porte s'ouvre, sans dégât. Fermez-la et recommencez : le piège repart, car il s'est réarmé." },
    { who: "MJ", set: "DAS · Core, onglet « Déplacement » : décochez « Portes : seulement de près ». Éloignez tous les tokens de la porte « 12 ».", do: "Côté joueur, cliquez l'icône de la porte « 12 ».", see: "La porte reste fermée. Le MJ reçoit : « claude player a voulu ouvrir de loin une porte piégée… » (avec le nom de votre joueur). Recochez ensuite le réglage." },
    { who: "MJ", set: "DAS · Loot & Trade, onglet « Pièges » : cochez « Mode piège avancé ». Posez l'Aventurière devant la porte « 13 ».", do: "Côté joueur, cliquez l'icône de la porte.", see: "Un combat commence. La fenêtre « Piège : Fléchette » s'ouvre chez le MJ, avec « Lancer le piège ». Laissez-la ouverte. La porte reste fermée." },
    { who: "MJ", do: "Sans lancer le piège, cliquez l'icône de la même porte, puis « Ouvrir quand même ».", see: "La fenêtre « Le piège agit encore » s'affiche. Après « Ouvrir quand même », la porte s'ouvre. Fermez les fenêtres, supprimez le combat, enlevez la pause s'il y en a une, et décochez « Mode piège avancé »." }
  ]
};

const SEARCH = {
  key: "fouille", title: "Fouiller", checks: "La barre avance d'abord, puis un seul jet. Bouger annule. Chaque personnage n'a qu'un essai.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  before: "Dans « DAS · Loot & Trade — réglages », onglet « Fouille », vérifiez que « Une seule fouille » est coché et que « Délai entre deux fouilles » vaut 1.",
  steps: [
    { who: "J", do: "Clic droit sur l'Aventurière, puis « Fouiller les environs ». Pendant que la barre avance, déplacez-la d'une case.", see: "« Aventurière a bougé : fouille interrompue. » Aucun dé n'est lancé." },
    { who: "MJ", do: "Remettez l'Aventurière au point « 2 ». Puis, côté joueur, refaites « Fouiller les environs » sans bouger.", see: "La barre se remplit pendant 10 secondes. Le dé ne part qu'à la fin. Il n'y a qu'un seul jet." },
    { who: "J", do: "Regardez la fin de cette fouille.", see: "Dans le tchat : « Vous remarquez une cachette. » Un coffre apparaît. La barre avait la couleur du thème, pas du rose. La phrase « Aventurière ne trouve rien » peut aussi s'afficher : elle parle des créatures cachées. Notez si elle vous gêne." },
    { who: "J", do: "Refaites tout de suite « Fouiller les environs ».", see: "Une fenêtre prévient : « Aventurière vient de fouiller : encore 1 min de temps de jeu avant de recommencer. » Renoncez." },
    { who: "MJ", set: "DAS · Loot & Trade, onglet « Fouille » : mettez « Délai entre deux fouilles » à 0. Posez l'Aventurière à côté du coffre rouge.", do: "Côté joueur, clic droit sur le coffre rouge, puis « Chercher des pièges ».", see: "La barre, puis un seul jet. Dans le tchat : « Vous remarquez un piège. »" },
    { who: "MJ", do: "Posez l'Aventurière à côté du coffre bleu. Puis, côté joueur, clic droit sur ce coffre et « Chercher des pièges ».", see: "« Vous ne remarquez rien de spécial sur Coffre bleu. » (Il est piégé, mais trop bien caché.)" },
    { who: "J", do: "Recommencez la même recherche sur le coffre bleu.", see: "Exactement la même phrase. Rien ne dit que l'essai est déjà utilisé." },
    { who: "MJ", do: "Posez l'Aventurière à côté du coffre vert. Puis, côté joueur, « Chercher des pièges » sur ce coffre.", see: "La même phrase, avec « Coffre vert ». Ce coffre n'a pas de piège : le joueur ne peut pas faire la différence." },
    { who: "MJ", do: "Posez l'Aventurière devant la porte « 9 ». Puis, côté joueur, clic droit sur l'icône et « Chercher des pièges ».", see: "Le tchat dit « Aventurière cherche des pièges : cette porte. » Puis « Vous remarquez un piège. » Remettez le délai à 1." }
  ]
};

export const DOOR_STEPS = [DOORS, TRAPPED, SEARCH];
