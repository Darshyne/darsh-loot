/** Test scenes 4 to 7: the steps, in French. Same shape as steps-doors.mjs. */
const TRAP_WINDOW = {
  key: "fenetre", title: "Fenêtre du piège", checks: "Créer, modifier, exporter, remplacer, supprimer et restaurer un piège.",
  need: "Le MJ seul. Pas de second navigateur.",
  steps: [
    { who: "MJ", do: "Clic droit sur le coffre « 1–5 », puis « {{PlaceMenu.TrapChest}} ».", see: "La fenêtre du piège s'ouvre. Elle demande « {{TrapEditor.Which.Legend}} »." },
    { who: "MJ", do: "Choisissez « {{TrapEditor.Which.Own}} », puis « {{SimpleTrap.Create}} ». Donnez un nom, « {{SimpleTrap.Kind.save}} », Dextérité, DD 12, dégâts 1d4 + 1, un type de dégâts, et un état. Puis « {{TrapEditor.Save}} ».", see: "« {{TrapEditor.Saved}} »" },
    { who: "MJ", do: "Refaites un clic droit sur le même coffre.", see: "« {{PlaceMenu.TrapChest}} » a disparu : un seul piège par coffre. « {{TrapMenu.Configure}} » le remplace." },
    { who: "MJ", do: "Ouvrez « {{TrapMenu.Configure}} ». Regardez vos valeurs, puis cliquez « {{TrapEditor.EditStrike.Button}} ».", see: "Vos valeurs sont là : le nom, le DD, les dégâts et l'état. « {{TrapEditor.EditStrike.Button}} » ouvre la fiche de l'attaque du piège. Fermez cette fiche." },
    { who: "MJ", do: "Dans la même fenêtre, cliquez « {{TrapExport.Export}} ». Puis « {{TrapExport.Import}} » et choisissez le fichier obtenu.", see: "Un message commence par « {{TrapExport.Done|name=…}} » Puis la fenêtre « {{TrapExport.ImportTitle}} » liste les réglages repris. Elle demande de choisir le piège vous-même : le fichier n'en garde que le nom. Fermez tout avec « {{TrapEditor.Cancel}} »." },
    { who: "MJ", do: "Clic droit sur l'icône de la porte « 6 », puis « {{PlaceMenu.TrapDoor}} ». Fermez avec « {{TrapEditor.Cancel}} ».", see: "La même fenêtre s'ouvre. Après « {{TrapEditor.Cancel}} », la porte n'est pas piégée." },
    { who: "MJ", do: "Clic droit sur le tas « 7 ».", see: "Aucune entrée ne propose de le piéger : un tas ne porte pas de piège." },
    { who: "MJ", do: "Clic droit sur le token piège « 8–9 », puis « {{TrapConvert.Menu}} », puis « {{TrapConvert.Yes}} ».", see: "Le token disparaît, une zone prend sa place. {{TrapConvert.Done|name=Piège à fléchettes}}" },
    { who: "MJ", do: "Clic droit sur cette zone, puis « {{TrapConvert.BackMenu}} », puis « {{TrapConvert.BackYes}} ».", see: "« {{TrapConvert.BackDone|name=Piège à fléchettes}} »" },
    { who: "MJ", do: "Clic droit sur la zone « 10–12 », puis « {{TrapDelete.Menu}} ». Confirmez.", see: "« {{TrapDelete.Done|count=1}} »" },
    { who: "MJ", do: "Dans le tchat, cliquez « {{TrapDelete.RestoreButton}} ».", see: "« {{TrapDelete.Restored}} » La zone est de retour." },
    { who: "MJ", do: "Supprimez-le encore, puis appuyez sur F5. Regardez le même message du tchat.", see: "Le bouton a disparu. « {{TrapDelete.Expired}} »" },
    { who: "MJ", do: "Clic droit sur la zone « 13 », puis « {{TrapMenu.Fire}} ».", see: "« {{TrapReady.Title|name=Piège sans effet}} »" }
  ]
};

