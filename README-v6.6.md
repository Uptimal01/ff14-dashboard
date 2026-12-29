# Éorzéa — Journal de l’aventurier 6.6
## Collection illustrée, hauts faits et statistiques

### Avant de commencer — aucune migration Firebase

Cette mise à jour s'applique à la **v6.5 installée**. Elle conserve les comptes Google, les données Firestore, les autorisations UID, les routines, les minuteurs, les guides 6.3, la comparaison entre amis, le partage en lecture seule et le déclenchement de synchronisation existant.

Le ZIP ne contient **aucun fichier de configuration, ancien fichier de données, secret, règle Firebase ni Worker**. Les profils et leurs suivis existants ne sont pas remplacés.

### Installation prudente

1. Vérifie que la version actuellement en ligne est la 6.5. Dans GitHub, crée une branche `v6-6-progression` depuis `main`.
2. Décompresse le ZIP. Téléverse uniquement son contenu dans la branche (pas le ZIP ni son dossier parent) :
   - `index.html`
   - `app.js`
   - `sync.py`
   - `tests/test_frontend.cjs`
   - `tests/test_sync.py`
   - `README-v6.6.md`
3. Ne remplace pas `guides.js`, `config/characters.json`, `config/firebase.json`, `config/lodestone-sync.json`, `firestore.rules`, `.github/workflows/sync.yml`, le Worker, `character.json` ni le dossier `data/lodestone/`.
4. Crée une pull request vers `main`. Vérifie les fichiers modifiés et les éventuels conflits. Si les tests sont exécutés dans la branche, attends leur réussite **avant de fusionner**.
5. Fusionne seulement si aucun autre changement ou conflit n'est signalé.
6. Après la fusion : Actions → Synchroniser Lodestone → Run workflow → branche **main** → Run workflow. Attends le crochet vert. Le workflow mettra à jour les fichiers de données, dont le nouveau `data/lodestone/catalog.json`.
7. Attends le déploiement GitHub Pages. Ouvre le site, fais Ctrl+F5 et clique sur **Actualiser l'affichage**.
8. Vérifie la connexion Google, ton suivi, les routines et un profil d'ami; puis ouvre Montures, Mascottes, Statistiques et Hauts faits.

Si un problème survient avant la fusion, ferme la pull request : la version 6.5 reste en ligne. Après fusion, un revert du commit de fusion rétablit le code précédent; ne restaure pas manuellement les données Firestore ni les fichiers de profils déjà collectés. À vérifier avec l'administrateur avant un éventuel retour en arrière.

### Ce qui change

- **Montures et mascottes illustrées** : liens vers les icônes publiques du Lodestone et images du catalogue communautaire, lorsqu'une correspondance unique est trouvée. Une icône neutre apparaît si l'image est inconnue ou indisponible. Aucun fichier graphique du jeu n'est incorporé au ZIP.
- **Méthodes d'obtention** : bouton « Comment obtenir » avec les sources communautaires disponibles pour la monture ou la mascotte et un lien vers la fiche correspondante. Il y a également un catalogue séparé, avec recherche par nom ou méthode et pagination. Il utilise l'API publique FFXIV Collect (`https://ffxivcollect.com/api/docs`), avec langue française demandée, et un cache d'une semaine. L'API peut contenir des méthodes non traduites, obsolètes ou non renseignées. Aucun déblocage n'est déduit d'un nom non reconnu. Le catalogue ne modifie jamais les possessions officielles.
- **Hauts faits** : affichage du flux public Lodestone du personnage, recherche et liens individuels. La collecte parcourt au plus 15 pages par profil; un flux incomplet ou inaccessible ne devient jamais un total nul. La quantité indiquée correspond aux hauts faits relevés dans le flux, pas nécessairement à la totalité des hauts faits du jeu. Les hauts faits privés ne sont pas affichés.
- **Statistiques** : niveau le plus élevé relevé, métiers relevés par type (combat, artisanat, récolte), métiers au niveau 100, montures, mascottes, hauts faits relevés, iLvl officiel actif.
- **Historique graphique** : échantillon observé par jour UTC, à partir de la première collecte v6.6, jusqu'à 180 dates conservées et 15 observations visibles par graphique. Aucune ancienne progression estimée; une valeur absente est masquée. L'iLvl correspond à la classe active au moment du relevé, pas à une classe constante. L'historique public ne doit pas contenir des données d'une catégorie devenue explicitement privée lors des prochaines collectes; les anciennes versions Git restent néanmoins accessibles si le dépôt est public.
- **Équipement** : l'historique déjà collecté est conservé (jusqu'à 20 relevés par classe). Une fiche par relevé montre la moyenne des niveaux d'objet relevés et les différences de pièces par rapport au relevé précédent, si disponible. L'iLvl officiel est une valeur distincte.
- **Design** : palette et navigation existantes conservées, cartes d'objets enrichies, navigation des nouvelles pages, animations légères et respect de la préférence de réduction des animations.

Les nouvelles données officielles et le catalogue s'ajoutent aux fichiers publics générés par le workflow existant. Les données privées et manuelles restent dans Firebase, sans nouveau champ ni changement des règles. Le catalogue est chargé séparément afin qu'une panne chez FFXIV Collect n'empêche pas l'affichage des profils. La collecte des hauts faits est également indépendante de celle des classes, équipements et collections.

### Sources et validation

- Lodestone officiel : https://fr.finalfantasyxiv.com/lodestone/
- FFXIV Collect (source communautaire du catalogue, images et méthodes) : https://ffxivcollect.com/
- Documentation de l'API : https://ffxivcollect.com/api/docs

Validation locale : 20 tests Python réussis (anciens tests inclus), tests JavaScript de l'interface réussis, tests du Worker 6.4 inchangé réussis, contrôles HTML des identifiants et des pages de navigation réussis. Les tests utilisent des simulations de données et de connexion; aucun fichier de production n'a été modifié. L'API et les sélecteurs de hauts faits n'ont pas pu être vérifiés en direct dans cet environnement. Le navigateur local n'était pas exécutable, donc la vérification visuelle sur ordinateur et téléphone reste à réaliser lors du déploiement. La première exécution GitHub Actions est indispensable pour confirmer que le Lodestone et le catalogue renvoient les champs attendus.
