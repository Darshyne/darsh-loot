/** Test scenes 4 to 7: the steps, in French. Same shape as steps-doors.mjs. */
const TRAP_WINDOW = {
  key: "fenetre", title: "Fenêtre du piège", checks: "Créer, modifier, exporter, remplacer, supprimer et restaurer un piège.",
  need: "Le MJ seul. Pas de second navigateur.",
  steps: [
    { who: "MJ", do: "Clic droit sur le coffre « 1–5 », puis « Piéger ce coffre ».", see: "La fenêtre du piège s'ouvre. Elle demande « Quel piège ? »." },
    { who: "MJ", do: "Choisissez « Mon propre piège », puis « Créer un piège simple ». Donnez un nom, « Jet de sauvegarde », Dextérité, DD 12, dégâts 1d4 + 1, un type de dégâts, et un état. Puis « Enregistrer ».", see: "« Piège enregistré. »" },
    { who: "MJ", do: "Refaites un clic droit sur le même coffre.", see: "« Piéger ce coffre » a disparu : un seul piège par coffre. « Réglages du piège » le remplace." },
    { who: "MJ", do: "Ouvrez « Réglages du piège ». Regardez vos valeurs, puis cliquez « Modifier ».", see: "Vos valeurs sont là : le nom, le DD, les dégâts et l'état. « Modifier » ouvre la fiche de l'attaque du piège. Fermez cette fiche." },
    { who: "MJ", do: "Dans la même fenêtre, cliquez « Exporter ». Puis « Importer » et choisissez le fichier obtenu.", see: "Un message commence par « Piège « … » exporté. » Puis la fenêtre « Importer un piège » liste les réglages repris. Elle demande de choisir le piège vous-même : le fichier n'en garde que le nom. Fermez tout avec « Annuler »." },
    { who: "MJ", do: "Clic droit sur l'icône de la porte « 6 », puis « Piéger cette porte ». Fermez avec « Annuler ».", see: "La même fenêtre s'ouvre. Après « Annuler », la porte n'est pas piégée." },
    { who: "MJ", do: "Clic droit sur le tas « 7 ».", see: "Aucune entrée ne propose de le piéger : un tas ne porte pas de piège." },
    { who: "MJ", do: "Clic droit sur le token piège « 8–9 », puis « Remplacer ce token par un piège en zone… », puis « Remplacer ».", see: "Le token disparaît, une zone prend sa place. « … est maintenant un piège en zone. « Revenir au token piège » est dans son menu. »" },
    { who: "MJ", do: "Clic droit sur cette zone, puis « Revenir au token piège », puis « Le remettre ».", see: "« Le token piège « Piège à fléchettes » est de retour. »" },
    { who: "MJ", do: "Clic droit sur la zone « 10–12 », puis « Supprimer le piège ». Confirmez.", see: "« Piège supprimé (1). Un message privé permet de le restaurer. »" },
    { who: "MJ", do: "Dans le tchat, cliquez « Restaurer le piège ».", see: "« Le piège est revenu. » La zone est de retour." },
    { who: "MJ", do: "Supprimez-le encore, puis appuyez sur F5. Regardez le même message du tchat.", see: "Le bouton a disparu. « Ce piège ne peut plus être restauré ici (10 minutes sont passées, ou la page a été rechargée). »" },
    { who: "MJ", do: "Clic droit sur la zone « 13 », puis « Déclencher le piège ».", see: "« Piège sans effet : le piège s'est déclenché, mais il n'a rien à lancer. Aucun jet n'a été fait. »" }
  ]
};

