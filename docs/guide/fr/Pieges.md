# Pièges

*[English version](Traps)*

Un piège de DAS est **un acteur qui « lance » une activité** — une sauvegarde contre des fléchettes, un jet d'attaque d'une lame — sur
les créatures qui se trouvent au mauvais endroit. Le moteur de combat résout tout : jets, dégâts, états. Le module, lui, décide quand
le piège part, sur qui, et comment les personnages le trouvent et le désamorcent.

![Un piège repéré : déclencheur et source en rouge, zone d'effet en orange](images/fr/piege-repere.webp)

## Les trois parties d'un piège

| Partie | La question | Exemple |
|---|---|---|
| **Déclencheur** | Qu'est-ce qui le fait partir ? | La dalle sur laquelle on marche, le couvercle qu'on soulève. |
| **Zone d'effet** | Qui est touché ? | Le couloir que balaient les flammes. Souvent, la dalle elle-même. |
| **Source** | D'où frappe-t-il ? | Les orifices dans le mur, la statue qui crache le feu. |

- Les trois peuvent être au même endroit (une fosse cachée : on marche dessus, on tombe dedans) ou à trois endroits différents.
- Le déclencheur et la source **se trouvent chacun à part**, avec leur propre DD : trouver les orifices dans le mur ne dit pas sur
  quelle dalle il ne faut pas marcher.
- Quand la source est repérée, la zone d'effet se montre aussi : on sait où il ne faut pas être.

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
> empoisonnée, DD 15) reçoit ce DD, et un échec le déclenche. Ceux qu'on neutralise sans jet une fois repérés (un pointon coincé
> sous le couvercle d'une fosse, un fil à couper, des trous à boucher) n'ont pas de DD : le champ est vide, le jet est lancé mais
> le désamorçage réussit à coup sûr. Changez ces valeurs dans les réglages du piège si votre table en décide autrement ; un DD
> effacé à la main fait de même.

Le champ **Activité** est une liste : choisissez l'activité de l'acteur à lancer, ou **« Selon le niveau des cibles »** — le module
prend alors la tranche du Guide du maître qui contient le niveau des cibles (le plus haut personnage, sinon le plus haut FP).

## Quatre façons de poser un piège

### 1. Un token piège (le plus simple)

Glissez un acteur piège (un piège du Guide du maître, par exemple) **sur la carte**, à l'endroit du piège. **Le token posé est le
piège** :

- il est **caché aux joueurs**, de disposition secrète ;
- le module pose sous lui une **région de ses cases** (avec un nom « … (DAS · Piège) »), qui le suit quand on le déplace et part avec lui :
  c'est son déclencheur et sa zone d'effet par défaut ;
- il part quand une créature **entre dans ses cases**, et frappe les créatures de ses cases ;
- pour le moteur, c'est un **objet**, pas une créature : il ne bloque pas le passage, ne s'entend pas, n'est jamais pris dans une zone
  de sort, n'a pas de « Voler » ; il reçoit les **immunités d'un objet** (dégâts de poison et psychiques, et les états qu'un objet ne
  subit pas) ;
- il se montre une fois parti ou repéré.

Pour le régler : clic droit sur le token, **« Réglages du piège »**. Réglé sur le **token prototype** de l'acteur (onglet **Identité**,
section **« DAS · Piège »**), le réglage est recopié sur chaque token posé ; chaque token posé garde ensuite son propre état (armé, trouvé, désamorcé…). Un déclencheur
ou une zone d'effet ailleurs (une autre région) se choisit sur un token posé, avec **« Choisir sur la carte »**.

![La section « DAS · Piège » du token prototype](images/fr/piege-token-reglages.webp)

### 2. Un piège de zone (région)

Pour un piège qui touche une zone plus grande que sa dalle, ou dont la source est ailleurs :

1. Glissez l'acteur piège sur la scène, comme ci-dessus : son token est le piège.
2. **Zone d'effet** : dessinez le couloir en région, puis choisissez-la dans les réglages du piège avec **« Choisir sur la carte »**.
3. **Déclencheur** : par défaut, les cases du token ; sinon, dessinez la dalle en région et choisissez-la de la même façon. Le module lui ajoute tout seul un petit comportement **« DAS · Déclencheur de piège »** : rien à y régler.
4. **Source** (facultatif) : une région ou une tuile de la scène (la statue), choisie sur la carte.

### 3. Un coffre piégé

Glissez un acteur piège **sur le coffre** et répondez **« Piéger ce coffre »** : le coffre porte lui-même le piège, sans token sur la scène,
et ses réglages s'ouvrent (**« Annuler »** le laisse sans piège). Le clic droit sur le coffre propose la même chose.

Dans les réglages d'un **« DAS · Conteneur »**, section **Coffre piégé**, cochez **Piégé**, puis choisissez l'acteur et l'activité.

- **Se déclenche** : à l'ouverture (le couvercle qu'on soulève, la serrure qui cède), au crochetage raté, ou les deux.
- **Zone d'effet** : vide, seul celui qui ouvre est touché ; sinon une région, même loin du coffre (le mur aux fléchettes en face).
- Repéré, le coffre brille en rouge, et l'ouvrir demande d'abord : **Désamorcer**, **Ouvrir quand même** ou **Renoncer**.

### 4. Une porte piégée

Même geste : un acteur piège glissé **sur la porte**, puis **« Piéger cette porte »**, ou son clic droit.

Dans la fenêtre d'un **mur-porte**, section **« DAS · Porte piégée »** : mêmes réglages que le coffre (vous pouvez glisser un acteur sur
le champ « Acteur piège »).

- Elle part quand la porte **s'ouvre** (clic sur la porte, ou « Ouvrir » / « Forcer » du menu du moteur), et / ou au **crochetage raté**
  de la serrure DAS · Core.
