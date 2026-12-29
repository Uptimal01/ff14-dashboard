# Éorzéa — Version 6.4 : partage et synchronisation à la demande

Mise à jour de la version 6.3. Aucun changement aux identifiants de personnage, aux comptes autorisés, à la synchronisation programmée, aux fichiers Lodestone, ni aux guides. Le partage et le bouton de synchronisation sont deux fonctions indépendantes.

## 1 — Installer le partage (Firebase + GitHub)

1. Dans ton site actuel 6.3, ouvre Sauvegarde et exporte ton suivi personnel. Invite tes amis à faire de même si désiré.
2. Dans Firebase, projet `ff14-dashboard`, ouvre Cloud Firestore → Règles. Remplace toutes les règles par le contenu du fichier `firestore.rules` fourni. Publie. Ne crée pas de collection manuellement et ne supprime ni `players`, ni `members`. Les anciens documents restent compatibles tant que le partage n'est pas activé.
3. Vérifie que la PR 6.3 a été fusionnée dans `main`. Crée une branche `v6-4-partage-sync` à partir de `main`.
4. Dans cette branche, depuis la racine du dépôt, charge **le contenu du ZIP**, en conservant les sous-dossiers. Il contient uniquement les fichiers suivants :
   - `index.html`
   - `app.js`
   - `firestore.rules`
   - `README-v6.4.md`
   - `config/lodestone-sync.json` (nouveau, aucun secret)
   - `cloudflare/worker.mjs` (nouveau, code serveur, aucun secret)
   - `tests/test_frontend.cjs`
   - `tests/test_worker.mjs`
5. Ne remplace pas `config/characters.json`, `config/firebase.json`, `character.json`, `data/lodestone/`, `sync.py`, `guides.js` ou `.github/workflows/sync.yml`. Ils ne sont pas dans ce ZIP.
6. Crée la pull request vers `main`, vérifie les 8 fichiers, fusionne et attends le déploiement GitHub Pages. Fais Ctrl+F5 sur le site. Vérifie le pied de page « Version 6.4 ».

## 2 — Activer le partage avec tes amis

Connecte-toi avec Google, sélectionne **ton propre profil**. Administration → Partage entre amis → Partager mon suivi → confirme.