const MENU = {
  key: "menu", title: "Menu contextuel", checks: "Le menu est rangé, montre un portrait par élément superposé, et ne trahit aucun secret.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  steps: [
    { who: "MJ", do: "Clic droit sur le Garde et la Volante, au point « 1–5 ».", see: "À gauche du menu, deux portraits : le Garde et la Volante." },
    { who: "MJ", do: "Cliquez le portrait de l'autre créature.", see: "Le menu devient le sien. Aucun token n'est sélectionné à votre place." },
    { who: "MJ", do: "Lisez ce menu de haut en bas.", see: "Des lignes séparent les groupes. « HUD du token » et « Rapport de bug… » sont tout en bas, ensemble." },
    { who: "MJ", set: "DAS · Core, onglet « Menu contextuel » : « Ouverture du menu DAS » sur « Clic droit, et clic du milieu pour le HUD de token ».", do: "Cliquez le Garde avec le bouton du milieu de la souris.", see: "Le HUD de Foundry s'ouvre autour du token. Remettez ensuite « Clic droit »." },
    { who: "MJ", set: "DAS · Core, onglet « Menu contextuel » : décochez « HUD du token : entrée du menu contextuel ».", do: "Refaites un clic droit sur le Garde.", see: "« HUD du token » n'est plus dans le menu. Recochez le réglage." },
    { who: "J", do: "Clic droit sur l'Aventurière, posée sur le coffre « 6 ». Cliquez le portrait du coffre.", see: "Deux portraits. Le menu du coffre propose « Fouiller »." },
    { who: "MJ", do: "Posez l'Aventurière sur chaque point « 7 » : le piège, le levier, le tas. Chaque fois, côté joueur, faites un clic droit sur elle.", see: "Un second portrait chaque fois. (Pour le tas, visez le coin en haut à gauche de la case : la corde est là.) Celui du piège s'appelle « Piège ». Son vrai nom, « Nom secret du piège », n'est jamais écrit." },
    { who: "J", do: "Clic droit sur le Halfelin, au point « 8 ». Un coffre secret est sous lui.", see: "Aucun portrait de coffre, aucune entrée de coffre. Côté MJ, le même clic droit montre le coffre." },
    { who: "J", do: "Clic droit sur la case « 9 ». Un coffre hors jeu y est caché.", see: "Le menu d'une case vide. Rien ne parle d'un coffre." },
    { who: "J", do: "Clic droit sur le Familier, au point « 10 ». Il est posé sur une créature sans nom. Survolez le second portrait.", see: "« Créature ». Son vrai nom, « Espionne masquée », n'est écrit nulle part." },
    { who: "MJ", do: "Clic droit sur la case vide « 11–12 ». Fermez le menu. Puis cliquez le bouton « Créer sur la scène », en bas des outils de tokens.", see: "D'abord aucune entrée de création. Après le bouton : « Créer sur la scène activé… »." },
    { who: "MJ", do: "Refaites un clic droit sur la même case vide. Puis coupez le bouton.", see: "Le menu propose « Créer un piège ici » et « Créer un coffre ici »." }
  ]
};

const LOOT_WALK = {
  key: "butin", title: "Jetons sur butin, noms et dangers", checks: "Votre token passe avant le butin. Le nom d'un piège reste secret, celui d'un danger visible non.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  before: "Côté joueur, ouvrez les réglages de DAS · Loot & Trade et mettez « Fouille au clic gauche » sur « Y aller, puis ouvrir ». Côté MJ, « Mode piège avancé » reste décoché.",
  steps: [
    { who: "J", do: "Cliquez l'Aventurière. Elle est debout sur un corps, au point « 1–3 ».", see: "Elle est sélectionnée. Aucune fenêtre de fouille ne s'ouvre." },
    { who: "J", do: "Faites-la glisser deux cases à droite.", see: "Elle se déplace. Aucune fenêtre ne s'ouvre." },
    { who: "J", do: "Cliquez maintenant le corps seul.", see: "L'Aventurière y va, puis la fenêtre « Fouille : Garde mort » s'ouvre. Fermez-la." },
    { who: "J", do: "Faites glisser l'Aventurière sur le coffre « 4 ».", see: "Elle s'arrête sur la case du coffre. Rien ne l'en empêche." },
    { who: "MJ", do: "Posez l'Aventurière à côté du piège « 5–6 ». Puis, côté joueur, clic droit sur ce piège.", see: "Le menu propose « Désamorcer le piège ». Le nom « Nom secret du piège » n'est écrit nulle part." },
    { who: "J", do: "Choisissez « Désamorcer le piège », puis « Tenter ».", see: "Le tchat dit « Aventurière désamorce ce piège. » Pas de nom secret." },
    { who: "J", do: "Faites marcher le Halfelin sur les flammes « 7 ».", see: "Il perd 5 points de vie. « Halfelin est pris par Flammes. » Un danger visible garde son nom." },
    { who: "MJ", do: "Posez l'Aventurière à côté du levier « 8 ». Puis, côté joueur, clic droit dessus et « Actionner : Vieux levier ».", see: "Vous entendez le levier. La porte à droite s'ouvre." }
  ]
};