- Sans zone d'effet, elle touche celui qui ouvre (le token le plus proche de la porte).
- Repérée, la porte est tracée en rouge le long du mur.

![La section « DAS · Porte piégée » de la fenêtre du mur](images/fr/porte-piegee.webp)

## Les réglages d'un piège

La fenêtre de réglages est rangée en sections : **Piège**, **Zone d'effet**, **Source**, **Déclencheur**, **Armement et désamorçage**.

![La fenêtre « DAS · Piège » en sections](images/fr/piege-reglages.webp)

| Champ | Ce qu'il fait |
|---|---|
| **Acteur piège**, **Activité** | Ce qui frappe (voir plus haut). |
| **Taille minimale** | La plus petite créature qui le fait partir. **Petite** par défaut : un rat ou un familier Très petit passe dessus. |
| **Hauteur** | Au-dessus du sol, un token ne déclenche pas : une créature qui vole plus haut passe. 0 : seulement ce qui touche le sol. |
| **Armé** | Décoché : le piège ne part pas. Recochez pour le réarmer à la main. |
| **Réarmement** | **Jamais**, **À la main (MJ)** ou **Après un délai** (en minutes de temps du monde). **Jamais** : une fois parti, le piège est coché « Désamorcé » — plus de surbrillance, plus rien à désamorcer. |
| **DD de désamorçage** | Le test d'outils de voleur pour le désamorcer (15 par défaut). Vide : réussite assurée. |
| **Échec du désamorçage** | **Rien**, ou **Le piège se déclenche** (par défaut). |
| **Désamorcé** | Coché après un désamorçage réussi, ou quand un piège qui ne se réarme jamais est parti. Décochez (et cochez « Armé ») pour le remettre en état. |
| **Déclencheur caché** / **Source cachée** | Comment se trouve chaque partie : compétence (Perception ou Investigation), DD, distance passive, rayon de fouille, « Trouvé », texte de découverte. |

Les distances sont en pieds, converties toutes seules sur une scène en mètres.

## Trouver un piège

- **En passant** (Perception passive) : un personnage qui arrive à la **distance passive**, **en ligne de vue**, trouve la partie cachée si
  sa valeur passive atteint le DD. Toute la table voit une carte « X remarque quelque chose », un texte au-dessus du token et entend un
  son ; le détail est chuchoté au joueur.
- **En cherchant** : clic droit sur son propre token → **« Fouiller les environs »**. Hors combat, la fouille dure **10 s** (une jauge
  au-dessus du token, vue de tous ; bouger l'interrompt), puis le MJ lance les dés en secret. **Il y a toujours un jet, même s'il n'y a
  rien à trouver** : les joueurs ne peuvent pas deviner. En combat, elle coûte l'action. Un délai d'une minute sépare deux fouilles d'un
  même personnage.
- **Repéré** : le déclencheur et la source sont dessinés **en rouge**, en permanence (même en combat), et la zone d'effet
  aussi une fois la source trouvée. Les joueurs voient **un seul contour rouge** autour de toutes les cases à éviter ; le MJ, lui, garde une
  couleur par partie (déclencheur en rouge, zone d'effet en orange). Le chemin du moteur **évite** un déclencheur repéré. Un piège repéré n'est dessiné que s'il est en vue du
  joueur.

> Le même système trouve les **portes secrètes** : dans la fenêtre d'un mur, section **« DAS · Caché »** (une porte secrète devient une
> porte ordinaire une fois trouvée ; un mur caché cesse de bloquer la vue), et les **cachettes** des conteneurs.

## Désamorcer

- Clic droit sur le piège repéré (son token, sa case, le coffre, la porte) → **« Désamorcer le piège »**. Le personnage s'en approche
  d'abord s'il est trop loin.
- Le joueur confirme, puis le désamorçage dure **5 s** (jauge au-dessus du token, bruit d'outils ; bouger l'interrompt), puis son test
  d'outils de voleur est lancé.
- Le résultat attend la fin des dés 3D : réussi, raté, ou **déclenché** si l'échec fait partir le piège. Toute la table le voit (carte,
  texte au-dessus du token) et l'entend.

![La jauge de désamorçage au-dessus du token](images/fr/desamorcage.webp)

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

Clic droit (MJ) sur un piège — son token, sa case, sa porte, son coffre — même caché :

- **Déclencher le piège** — le faire partir à la main ;
- **Réarmer le piège** — armé, pas désamorcé, de nouveau caché ;
- **Désamorcer sans jet** ;
- **Mettre hors jeu** / **Remettre en jeu** — tout le piège disparaît pour les joueurs et ne se déclenche plus ;
- **Montrer le piège aux joueurs** / **Cacher le piège aux joueurs** ;
- **Réglages du piège**.

Un **token piège** a un seul état à la fois, avec son icône : caché, repéré, déclenché, désamorcé, détruit ou hors jeu. L'état se change
dans ce menu, dans les états du HUD du token ou dans les réglages de base de sa fenêtre. Côté MJ, des bandes barrent un piège hors jeu, un œil
fermé accompagne l'icône d'un piège désamorcé sans avoir été vu, et une image barrée signale « Pas d'image pour les joueurs ».

## Bon à savoir

- Un piège ne part qu'avec un **personnage** : le MJ qui ouvre un coffre sans token sélectionné ne déclenche rien.
- Le réarmement « après un délai » compte en **temps du monde** : il faut une horloge qui tourne (un module de calendrier, ou l'horloge
  en temps réel de DAS · Core).
- Les tokens pièges se dessinent à 80 % de leur case (réglage « Taille des objets posés ») ; leur déclencheur garde ses cases.
