# Éorzéa — Journal de l’aventurier 6.5
## Collections officielles et comparaison entre amis

Cette mise à jour s'applique à la version 6.4 déjà installée. Elle conserve les comptes Google, les autorisations Firebase, les données manuelles Firestore, les routines, les minuteurs, les guides et la configuration Lodestone/Cloudflare actuels.

### Installation

1. Dans GitHub, crée une branche `v6-5-collections` à partir de `main`.
2. Décompresse le ZIP, puis charge son **contenu** (pas le dossier parent ni le ZIP) sur cette branche, en conservant le dossier `tests`.
3. Les seuls fichiers à ajouter/remplacer sont :
   - `app.js`
   - `index.html`
   - `sync.py`
   - `tests/test_frontend.cjs`
   - `tests/test_sync.py`
   - `README-v6.5.md`
4. Valide le commit, crée la pull request vers `main` et fusionne-la si GitHub indique qu'il n'y a pas de conflit.
5. **Après la fusion**, lance une première collecte depuis GitHub : Actions → Synchroniser Lodestone → Run workflow → branche main → Run workflow. Attends le crochet vert. Tu peux également utiliser le bouton du site si ta synchronisation manuelle 6.4 fonctionne déjà.
6. Attends le déploiement GitHub Pages, puis rafraîchis le site avec Ctrl+F5. Clique sur « Actualiser l'affichage » pour récupérer les nouveaux fichiers publics.

Ne remplace pas `config/characters.json`, `config/firebase.json`, `config/lodestone-sync.json`, `firestore.rules`, `.github/workflows/sync.yml`, le Worker, `character.json` ni `data/lodestone/`. Ces fichiers ne sont volontairement pas inclus. Il n'y a pas de nouvelle règle Firestore à publier, ni de secret à créer. Ne partage jamais le jeton GitHub.

### Fonctionnalités

- Les montures et mascottes débloquées sont collectées sur les pages publiques officielles du Lodestone de chaque personnage configuré.
- Le tableau de bord indique leurs totaux. Les onglets Montures et Mascottes présentent les listes officielles, une recherche par nom et un accès à la page officielle.
- Choisis un autre personnage pour voir le nombre d'objets en commun, propres au premier ou propres au second. Filtre les listes par catégorie de comparaison.
- Les listes manuelles de la version 6.4 sont conservées séparément. Les données officielles ne sont pas modifiables sur le site.
- Les noms sont récupérés en français ; les comparaisons reposent sur les mêmes identifiants Lodestone, et non sur les noms. Pour limiter les requêtes au site officiel, un cache local aux fichiers publics est utilisé et au maximum 48 nouveaux noms sont recherchés à chaque exécution globale. Les identifiants et totaux vérifiés peuvent apparaître avant tous les noms, lesquels se complètent aux collectes suivantes.
- La collecte automatique existante toutes les six heures est conservée ; le bouton 6.4 lance la même procédure. Les délais dépendent du Lodestone, de GitHub Actions et de GitHub Pages. Ce n'est pas une connexion en direct au jeu.
- Une collection privée, inaccessible ou incomplète n'est pas interprétée comme une collection vide ; une comparaison exige deux listes d'identifiants complètes. Si une liste devient privée ou indisponible, la nouvelle collecte ne republie pas son ancienne liste. Cependant, les versions historiques des fichiers déjà enregistrés dans un dépôt public restent accessibles. Ne rends publiques que les collections dont tu acceptes la diffusion.

### Vérifications

Les deux personnages actuellement configurés ont été testés sur leurs pages publiques :
- Nululupa Tatalupa : 3 montures, 9 mascottes.
- Isolde Montclair : 2 montures, 2 mascottes.

Les 12 identifiants distincts ont pu être résolus avec leurs noms. Ces nombres sont ceux relevés au moment du test et peuvent changer en jeu. Aucun résultat de collecte ni copie de page téléchargée n'est inclus dans ce ZIP.

Tests automatisés Python (collecte, cache et erreurs) et JavaScript (comparaison, recherche, sécurité des profils et anciennes fonctions) réussis.

La configuration d'URL de synchronisation 6.4 a été constatée publiée, mais le déclenchement authentifié via le Worker doit encore être confirmé depuis le compte du joueur.
