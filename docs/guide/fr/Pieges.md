# Pièges

*[English version](Traps)*

Un piège de DAS est **un acteur qui « lance » une activité** — une sauvegarde contre des fléchettes, un jet d'attaque d'une lame — sur
les créatures qui se trouvent au mauvais endroit. Le moteur de combat résout tout : jets, dégâts, états. Le module, lui, décide quand
le piège part, sur qui, et comment les personnages le trouvent et le désamorcent.

![Un piège repéré, vu par un joueur : un seul contour rouge autour des cases à éviter](images/fr/piege-repere.webp)

## Les trois parties d'un piège

| Partie | La question | Exemple |
|---|---|---|
| **Déclencheur** | Qu'est-ce qui le fait partir ? | La dalle sous les pas, le couvercle soulevé. |
| **Zone d'effet** | Qui est touché ? | Le couloir que balaient les flammes. Souvent, la dalle elle-même. |
| **Source** | D'où frappe-t-il ? | Les orifices dans le mur, la statue qui crache le feu. |

- Les trois peuvent être au même endroit (une fosse cachée : la créature marche dessus et tombe dedans) ou à des endroits différents.
- Pour un piège posé sur la scène, la source est **le jeton du piège** : le jeton dans le mur, le déclencheur sur la dalle.
- Pour un coffre ou une porte, une source à part (les orifices dans le mur) peut **se trouver séparément**, avec son propre DD.

## L'acteur piège et son activité

Le piège a besoin d'un **acteur** qui porte l'activité à lancer :

