/** What the protocol says before and after the seven scenes. */
export const INTRO = `# Essai à l'œil — DAS · Loot & Trade et DAS · Core

Du 22 décembre 2026. Comptez environ une heure. Les scènes vont de la plus importante à la moins importante : vous pouvez vous arrêter quand vous voulez.

Pour chaque étape : faites le geste, comparez avec le résultat attendu, cochez. Si c'est différent, écrivez ce que vous voyez dans « Remarque ». Continuez ensuite : les étapes suivantes restent valables.

## Avant l'essai

1. Lancez Foundry et ouvrez un monde **sur votre ordinateur** (par exemple « dnd-6 »). Jamais votre campagne « dandd » : la macro la refuse, comme The Forge.
2. Créez une macro : cliquez une case vide de la barre de macros, en bas. Mettez le type sur « Script ».
3. Ouvrez le fichier \`E:\\Darsh MJ\\Dev Foundry\\tri-demandes\\MACRO-SCENES-ESSAI.js\` avec le Bloc-notes. Copiez tout (Ctrl + A, Ctrl + C). Collez dans la macro. Enregistrez.
4. Cliquez la macro. Vérifiez le nom du monde dans la fenêtre. Choisissez votre compte joueur. Cliquez « Créer ». Attendez « 7 scènes d'essai sont prêtes ».
5. Enlevez la pause du jeu (barre Espace).

**Le joueur.** Ouvrez un second navigateur (par exemple Edge, si Foundry est dans l'application ou dans Chrome). Allez à \`http://localhost:30000\` et connectez-vous avec le compte joueur choisi. Mettez les deux fenêtres côte à côte.

Si cette adresse ne répond pas, prenez l'adresse affichée dans la barre de votre navigateur MJ. Le compte joueur n'a pas besoin de changer de mot de passe : connectez-vous comme d'habitude.

**La console.** Dans les deux navigateurs, appuyez sur F12 et gardez l'onglet « Console » ouvert. Si une ligne rouge apparaît, notez-la dans « Remarque ».

**Changer de scène.** Le MJ fait un clic droit sur la scène dans la barre du haut, puis « Activer » (« Activate »). Le joueur suit tout seul.

**Se repérer.** Les étiquettes sur la carte portent le numéro des étapes. Le livre en haut à gauche de chaque scène rappelle les étapes. Le MJ est seul à le voir.

**Poser un token.** Quand une étape dit « posez », le MJ fait glisser le token. Pour passer à travers les murs, le MJ allume d'abord l'icône de fantôme, dans les outils de tokens à gauche (« Toggle Unconstrained Movement »).

**Les réglages.** Ils sont dans Configurer les réglages, puis « DAS · Réglages » (DAS · Core) ou « {{SettingsWindow.Title}} ». Chaque étape donne l'onglet et le nom exact.

**Recommencer une scène.** Relancez la macro et cliquez « Créer » : tout est refait à neuf.

Les étapes marquées *(après la dernière fusion du Core)* attendent une branche du Core pas encore fusionnée. Sautez-les si elle ne l'est pas.
`;

export const OUTRO = `## Après l'essai

1. Remettez les réglages que vous avez changés.
2. Relancez la macro et cliquez « Supprimer ». Les scènes, les fiches, les journaux et les dossiers de l'essai disparaissent. Le reste du monde n'est pas touché.
3. Les pièges que vous avez créés vous-même à la scène 4 restent dans le dossier d'acteurs « {{TrapActor.Folder}} ». Supprimez-les à la main.

## Ce qui n'est pas couvert

- Deux MJ connectés en même temps.
- Un vrai second joueur, sur un autre ordinateur ou à distance.
- Les pièges des livres premium (Guide du maître). Les pièges d'ici sont faits maison.
- Les scènes en mètres, sans grille ou à hexagones.
- La vision des tokens : elle est coupée, pour que tout reste visible.
`;
