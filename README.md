# Éorzéa — Journal de l’aventurier (version 6.1 — connexion Google)

Tableau de bord non officiel de Final Fantasy XIV pour trois joueurs. Application statique (GitHub Pages), synchronisation publique Lodestone avec GitHub Actions et suivi privé avec Firebase Authentication + Cloud Firestore.

## Audit du dépôt avant modification

- Copie issue de la branche `main`, commit `a875bd0c2373c25bb535a7823dd4455eed44dd06`.
- La racine était déjà en version 5.0 et lisait `character.json`. Le dossier `ff14-v4/` (v4.0) ajoutait une première synchronisation que la v5 englobait déjà ; `index (1).html` (v3.0) était antérieur. Aucun élément utile exclusif identifié. Ces anciens fichiers ne sont pas supprimés.
- Le workflow réel était déjà valide (`23 */6 * * *`) et les dernières exécutions de synchronisation et de déploiement Pages avaient réussi sur `main`. Les réglages privés de Pages n'ont pas été ouverts (session GitHub non connectée).
- Pas de Service Worker ni de `.nojekyll` dans la copie initiale ; la mise à jour ajoute `.nojekyll`.
- Dernière collecte existante (28 décembre 2026) : Nululupa Tatalupa, Sargatanas [Aether], Mage blanc 50, Samouraï 50, Botaniste 40, Menuisier 14. Un enregistrement d'équipement Mage blanc existait ; une ancienne clé vide était erronée.
- Le cahier des charges reçu se terminait au milieu de la section HQ. Cette version couvre les exigences lisibles.

## Organisation des fichiers

- `index.html`, `app.js` : interface statique, 3 profils, tableau de bord, missions, classes, collections, équipement, administration et sauvegarde.
- `config/characters.json` : identifiants Lodestone des trois personnages.
- `data/lodestone/profil1.json`, `profil2.json`, `profil3.json` : données officielles en lecture seule.
- `data/lodestone/index.json` : résumé des collectes.
- `character.json` : copie de compatibilité pour le **profil 1 seulement**.
- `sync.py` et `.github/workflows/sync.yml` : collecte isolée des trois profils, toutes les six heures à la minute 23.
- `config/firebase.json` : paramètres publics de l'application web Firebase (aucun mot de passe ni clé privée).
- `firestore.rules` : autorisation par UID, isolation stricte de chaque profil. `firebase.json` pointe vers ces règles pour un éventuel déploiement CLI.
- `tests/` : tests de logique et d'isolation hors réseau.

## Installation recommandée : préparer Firebase avant publication

**Important :** la v6 protège les données personnelles et refuse toute modification avant la configuration Firebase. Le Lodestone peut être consulté sans connexion. L'ancien stockage local n'est ni supprimé ni écrasé. Avant de publier, exporte une copie de tes données depuis l'onglet Sauvegarde de la v5 actuelle.

### 1. Préparer Firebase (une seule fois) — déjà effectué avec Anthony