const NOBODY_FALLS = "Personne ne tombe. Aucune ligne dans le tchat.";
const FIGHT = {
  key: "combat", title: "Déplacement et combat", checks: "Un corps ne ralentit pas. Finir son tour dans la case d'une autre créature fait tomber À terre, avec des exceptions.",
  need: "Le MJ. Le joueur ne sert qu'à la première étape.",
  before: "Le combat est prêt, avec l'ordre des tours. Ouvrez l'onglet Combat et cliquez « Commencer le combat » (« Start Combat »). Les créatures sont déjà posées l'une sur l'autre : vous n'avez qu'à passer les tours.",
  steps: [
    { who: "J", do: "C'est le tour de l'Aventurière. Faites-la glisser dans le couloir, par-dessus les deux corps, 5 cases à droite. Ne lâchez pas encore.", see: "Le trajet affiche « 25 ft » (ou « 25 pi ») au bout : les cases des corps ne coûtent rien de plus." },
    { who: "J", do: "Lâchez le bouton de la souris.", see: "Elle passe sur les corps et arrive au bout. Il lui reste 5 pieds." },
    { who: "MJ", do: "Cliquez « tour suivant » : c'est au Garde A. Cliquez encore : son tour finit.", see: "« Garde A termine son tour dans l'espace d'une autre créature et tombe À terre. » L'autre garde reste debout." },
    { who: "MJ", do: "Finissez le tour du Rat (Très petit).", see: NOBODY_FALLS },
    { who: "MJ", do: "Finissez le tour de l'Ogre (Grand, sur un Garde plus petit).", see: NOBODY_FALLS },
    { who: "MJ", do: "Finissez le tour du Garde D. Il est sur un corps.", see: NOBODY_FALLS },
    { who: "MJ", do: "Finissez le tour de la Volante. Elle est à 10 pieds au-dessus d'un Garde.", see: NOBODY_FALLS },
    { who: "MJ", do: "Finissez le tour du Garde F. Sous lui, un Garde que le MJ a caché.", see: NOBODY_FALLS },
    { who: "MJ", do: "Finissez le tour du Garde G. Sous lui, l'objet d'un sort.", see: NOBODY_FALLS },
    { who: "MJ", set: "DAS · Core, cochez « Avancé » en haut, onglet « Déplacement » : décochez « À terre dans l'espace d'une autre créature ».", do: "Finissez le tour du Garde H, posé sur un autre Garde.", see: `${NOBODY_FALLS} Recochez le réglage.` },
    { who: "MJ", after: true, do: "C'est au Mage. Avec sa feuille, lisez le parchemin de sphère de feu (il n'y en a qu'un). Posez la sphère à trois cases de lui.", see: "La sphère apparaît. Le parchemin disparaît de la feuille." },
    { who: "MJ", after: true, do: "Passez les tours jusqu'au tour suivant du Mage. Sélectionnez la sphère et faites un clic droit dessus. Puis déplacez-la de 4 cases.", see: "Le menu propose « Renvoyer Sphère de feu ». La déplacer coûte l'Action Bonus du Mage. Si le tour de la sphère s'affiche un instant, il est passé tout seul." },
    { who: "MJ", after: true, do: "Cliquez « Renvoyer Sphère de feu ». Attendez le tour suivant du Mage. Dans la barre du Mage, clic droit sur le sort de sphère de feu, puis « Lancer sans DAS ». Posez-la.", see: "La sphère apparaît, posée par dnd5e seul." },
    { who: "MJ", after: true, do: "Sélectionnez cette nouvelle sphère, clic droit dessus, puis déplacez-la.", see: "Le menu ne propose pas « Renvoyer ». La déplacer ne coûte rien au Mage : DAS n'y touche pas." }
  ]
};

export const TABLE_STEPS = [TRAP_WINDOW, MENU, LOOT_WALK, FIGHT];