const MENU = {
  key: "menu", title: "Menu contextuel", checks: "Le menu est rangé, montre un portrait par élément superposé, et ne trahit aucun secret.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  steps: [
    { who: "MJ", do: "Clic droit sur le Garde et la Volante, au point « 1–5 · 13 ».", see: "À gauche du menu, deux portraits : le Garde et la Volante." },
    { who: "MJ", do: "Cliquez le portrait de l'autre créature.", see: "Le menu devient le sien. Aucun token n'est sélectionné à votre place." },
    { who: "MJ", do: "Lisez ce menu de haut en bas.", see: "Des lignes séparent les groupes. « {{core:Menu.Hud}} » et « {{core:Debogueur.Menu}} » sont tout en bas, ensemble." },
    { who: "MJ", set: "DAS · Core, onglet « {{core:Reglages.Onglet.menu}} » : « {{core:Reglage.actorMenuGesture.Nom}} » sur « {{core:Reglage.actorMenuGesture.Choix.hud}} ».", do: "Cliquez le Garde avec le bouton du milieu de la souris.", see: "Le HUD de Foundry s'ouvre autour du token. Remettez ensuite « {{core:Reglage.actorMenuGesture.Choix.right}} »." },
    { who: "MJ", set: "DAS · Core, onglet « {{core:Reglages.Onglet.menu}} » : décochez « {{core:Reglage.tokenHudMenu.Nom}} ».", do: "Refaites un clic droit sur le Garde.", see: "« {{core:Menu.Hud}} » n'est plus dans le menu. Recochez le réglage." },
    { who: "J", do: "Clic droit sur l'Aventurière, posée sur le coffre « 6 ». Cliquez le portrait du coffre.", see: "Deux portraits. Le menu du coffre propose « {{Window.SearchContainer}} »." },
    { who: "MJ", do: "Posez l'Aventurière sur chaque point « 7 » : le piège, le levier, le tas. Chaque fois, côté joueur, faites un clic droit sur elle.", see: "Un second portrait chaque fois. (Pour le tas, visez le coin en haut à gauche de la case : la corde est là.) Celui du piège s'appelle « Piège ». Son vrai nom, « Nom secret du piège », n'est jamais écrit." },
    { who: "J", do: "Clic droit sur le Halfelin, au point « 8 ». Un coffre secret est sous lui.", see: "Aucun portrait de coffre, aucune entrée de coffre. Côté MJ, le même clic droit montre le coffre." },
    { who: "J", do: "Clic droit sur la case « 9 ». Un coffre hors jeu y est caché.", see: "Le menu d'une case vide. Rien ne parle d'un coffre." },
    { who: "J", do: "Clic droit sur le Familier, au point « 10 · 14 ». Il est posé sur une créature sans nom. Survolez le second portrait.", see: "« {{core:Menu.Creature}} ». Son vrai nom, « Espionne masquée », n'est écrit nulle part." },
    { who: "MJ", do: "Clic droit sur la case vide « 11–12 ». Fermez le menu. Puis cliquez le bouton « Créer sur la scène », en bas des outils de tokens.", see: "D'abord aucune entrée de création. Après le bouton : « {{core:CreerScene.Actif}} »" },
    { who: "MJ", do: "Refaites un clic droit sur la même case vide. Puis coupez le bouton.", see: "Le menu propose « {{PlaceMenu.CreateChest}} », et rien qui crée un piège ou un danger." },
    { who: "MJ", do: "Clic droit sur le Garde et la Volante, au point « 1–5 · 13 ». Survolez le portrait du Garde, puis faites un clic droit sur ce portrait.", see: "L'infobulle dit « {{core:Menu.PortraitSelectionner}} ». Le Garde est sélectionné, et le menu devient le sien." },
    { who: "J", do: "Clic droit sur le Familier, au point « 10 · 14 ». Faites un clic droit sur le portrait de la créature sans nom, puis sur celui du Familier.", see: "Le premier ne fait rien : cette créature n'est pas au joueur. Le second sélectionne le Familier." },
    { who: "MJ", do: "Clic droit sur la pile « 15 ». Trois tokens y sont, à trois hauteurs. Cliquez chaque portrait.", see: "Trois portraits : Garde du bas, Volante du milieu, Garde du haut. Chaque clic donne le menu de ce token, avec son nom en haut." },
    { who: "MJ", do: "Clic droit sur le Rat, au point « 16 ». Il est dans la case de l'Ogre, un token plus grand.", see: "Deux portraits : le Rat et l'Ogre. Chacun donne son menu." },
    { who: "J", do: "Clic droit sur le Halfelin, au point « 17 ». Il est debout sur un mort, lui-même posé sur un coffre. Cliquez chaque portrait.", see: "Trois portraits. Le menu du mort propose de le fouiller, celui du coffre propose « {{Window.SearchContainer}} ». Le menu du Halfelin ne mélange pas les deux." },
    { who: "MJ", do: "Clic droit sur l'icône de la porte « 18 ». Un Garde est posé dessus.", see: "Deux portraits : « {{core:Menu.Porte}} » et « Garde de la porte »." },
    { who: "J", do: "Sélectionnez la Cavalière, au point « 19–20 ». Clic droit sur la Monture, puis « {{core:Monture.Monter|name=Monture}} ».", see: "La Cavalière se place au milieu de la Monture." },
    { who: "MJ", do: "Clic droit sur la Cavalière en selle. Faites un clic droit sur le portrait de la Monture, puis sur celui de la Cavalière.", see: "Deux portraits. Chaque clic droit sélectionne la bonne créature." },
    { who: "J", do: "Clic droit sur le Familier, au point « 21 ». Le MJ a caché un Garde dessous. Puis refaites-le côté MJ.", see: "Côté joueur, aucun portrait : rien ne trahit le Garde. Côté MJ, deux portraits." },
    { who: "J", do: "Sélectionnez le Mage, au point « 22–24 ». Avec sa feuille ou sa barre, attaquez avec « Arc (essai) ». Placez la souris au milieu de la Cavalière en selle, sans cliquer. Appuyez sur Tab, puis cliquez.", see: "En haut de l'écran : « {{core:Visee.Pile|name=Cavalière|rank=1|count=2}} ». Après Tab, le cadre passe sur la Monture, et la ligne dit « {{core:Visee.Pile|name=Monture|rank=2|count=2}} ». Le clic attaque la Monture, pas la Cavalière." },
    { who: "J", do: "Attaquez encore avec « Arc (essai) ». Placez la souris sur la pile « 15 · 23–24 ». Appuyez deux fois sur Tab, une fois sur Maj + Tab, puis encore une fois sur Tab. Cliquez.", see: "La ligne nomme tour à tour le Garde du haut, la Volante du milieu et le Garde du bas. Maj + Tab revient au précédent. Le clic attaque le Garde du bas, sous les deux autres." },
    { who: "J", do: "Lancez le sort « Projectile magique » du Mage. Sur la même pile : un clic, puis deux fois Tab, puis deux clics.", see: "Le premier projectile part sur le Garde du haut, les deux autres sur le Garde du bas. La Volante du milieu ne perd rien." }
  ]
};

