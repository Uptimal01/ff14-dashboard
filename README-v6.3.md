# Version 6.3 — Aide-mémoire d’Éorzéa
Mise à jour pour le tableau de bord v6.2 déjà installé. Comprend 28 fiches originales en français, centrées principalement sur ARR et les activités quotidiennes/hebdomadaires. La bibliothèque est consultable sans connexion. Les références (Lodestone, guides du jeu et wiki communautaire) sont accessibles dans chaque fiche ; les textes du jeu et son histoire ne sont pas reproduits. Les liens externes peuvent cependant contenir des spoilers.

## Installation
1. Vérifie que le site actuel fonctionne en version 6.2 et que les règles Firebase 6.2 sont déjà publiées. Fais si possible une sauvegarde personnelle dans la section Sauvegarde.
2. Sur GitHub, crée une branche `v6-3-guides` à partir de `main`.
3. Dans cette branche, à la racine, charge les fichiers `index.html`, `app.js`, le nouveau `guides.js`, `README-v6.3.md` et le dossier `tests/`. Respecte les chemins : le fichier de test reste dans `tests/test_frontend.cjs`.
4. Valide le commit, crée une pull request de `v6-3-guides` vers `main` et vérifie les cinq fichiers modifiés/ajoutés. Fusionne si aucun conflit. Ne change pas `config/`, `data/`, `character.json`, `sync.py` ni le workflow. Cette édition n'a pas besoin de remplacer `firestore.rules` : les associations de guides sont des propriétés facultatives des éléments des listes déjà autorisées par la 6.2.
5. Après le déploiement GitHub Pages, ouvre le site, fais Ctrl+F5 et vérifie « Version 6.3 » dans le pied de page.

## Utilisation
- **Aide-mémoire** : recherche par nom, lieu, quête ou mot-clé ; filtre par catégorie et niveau. Clique sur une fiche pour lire ses conditions de déblocage, coordonnées, PNJ lorsque connus, étapes, récompenses et sources.
- **Missions / Tableau de bord** : les 11 activités fournies depuis la version 6.1 possèdent un bouton Guide. Les anciennes tâches personnalisées reconnues par leur nom peuvent aussi proposer le bon guide. Une tâche inconnue peut être associée à une fiche disponible.
- **Administration → Personnaliser mes routines** : champ Guide associé. « Automatique » recherche une correspondance d'après le nom, « Aucun guide » désactive explicitement cette association, ou choisis une fiche précise. L'identifiant du guide est enregistré avec la tâche, sans déplacer les cases cochées ni les minuteurs.
- Depuis une fiche d'activité quotidienne/hebdomadaire, « Ajouter à ma routine... » préremplit le formulaire d'administration ; le joueur confirme avec Ajouter la tâche. Il ne s'agit pas d'une écriture automatique.
- Les guides décrivent le niveau minimum. Le filtre compare aux niveaux de classes relevés sur le Lodestone pour le personnage sélectionné. Il ne vérifie ni la progression réelle des quêtes, ni les droits d'accès aux extensions, ni l'équipement, ni la complétion de missions. « Niveau atteint » n'est donc pas synonyme de « débloqué ». Sans données, le niveau est inconnu.
- Les guides des montures, mascottes et mirages sont aussi accessibles depuis les sections correspondantes.
- Les guides sont statiques et ne se mettent pas à jour automatiquement avec les patchs du jeu. La date de consultation figure sur les fiches ; utilise les conditions affichées dans le jeu comme référence.

## Vérification
Tests Node : `node tests/test_frontend.cjs`. Le catalogue, la recherche, les filtres, la navigation, les 11 correspondances de base, l'association modifiable des tâches, la migration 6.2 et l'isolation simulée sont testés en local. Les tests précédents (connexion Google simulée, remise à zéro, minuteurs, sauvegarde et profils) restent inclus. Ils ne remplacent pas un test dans le navigateur et sur le vrai Firebase.

Après installation : ouvrir la fiche Servants depuis Missions, chercher « Sylphes », vérifier le niveau de Khloe pour un personnage sous le niveau 60, puis lier une tâche personnalisée à un guide et actualiser le site. Vérifier qu'un autre compte ne peut pas modifier le profil.