Chaque joueur doit activer son propre partage, une seule fois. En cliquant ensuite sur un autre personnage en haut, tu verras ses données partagées en lecture seule : gils, poétiques, objectifs, routines et leurs détails, cases cochées, minuteurs, montures, compagnons et niveaux manuels. Aucun bouton de modification sur le suivi partagé. Tu peux désactiver le partage quand tu veux ; cela supprime la projection partagée (ce que quelqu'un avait déjà vu/copier ne peut évidemment pas être effacé de sa mémoire ou de ses sauvegardes).

Les notes personnelles, notes d'équipement, préférences et associations UID/profil ne sont **pas** partagées. Les détails de tâches et les noms d'objectifs personnalisés, par contre, font partie du partage : n'y inscris pas d'informations confidentielles si tu actives cette option.

Le suivi manuel reste inaccessible aux visiteurs et aux comptes Google non associés à un profil. Les données publiques déjà collectées depuis Lodestone restent publiques.

Les données personnelles restent dans `players/{profilId}`. Le partage crée une projection `sharedPlayers/{profilId}`, validée et synchronisée atomiquement avec le document privé. Firestore interdit à un camarade d'écrire dans ces deux documents. La 6.3 ne sait pas mettre à jour la projection : après activation du partage, il faut utiliser la 6.4 (Ctrl+F5 sur tous les appareils). Un onglet ancien peut voir ses modifications refusées, ce qui évite des projections désynchronisées.

## 3 — Installer le bouton Lodestone (un seul clic, Cloudflare Workers Free)

La synchronisation programmée continue comme avant. Le nouveau bouton reste désactivé tant que l'adresse du service n'est pas configurée. Aucun abonnement payant n'est nécessaire pour cette petite utilisation. **Ne passe ni à Blaze ni à Workers Paid.**

### A. GitHub : créer un jeton limité

1. Connecte-toi à GitHub avec ton propre compte Uptimal01.
2. Ouvre https://github.com/settings/personal-access-tokens/new (fine-grained token).
3. Nom : `FF14 Lodestone Sync`. Choisis une expiration (par exemple 90 jours).
4. Resource owner : Uptimal01. Repository access : Only select repositories → choisis uniquement `ff14-dashboard`.
5. Repository permissions → Actions : Read and write. Metadata (Read-only) est normalement ajouté automatiquement. N'accorde pas Contents write, pas d'accès à d'autres dépôts ni aux comptes.
6. Generate token. Copie-le **directement** dans Cloudflare à l'étape B. Ne le colle jamais dans une conversation, un fichier, un screenshot, dans le code GitHub, dans Firebase, ni dans un paramètre d'URL. Si le jeton fuit, révoque-le immédiatement sur GitHub et crée-en un autre. Renouvelle-le avant l'expiration.

### B. Cloudflare : créer le Worker gratuit

1. Inscris-toi/connecte-toi sur https://dash.cloudflare.com/ avec un compte gratuit.
2. Workers & Pages → Create application → Create Worker (ou Start with Hello World). Nom : `ff14-lodestone-sync`. Déploie le modèle JavaScript de base. Utilise l'adresse workers.dev gratuite : pas besoin d'acheter de domaine.
3. Ouvre le Worker → Edit code. Remplace le code par **tout** le contenu de `cloudflare/worker.mjs`. Déploie.
4. Settings → Variables and Secrets → Add → Type **Secret**. Nom exact : `GITHUB_TOKEN`. Valeur : le jeton créé à l'étape A. Enregistre/déploie. La valeur doit être masquée, jamais une variable texte publique. Ne copie pas le jeton dans le fichier .mjs.
5. Copie l'adresse publique de ton Worker telle qu'affichée dans Cloudflare. Elle ressemble à `https://ff14-lodestone-sync.<ton-sous-domaine>.workers.dev`. Ajoute `/sync` à la fin. Aucun secret ne figure dans cette adresse.

### C. Activer le bouton dans GitHub

1. Dans GitHub, branche `main`, ouvre **config/lodestone-sync.json**. Clique sur le crayon.
2. Remplace la chaîne vide par l'adresse publique de ton Worker, par exemple (exemple fictif à remplacer) :
   ```json
   {"endpoint":"https://ff14-lodestone-sync.ton-sous-domaine.workers.dev/sync"}
   ```
3. Valide le commit. Attends GitHub Pages et rafraîchis le site (Ctrl+F5).
4. Connecte-toi avec Google (compte autorisé) → Tableau de bord → **Synchroniser le Lodestone**. Un clic demande à GitHub de lancer le workflow `sync.yml` sur `main` pour tous les personnages configurés. Les amis autorisés peuvent aussi lancer cette collecte, sans compte GitHub.
5. Le site consulte périodiquement les fichiers JSON publics sur la branche main jusqu'à détecter une collecte plus récente (au maximum 10 minutes). Le statut distingue une demande acceptée, une collecte reçue et un échec de collecte. Une demande acceptée ne garantit pas que le Lodestone répond. En cas d'erreur, regarde Actions → Synchroniser Lodestone et les statuts des personnages. Le bouton « Actualiser l'affichage » reste disponible et ne lance pas de collecte.

### Sécurité et coûts

- Le Worker utilise le jeton Firebase temporaire de l'utilisateur pour effectuer une écriture atomique horodatée dans `syncControl/lodestone`. Les règles vérifient que ce compte est associé à l'un des trois profils et limitent globalement les demandes à une toutes les 10 minutes. Pas besoin de créer le document à la main.
- Le Worker ne permet pas de choisir un dépôt ou un workflow ; il appelle uniquement le workflow prévu. Il limite également l'origine du navigateur, mais l'authentification Firebase (pas le CORS seul) protège l'accès. Un compte approuvé pourrait bloquer temporairement le verrou en le mettant à jour lui-même ; il ne peut pas contourner le délai et obtenir le secret.
- Le jeton GitHub reste un secret Cloudflare. Sa permission Actions write permet aussi d'autres opérations Actions sur ce dépôt si le jeton lui-même est compromis ; d'où l'importance de l'expiration, du dépôt unique et de la révocation.
- Plan Workers Free : 100 000 requêtes/jour, limite CPU par invocation. GitHub Actions est gratuit sur les runners standards d'un dépôt public. Firestore reste sur Spark et ses quotas gratuits. Ces limites peuvent évoluer ; ne configure pas de forfait payant pour éviter des frais imprévus.
- Le site ne récupère pas les gils, poétiques ni listes manuelles en direct du jeu. Il affiche le suivi enregistré par chaque joueur. La collecte Lodestone conserve les capacités et limites du script actuel, y compris les restrictions de confidentialité du Lodestone.
- Les fichiers publics sont lus directement depuis la branche principale avec repli sur GitHub Pages afin d'éviter d'attendre un redéploiement : les commits effectués avec GITHUB_TOKEN ne déclenchent pas toujours un build Pages. La propagation/caches GitHub peuvent prendre quelques minutes.
- Si le service devient inutile, vide le champ endpoint, supprime/désactive le Worker et révoque le jeton GitHub. Aucun besoin de supprimer les profils ni la base Firebase.

Sources techniques :
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/configuration/secrets/
- https://firebase.google.com/docs/firestore/security/rules-fields
- https://firebase.google.com/docs/firestore/use-rest-api
- https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event
- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

## Vérifications avant utilisation réelle

`node tests/test_frontend.cjs` : ancien fonctionnement 6.3, règles d'accès simulées, données d'un ami visibles en lecture seule, projection ne contenant pas les notes, arrêt du partage, minuteurs, lancement simulé de la synchronisation.
`node tests/test_worker.mjs` : appels simulés Firestore et GitHub, refus d'origine/méthode/jeton/paramètres incorrects et échec d'autorisation, aucun appel GitHub avant le verrou.
`python -m unittest discover -s tests -v` : tests de synchronisation existants (BeautifulSoup nécessaire au test parseur).

**Les tests locaux simulent Firebase et les API. Aucun déploiement réel n'a été effectué par l'assistant ; les règles n'ont pas été exécutées dans un émulateur.** Il faudra effectuer les validations suivantes avec tes vrais comptes avant de considérer la mise à jour opérationnelle :
1. Avec un compte autorisé, activer le partage et modifier un montant de gils ; le montant doit apparaître dans la collection partagée et être visible depuis un deuxième compte approuvé.
2. Depuis ce deuxième compte, tenter de modifier le profil du premier : l'interface doit bloquer l'édition, et les règles doivent refuser toute écriture directe. Dans le simulateur de règles Firebase, tester GET /players/profil1 et UPDATE /sharedPlayers/profil1 avec l'UID du profil2 : refus ; GET /sharedPlayers/profil1 : autorisé. Sans connexion ou avec un UID non associé : refus de lecture de sharedPlayers. Tester aussi une mise à jour du document privé partagé sans mettre à jour la projection : refus.
3. Désactiver le partage ; le document partagé disparaît et l'ami ne voit plus les données manuelles.
4. Après configuration du Worker, lancer une collecte avec un compte autorisé, vérifier le workflow GitHub, puis vérifier l'affichage actualisé. Avec un compte non autorisé, vérifier que le service refuse. Faire une seconde demande dans les 10 minutes (depuis un autre compte autorisé) : elle doit être refusée.