const LOOT_WALK = {
  key: "butin", title: "Jetons sur butin, noms et dangers", checks: "Votre token passe avant le butin. Le nom d'un piège reste secret, celui d'un danger visible non.",
  need: "Le MJ dans Foundry, et le joueur dans un second navigateur.",
  before: "Côté joueur, ouvrez les réglages de DAS · Loot & Trade et mettez « {{Settings.ClickToLoot.Name}} » sur « {{Settings.ClickToLoot.Walk}} ». Côté MJ, « {{Settings.AdvancedTraps.Name}} » reste décoché.",
  steps: [
    { who: "J", do: "Cliquez l'Aventurière. Elle est debout sur un corps, au point « 1–3 ».", see: "Elle est sélectionnée. Aucune fenêtre de fouille ne s'ouvre." },
    { who: "J", do: "Faites-la glisser deux cases à droite.", see: "Elle se déplace. Aucune fenêtre ne s'ouvre." },
    { who: "J", do: "Cliquez maintenant le corps seul.", see: "L'Aventurière y va, puis la fenêtre « {{Window.Title|name=Garde mort}} » s'ouvre. Fermez-la." },
    { who: "J", do: "Faites glisser l'Aventurière sur le coffre « 4 ».", see: "Elle s'arrête sur la case du coffre. Rien ne l'en empêche." },
    { who: "MJ", do: "Posez l'Aventurière à côté du piège « 5–6 ». Puis, côté joueur, clic droit sur ce piège.", see: "Le menu propose « {{TrappedTrap.Disarm}} ». Le nom « Nom secret du piège » n'est écrit nulle part." },
    { who: "J", do: "Choisissez « {{TrappedTrap.Disarm}} », puis « {{TrapZone.ConfirmYes}} ».", see: "Le tchat dit « {{TrapZone.DisarmCard|name=Aventurière|trap=@TrapZone.ThisTrap}} » Pas de nom secret." },
    { who: "J", do: "Faites marcher le Halfelin sur les flammes « 7 ».", see: "Il perd 5 points de vie. « {{Hazard.HitCard|name=Halfelin|hazard=Flammes}} » Un danger visible garde son nom." },
    { who: "MJ", do: "Posez l'Aventurière à côté du levier « 8 ». Puis, côté joueur, clic droit dessus et « {{Mechanism.Use|name=Vieux levier}} ».", see: "Vous entendez le levier. La porte à droite s'ouvre." },
    { who: "J", set: "DAS · Core, onglet « {{core:Reglages.Onglet.mouse}} » : « {{core:Reglage.clickToAttack.Nom}} » sur « {{core:Reglage.clickToAttack.always}} ». DAS · Loot & Trade : « {{Settings.ClickToLoot.Name}} » sur « {{Settings.ClickToLoot.Off}} ».", do: "Amenez l'Aventurière juste à côté de l'ennemi mort « 9–11 ». Survolez ce mort, puis cliquez-le.", see: "Le curseur de fouille s'affiche. Le clic ne fait rien : aucune attaque, aucune fenêtre, l'Aventurière ne bouge pas." },
    { who: "J", do: "Faites un clic droit sur le même mort.", see: "Le menu propose toujours de le fouiller." },
    { who: "J", set: "DAS · Loot & Trade : « {{Settings.ClickToLoot.Name}} » sur « {{Settings.ClickToLoot.Walk}} ».", do: "Cliquez encore l'ennemi mort.", see: "La fenêtre « {{Window.Title|name=Ennemi mort}} » s'ouvre. Aucune attaque. Fermez-la." },
    { who: "J", do: "Cliquez l'ennemi debout « 12 ». Il se tient sur un autre mort.", see: "L'Aventurière va l'attaquer. Aucune fenêtre de fouille : l'ennemi vivant passe avant le mort sous lui. Remettez ensuite « {{core:Reglage.clickToAttack.Nom}} » sur « {{core:Reglage.clickToAttack.off}} »." }
  ]
};