- un des **huit pièges du Guide du maître 2024** (module officiel, compendium d'acteurs) : prêts à poser, avec une activité par tranche
  de niveaux (1–4, 5–10, 11–16, 17–20). Leurs DD (détection, désamorçage) sont lus tout seuls dans leur description ;
- ou **n'importe quel PNJ fait main** : une créature au type « Trap » (ou « Piège »), ou n'importe quel PNJ marqué par un clic
  droit dans la barre latérale des acteurs, **« Marquer comme piège (DAS) »** ;
- ou, sans aucun contenu premium, l'acteur **« Piège simple »**, créé par le module dans le dossier « DAS · Pièges » : chaque glisser sur la
  scène en fait un nouveau piège à vous (« Piège simple 2 », « 3 »…) et ouvre ses réglages. Au départ : sauvegarde de Dextérité DD 12,
  1d10 dégâts perforants, moitié en cas de réussite, DD 12 pour le repérer et le désamorcer.

La fenêtre de réglages d'un piège simple règle aussi ce qu'il fait : jet d'attaque ou de sauvegarde, dégâts, état. Pour tout autre piège, jet et
dégâts se règlent sur sa fiche (**« Ouvrir la fiche »**). Si d'autres pièges sont du même type, l'enregistrement demande **« Ce piège
seulement »** ou **« Tous les pièges de ce type »** ; ce qui tient à l'endroit (état, zones, direction) reste toujours propre à chacun.

Dupliqué dans la barre latérale (**« Dupliquer »** de Foundry), un acteur piège devient un piège à part entière, libre à modifier.

> **Pas de DD de désamorçage ?** C'est voulu. Un piège du Guide du maître dont le texte prévoit un test d'Escamotage (l'aiguille
> empoisonnée, DD 15) reçoit ce DD, et un échec le déclenche. Ceux qui se neutralisent sans jet une fois repérés (un pointon coincé
> sous le couvercle d'une fosse, un fil à couper, des trous à boucher) n'ont pas de DD : le champ est vide, le jet est lancé mais
> le désamorçage réussit à coup sûr. Changez ces valeurs dans les réglages du piège si votre table en décide autrement ; un DD
> effacé à la main fait de même.

Pour un piège qui a un effet par tranche de niveaux, **« Puissance »** vaut **« Automatique : s'adapte au groupe »** au départ : le module
prend la tranche du plus haut personnage de la scène (sans personnage : le plus haut FP parmi les cibles). Une tranche précise peut aussi être choisie.

## Créer un piège

Deux gestes, et rien d'autre : **glisser un acteur piège sur la scène**, ou passer par **une porte ou un coffre**.

### 1. Sur la scène : un jeton piège

Glissez un acteur piège **sur la scène**, à l'endroit du piège. **Le jeton posé est le piège**, en un seul objet :

- il est **caché aux joueurs** et **verrouillé** sur place ; **« Déverrouiller (pour le déplacer) »**, dans son menu, permet de le bouger ;
- il part quand une créature **entre dans ses cases** ;
- il touche **la créature qui le déclenche**, ou, si son attaque a sa propre zone (un cône, une ligne, une sphère), toutes les créatures
  de cette zone ;
- aucune région n'est posée tant que vous n'en demandez pas ;
- pour le moteur, c'est un **objet**, pas une créature : il ne bloque pas le passage, reste sous les créatures, n'entre jamais dans un combat
  comme combattant, n'a pas de « Voler » et reçoit les **immunités d'un objet** (dégâts de poison et psychiques, et les états qu'un objet ne
  subit pas) ;
- il se montre aux joueurs une fois repéré ou déclenché.

Pour le régler : clic droit sur le jeton, **« Réglages du piège »**.

**Ailleurs que sur ses cases.** Dans les réglages de base, **« Se déclenche »** et **« Touche »** se règlent chacun de leur côté :

- **« Dans la zone dessinée »** : le piège part, ou frappe, dans une région de la scène ;
- **Templates** : une forme toute prête en un clic (carré, croix, ligne, couloir, cône… et **« Une seule dalle »** pour le déclencheur) ;
  **« Tourner »** l'oriente, ou fait passer la dalle d'une case à l'autre autour du jeton ;
- **« Dessiner la région »**, puis **« Modifier la région »** : le tracé à la main, avec les outils de la scène. **« Terminé »**, dans le
  bandeau, ramène à la fenêtre ;
- **« Grouper »** : déplacer ou tourner le jeton emporte ses régions ; une région déplacée bouge seule. **« Dégrouper »** : chaque élément bouge seul.

![« Touche », dans les réglages de base : les trois réponses et les templates](images/fr/piege-zones.webp)

**Une attaque qui a sa propre zone** (un cône, une ligne) part du jeton vers la créature qui le déclenche. **« Orienter le tir… »**, dans le
menu du piège ou dans sa fenêtre, lui donne une direction fixe : cliquez un point de la scène. Une flèche au bord du jeton la montre, au MJ
seulement.

**Copier-coller.** Un piège collé ou dupliqué est un piège neuf : caché, armé, jamais repéré, avec les mêmes réglages. Sur la même scène,
il reçoit ses propres copies des zones dessinées. Collé sur une autre scène, il n'a plus de zone dessinée : un message le signale, et de
nouvelles zones se tracent dans ses réglages.

**Régler l'acteur une fois pour toutes** : fenêtre du **jeton prototype**, onglet **Identité**, section **« DAS · Piège »**, bouton
**« Piège… »**. Chaque jeton posé ensuite naît avec ces réglages, puis garde son propre état.

### 2. Un coffre piégé

Glissez un acteur piège **sur le coffre** et répondez **« Piéger ce coffre »** : le coffre porte lui-même le piège, sans jeton sur la scène,
et ses réglages s'ouvrent (**« Annuler »** le laisse sans piège). Le clic droit sur le coffre propose la même chose, comme le bouton
**« Piège… »** des réglages du conteneur.

- **Se déclenche** : quand quelqu'un l'ouvre, quand un crochetage rate, ou les deux.
- **Zone d'effet** : sans zone, seule la créature qui ouvre est touchée ; sinon une région, même loin du coffre (le mur aux fléchettes en
  face).
- Repéré, le coffre brille en rouge, et l'ouvrir demande d'abord : **Désamorcer**, **Ouvrir quand même** ou **Renoncer**.

### 3. Une porte piégée

Même geste : un acteur piège glissé **sur la porte**, puis **« Piéger cette porte »**, ou le clic droit sur la porte. La fenêtre du mur a
aussi une section **« DAS · Porte piégée »**, avec le bouton **« Piège… »**.

- Le piège part quand la porte **s'ouvre** (clic sur la porte, ou « Ouvrir » / « Forcer » du menu du moteur), et / ou au **crochetage raté**
  de la serrure DAS · Core.
- Sans zone d'effet, il touche la créature qui ouvre (le jeton le plus proche de la porte).
- Repérée, la porte est tracée en rouge le long du mur.

![Un acteur piège glissé sur une porte : la question posée au MJ](images/fr/porte-piegee.webp)

### Les pièges en zone des versions précédentes

Les régions « DAS · Piège » déjà posées fonctionnent comme avant et se règlent dans la même fenêtre, mais ce n'est plus la façon de créer un
piège. **« Convertir en jeton de piège… »**, dans leur menu, en fait un jeton avec les mêmes réglages ; **« Revenir au piège en zone… »**
reste possible ensuite.

## Les réglages d'un piège

Une seule fenêtre pour tous les pièges, en deux onglets.

![Les réglages de base d'un piège](images/fr/piege-reglages.webp)

**Réglages de base**

| Réglage | Ce qu'il fait |
|---|---|
| **Quel piège ?** | Ce qui frappe : le formulaire d'un piège simple, sinon le résumé de sa fiche et **« Ouvrir la fiche »**. |
| **DD pour le repérer** | La valeur à atteindre, en passant ou en fouillant. |
| **DD pour le désamorcer** | Le test d'outils de voleur. Vide : réussite assurée. |
| **Se réarme** | **Jamais**, **Quand le MJ le réarme** ou **Tout seul, après un délai** (en minutes de temps du monde). |
| **Agit à chaque round** | En combat, le piège a sa ligne dans le suivi, à l'initiative choisie, et frappe à son tour les créatures de sa zone, jusqu'à son désamorçage, sa destruction ou la fin du combat. Caché, sa ligne n'est visible que du MJ. |
| **Destructible** | Jeton piège seulement. Une fois repéré, il peut être attaqué et subit les dégâts de zone ; à 0 point de vie, il est détruit et ne part plus. Un piège simple a une CA de 15 et 10 points de vie au départ ; les autres gardent ceux de leur fiche. |
| **Se déclenche**, **Touche** | Où il part et qui il frappe (voir plus haut). |
| **Son** | Un son au déclenchement, entendu de tous ceux qui regardent cette scène, à ce niveau. |
| **État actuel** | L'état du piège, changé aussitôt, et **« Réarmer le piège »**. |

**Options avancées**

| Réglage | Ce qu'il fait |
|---|---|
| **Taille minimale pour le déclencher** | **Petite** par défaut : un rat ou un familier Très petit passe dessus. |
| **Ne se déclenche pas au-dessus de** | Une créature qui vole plus haut passe. 0 : seules les créatures au sol le déclenchent. |
| **Options de détection** | Compétence (Perception ou Investigation), DD, distance de repérage passif, portée d'une fouille, indice visible. |
| **Aucune image pour les joueurs** | Pour un piège sans objet visible (un glyphe) : une fois repéré, les joueurs ne voient que les cases à éviter. |
| **Test de désamorçage** | Outils de voleur, ou Arcanes pour un piège magique. |
| **Si le désamorçage rate** | Rien, ou **Le piège se déclenche** (par défaut). |
| **Image d'ambiance** | Une image à montrer aux joueurs depuis le menu du piège. |

Les distances de détection sont en pieds, converties toutes seules sur une scène en mètres. **« Exporter »** et **« Importer »** passent les réglages d'un piège
par un fichier.

> **Destructible et jeton lié.** Un jeton lié à son acteur (« Lier les données de l'acteur ») ne peut pas être détruit par les dégâts :
> ses points de vie sont ceux de l'acteur. Les pièges glissés sur la scène ne sont jamais liés.

## Trouver un piège

- **En passant** (Perception passive) : un personnage qui arrive à la **distance passive**, **en ligne de vue**, trouve la partie cachée si
  sa valeur passive atteint le DD. Toute la table voit une carte « X remarque quelque chose », un texte au-dessus du jeton et entend un
  son ; le détail est chuchoté au joueur.
- **En cherchant** : clic droit sur son propre jeton → **« Fouiller les environs »**. Hors combat, la fouille dure **10 s** (une jauge
  au-dessus du jeton, vue de tous ; bouger l'interrompt), puis le MJ lance les dés en secret. **Il y a toujours un jet, même s'il n'y a
  rien à trouver** : les joueurs ne peuvent pas deviner. En combat, elle coûte l'action. Un délai d'une minute sépare deux fouilles d'un
  même personnage.
- **Repéré** : le jeton du piège apparaît, et les joueurs voient **un seul contour rouge** autour de toutes les cases à éviter, en permanence
  (même en combat). Le MJ, lui, garde une couleur par partie (déclencheur en rouge, zone d'effet en orange). Le chemin du moteur **évite**
  un déclencheur repéré. Un piège repéré n'est dessiné que s'il est en vue du joueur.

> Le même système trouve les **portes secrètes** : dans la fenêtre d'un mur, section **« DAS · Caché »** (une porte secrète devient une
> porte ordinaire une fois trouvée ; un mur caché cesse de bloquer la vue), et les **cachettes** des conteneurs.

## Désamorcer

- Clic droit sur le piège repéré (son jeton, sa case, le coffre, la porte) → **« Désamorcer le piège »**. Le personnage s'en approche
  d'abord s'il est trop loin.
- Le joueur confirme, puis le désamorçage dure **5 s** (jauge au-dessus du jeton, bruit d'outils ; bouger l'interrompt), puis son test
  d'outils de voleur (ou d'Arcanes) est lancé.
- Le résultat attend la fin des dés 3D : réussi, raté, ou **déclenché** si l'échec fait partir le piège. Toute la table le voit (carte,
  texte au-dessus du jeton) et l'entend.

![La jauge de désamorçage au-dessus du jeton](images/fr/desamorcage.webp)

## Quand il part

Le piège frappe **aussitôt**, en combat comme hors combat, et le moteur résout la sauvegarde ou l'attaque contre chaque créature de la
zone d'effet. Aucun combat ne commence, le jeu n'est pas mis en pause, l'ordre d'initiative ne change pas.

**La carte du tchat** : le MJ y lit tout le piège. Les joueurs n'y voient que le nom de la porte ou du coffre (sinon « Piège »), ou le
vrai nom du piège s'ils l'avaient déjà repéré, le jet demandé et les dégâts, jamais la description ni les DD.

**Déclenché à la main** (« Déclencher le piège », dans le menu du MJ ci-dessous), il frappe tout de suite aussi, sans fenêtre :

- une zone : les créatures **dans la zone à ce moment**. Personne ? Le piège se déclenche quand même, et le tchat le dit ;
- la zone de sa propre attaque (un cône, une ligne) : le MJ **vise**, sauf si une direction est déjà donnée au tir ;
- la seule créature qui le déclenche : les créatures que le MJ a **ciblées**, sinon la créature qu'il **clique** (clic droit ou Échap :
  renoncer, le piège reste armé).

**Alt + clic** sur « Déclencher le piège » donne l'Avantage au jet d'attaque du piège, **Ctrl + clic** le Désavantage.

## Le menu du MJ

Clic droit (MJ) sur un piège — son jeton, sa case, sa porte, son coffre — même caché :

- **Déclencher le piège** — le faire partir à la main ;
- **Réarmer le piège** — armé, plus désamorcé, réparé, de nouveau caché ;
- **Désamorcer sans jet** ;
- **Détruire le piège** ;
- **Montrer aux joueurs** / **Cacher aux joueurs** ;
- **Mettre hors jeu** / **Remettre en jeu** — tout le piège disparaît pour les joueurs et ne se déclenche plus ;
- **Déverrouiller (pour le déplacer)** / **Verrouiller sur place** ;
- **Orienter le tir…** — seulement si l'attaque du piège a sa propre zone ;
- **Réglages du piège** ;
- **Supprimer le piège** — un message privé permet de le restaurer pendant 10 minutes.

Détruire, verrouiller et orienter ne concernent que les jetons pièges.

Un **jeton piège** a un seul état à la fois, avec son icône : caché, repéré, déclenché, désamorcé, détruit ou hors jeu. L'état se change
dans ce menu, dans les états du HUD du jeton ou dans les réglages de base de sa fenêtre. Côté MJ, des bandes barrent un piège hors jeu, un œil
fermé accompagne l'icône d'un piège désamorcé sans avoir été vu, et une image barrée signale « Aucune image pour les joueurs ». Un piège destructible
abîmé se fissure sous les yeux de tous ; ses points de vie restants ne s'affichent que pour le MJ.

## Bon à savoir

- Un piège ne part qu'avec un **personnage** : le MJ qui ouvre un coffre sans jeton sélectionné ne déclenche rien.
- Le réarmement « après un délai » compte en **temps du monde** : il faut une horloge qui tourne (un module de calendrier, ou l'horloge
  en temps réel de DAS · Core).
- Les jetons pièges se dessinent à 80 % de leur case (réglage « Taille des objets posés ») ; le déclencheur, lui, couvre les cases entières.