1. Ouvre [Firebase Console](https://console.firebase.google.com/) avec ton propre compte Google. Crée un projet (par exemple `ff14-dashboard`). Choisis les options adaptées à ton usage et évite d'activer une facturation si tu ne le souhaites pas.
2. Dans les paramètres du projet, ajoute une application **Web**. La configuration publique de ton application a déjà été intégrée dans `config/firebase.json`. Ne mets jamais de mot de passe, clé privée de compte de service, jeton ou compte administrateur dans ce fichier.
3. Dans Authentication > Sign-in method, active **Google**. Dans les paramètres d'Authentication > Authorized domains, vérifie que `uptimal01.github.io` est autorisé.
4. Dans Firestore Database, crée une base en mode production. Dans **Rules**, remplace les règles par le contenu complet de `firestore.rules`, puis publie-les. Ne laisse pas de règle générale permettant les lectures/écritures publiques.
5. Après le déploiement (étape 3), chaque joueur clique une première fois sur **Se connecter avec Google** dans le site. Il apparaît automatiquement dans Authentication > Users. Sans association, son suivi reste verrouillé. Copie les **UID** des comptes que tu reconnais et souhaites autoriser. Tu peux supprimer ou désactiver les comptes non souhaités depuis la console pour la gestion des utilisateurs, mais n’ajoute aucun document membre pour eux.
6. Dans Firestore, crée la collection `members`. Pour chacun des trois joueurs, crée un document dont l'ID est son UID Firebase, avec un champ de type chaîne `profilId` :
   - ton UID → `profil1`
   - UID ami 1 → `profil2`
   - UID ami 2 → `profil3`
   Ne crée pas un document au nom d'un personnage ; l'identité est le UID et non le pseudo. Les associations sont modifiables uniquement via l'administration Firebase ; l'application ne peut pas les modifier.
7. La collection `players` est créée à la première sauvegarde de chaque joueur. Elle contient seulement les données manuelles (pas les statistiques du Lodestone). Chaque compte peut uniquement lire et modifier son document `players/profilX`.

Documentation : [Connexion avec Google](https://firebase.google.com/docs/auth/web/google-signin) · [Règles Firestore](https://firebase.google.com/docs/firestore/security/rules-conditions) · [SDK web sans bundler](https://firebase.google.com/docs/web/alt-setup).

### 2. Renseigner les personnages

Ouvre `config/characters.json` et conserve l'ID de Nululupa ; remplace les chaînes vides par les identifiants numériques du Lodestone de tes deux amis lorsqu'ils te les donnent. Un ID vide est normal et n'occasionne aucune requête.
Exemple, à ne pas copier avec de faux identifiants :
```json
{
  "profil1": {"lodestoneId": "63154780"},
  "profil2": {"lodestoneId": ""},
  "profil3": {"lodestoneId": ""}
}
```
Sur une fiche Lodestone, l'identifiant apparaît dans l'URL `/lodestone/character/NUMERO/`.

### 3. Déployer dans le dépôt existant

1. **Ne supprime aucun fichier.** Fais une sauvegarde ou crée une branche de travail. Avec GitHub Desktop, clone/ouvre `Uptimal01/ff14-dashboard`, puis sélectionne une nouvelle branche (ex. `v6-multiprofils`).
2. Décompresse le paquet de mise à jour et copie son contenu **dans la racine du clone**, en regroupant les dossiers et remplaçant les fichiers de même nom. Vérifie que `.github/workflows/sync.yml` et `.nojekyll` sont bien copiés ; ne crée pas un sous-dossier supplémentaire. Les anciens dossiers et fichiers `ff14-v4/` et `index (1).html` doivent rester intacts.
3. Les paramètres Firebase sont déjà renseignés. Ajoute les ID Lodestone connus. Fais un commit et pousse la branche. Vérifie les différences, puis fusionne dans `main` lorsque prêt.
4. Dans Settings > Pages, vérifie le réglage de déploiement existant (si la source est « Deploy from a branch », conserve `main` et `/ (root)`). Ne change pas de source s'il n'y a pas de nécessité.
5. Dans Actions > Synchroniser Lodestone, utilise Run workflow sur main. Vérifie les trois fichiers `data/lodestone/profilX.json` et le statut de Pages. GitHub Actions s'exécute environ toutes les six heures : l'heure exacte de lancement n'est pas garantie.
6. Ouvre [le site](https://uptimal01.github.io/ff14-dashboard/). « Actualiser les données » recharge les dernières données publiées, mais ne déclenche pas le workflow GitHub.

### 4. Vérifier les comptes et récupérer tes données

- Sans connexion : les utilisateurs voient les 3 personnages et stats publiques, mais aucune donnée Firestore privée, aucun bouton d'édition actif.
- Connecte-toi avec Google dans l'onglet **Administration**. Au premier accès tu verras « pas encore associé à un profil ». Crée ton document `members/{UID}` depuis la console Firebase, comme décrit à l’étape 1. La connexion vérifie l’association automatiquement lorsque Firestore confirme la modification. Tu dois ensuite arriver sur ton profil. Modifie le pseudo, une mission, les gils, un objectif ou une note ; actualise le site, puis vérifie que la donnée existe toujours.
- Sélectionne le profil d'un ami : tu dois pouvoir consulter son Lodestone, jamais sa sauvegarde manuelle ni son admin. Réessaie avec les deux autres comptes.
- Dans `Sauvegarde` du profil 1 connecté, sélectionne **Exporter l’ancienne sauvegarde** pour conserver l'original, puis **Importer vers le profil 1** si tu veux migrer l'ancienne sauvegarde locale. L'import demande confirmation, ne modifie que les données manuelles, et ne détruit pas l'ancien stockage. Les niveaux manuels historiques deviennent des notes de niveau lorsque le Lodestone n'a pas de donnée officielle ; les anciens champs d'équipement Mage blanc deviennent des notes complémentaires.
- Les heures de collecte sont affichées dans le fuseau du navigateur. Les routines sont réinitialisées à 15 h UTC et le mardi à 8 h UTC, même lorsqu'une personne consulte le site dans un autre fuseau. Les compteurs et le suivi manuel sont enregistrés dans le cloud.
- Une fois la v6 validée, tu pourras décider de déplacer ou supprimer les anciennes variantes, mais elles n'ont volontairement pas été supprimées ici.

## Tests et limites

Lancement des tests (depuis la racine) :
```sh
python -m unittest discover -s tests -v
node tests/test_frontend.cjs
node --check app.js
```

Les tests locaux couvrent le cache par identifiant, les profils non configurés, l'isolation entre profils, le nettoyage HQ et l'historique, le verrouillage logique de l'interface, la migration et les périodes de reset. Les tests frontend emploient un DOM simulé, **pas** un navigateur réel. Le Chromium local était absent et l'installation des dépendances Python réseau indisponible dans l'environnement de préparation. Le parseur Lodestone réel et la connexion Firebase doivent donc être vérifiés lors du premier lancement GitHub Actions et dans les trois comptes ; les champs facultatifs non identifiés sont `null` ou marqués `unknown`, jamais inventés.

Les données publiques du Lodestone sont celles que le personnage expose. Une section non détectée peut être privée ou avoir une structure différente ; un statut inconnu ne signifie pas « privé ». L'équipement dépend du métier actif et l'historique ne s'enrichit que quand les pièces sont collectées avec succès. En cas d'erreur d'un personnage, la dernière collecte du même ID est conservée et datée ; un changement d'ID ne réutilise jamais le cache d'un autre personnage.

Le suivi manuel est privé par choix de sécurité. Les amis ne voient pas les objectifs, la note personnelle, les monnaies ou les routines des autres joueurs. Les mises à jour de champs distincts sont fusionnées ; si un même compte modifie la même liste depuis deux appareils simultanément, la dernière écriture reçue l'emporte.

Ce paquet n’a pas été publié dans GitHub. Il contient la configuration publique de ton projet Firebase, mais pas de secret, et les ID Lodestone des deux amis restent à fournir.