const NOBODY_FALLS = "Personne ne tombe. Aucune ligne dans le tchat.";
const FIGHT = {
  key: "combat", title: "Déplacement et combat", checks: "Un corps ne ralentit pas. Finir son tour dans la case d'une autre créature fait tomber À terre, avec des exceptions.",
  need: "Le MJ. Le joueur sert aux étapes 1, 2, 18 et 19.",
  before: "Le combat est prêt, avec l'ordre des tours. Ouvrez l'onglet Combat et cliquez « Commencer le combat » (« Start Combat »). Les créatures sont déjà posées l'une sur l'autre : vous n'avez qu'à passer les tours.",
  steps: [
    { who: "J", do: "C'est le tour de l'Aventurière. Faites-la glisser dans le couloir, par-dessus les deux corps, 5 cases à droite. Ne lâchez pas encore.", see: "Le trajet affiche « 25 ft » (ou « 25 pi ») au bout : les cases des corps ne coûtent rien de plus." },
    { who: "J", do: "Lâchez le bouton de la souris.", see: "Elle passe sur les corps et arrive au bout. Il lui reste 5 pieds." },
    { who: "MJ", do: "Cliquez « tour suivant » : c'est au Garde A. Cliquez encore : son tour finit.", see: "« {{core:EspacePartage.ATerre|name=Garde A}} » L'autre garde reste debout." },
    { who: "MJ", do: "Finissez le tour du Rat (Très petit).", see: NOBODY_FALLS },
    { who: "MJ", do: "Finissez le tour de l'Ogre (Grand, sur un Garde plus petit).", see: NOBODY_FALLS },
    { who: "MJ", do: "Finissez le tour du Garde D. Il est sur un corps.", see: NOBODY_FALLS },
    { who: "MJ", do: "Finissez le tour de la Volante. Elle est à 10 pieds au-dessus d'un Garde.", see: NOBODY_FALLS },
    { who: "MJ", do: "Finissez le tour du Garde F. Sous lui, un Garde que le MJ a caché.", see: NOBODY_FALLS },
    { who: "MJ", do: "Finissez le tour du Garde G. Sous lui, l'objet d'un sort.", see: NOBODY_FALLS },
    { who: "MJ", set: "DAS · Core, cochez « {{core:Reglages.Vue.Avance}} » en haut, onglet « {{core:Reglages.Onglet.movement}} » : décochez « {{core:Reglage.sharedSpaceProne.Nom}} ».", do: "Finissez le tour du Garde H, posé sur un autre Garde.", see: `${NOBODY_FALLS} Recochez le réglage.` },
    { who: "MJ", do: "C'est au Mage. Avec sa feuille, lisez le parchemin de sphère de feu (il n'y en a qu'un). Posez la sphère à trois cases de lui.", see: "La sphère apparaît. Le parchemin disparaît de la feuille. Si une fenêtre propose une autre apparence, gardez celle affichée." },
    { who: "MJ", do: "Passez les tours jusqu'au tour suivant du Mage. Sélectionnez la sphère et faites un clic droit dessus. Puis déplacez-la de 4 cases.", see: "Le menu propose « {{core:Menu.Renvoyer|name=Sphère de feu}} ». La déplacer coûte l'Action Bonus du Mage. La sphère n'a pas de tour à elle : si le sien s'affiche, il passe tout seul." },
    { who: "MJ", do: "Cliquez « {{core:Menu.Renvoyer|name=Sphère de feu}} ». Attendez le tour suivant du Mage. Dans la barre du Mage, clic droit sur le sort de sphère de feu, puis « {{core:SansDAS.Menu}} ». Posez-la.", see: "La sphère apparaît, posée par dnd5e seul. C'est un token ordinaire." },
    { who: "MJ", do: "Sélectionnez cette nouvelle sphère, clic droit dessus, puis déplacez-la.", see: "Le menu ne propose pas « {{core:Menu.Renvoyer|name=Sphère de feu}} ». La déplacer ne coûte rien au Mage : DAS n'y touche pas. Si le Mage perd sa concentration, elle reste sur la carte : supprimez-la à la main." },
    { who: "MJ", do: "C'est toujours au Mage. Clic droit sur lui, puis « {{core:Menu.Hud}} ». Dans les états, cliquez « Vol » (l'icône avec des ailes). Puis écrivez 10 dans l'élévation et validez avec Entrée.", see: "Le Mage reste en l'air, à 10 pieds. Il ne tombe pas." },
    { who: "MJ", do: "Toujours dans son HUD, cliquez encore « Vol » pour retirer l'état. Attendez 3 secondes.", see: "Le Mage tombe : son élévation revient à 0. Le tchat montre les dégâts de la chute." },
    { who: "MJ", do: "Terminez le combat. Dans le HUD du Mage, retirez « À terre » s'il est mis. Cliquez « Vol stationnaire », écrivez 10 dans l'élévation, puis cliquez « À terre ».", see: "Le Mage reste en l'air, à 10 pieds, même À terre." },
    { who: "J", do: "Faites glisser le Mage d'une case. Dans la fenêtre, choisissez « {{core:Renoncer}} ».", see: "« {{core:Deplacement.ATerreEnLAir|name=Mage}} » Le Mage n'a pas bougé." },
    { who: "J", do: "Clic droit sur le Mage, puis « {{core:Menu.SeRelever}} ». Faites-le glisser d'une case.", see: "Il se déplace, toujours à 10 pieds. Aucune fenêtre." }
  ]
};

export const TABLE_STEPS = [TRAP_WINDOW, MENU, LOOT_WALK, FIGHT];
