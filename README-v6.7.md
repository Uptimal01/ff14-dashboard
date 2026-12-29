# Éorzéa — Journal de l'aventurier 6.7
## Hauts faits détaillés et comparaison

Cette mise à jour est cumulative et s'applique à la **version 6.6 déjà installée et vérifiée**. Elle ne remplace aucune configuration, donnée publique existante, règle Firestore, identifiant de personnage, guide, workflow ou Worker. Les routines, minuteurs, sauvegardes, comptes Google, collections de montures/mascottes et statistiques précédentes restent inchangés.

### Installer prudemment

1. Crée une branche `v6-7-hauts-faits` depuis `main` (actuellement v6.6).
2. Décompresse le ZIP et importe les six fichiers, avec le dossier `tests`, dans cette branche. Ne supprime aucun fichier existant.
3. Crée une pull request vers `main`. Vérifie les six fichiers modifiés, les conflits et les vérifications.
4. Fusionne seulement si aucun conflit ou échec ne reste.
5. Actions → Synchroniser Lodestone → Run workflow → branche **main** → Run workflow. Attends le crochet vert.
6. Fais Ctrl+F5 sur le site et clique sur Actualiser l'affichage. Ouvre Hauts faits puis Statistiques.

### Nouveautés

- Le total de hauts faits annoncé par le Lodestone et les points officiels sont lus directement à partir de ses compteurs. Le nombre de lignes effectivement vérifiées est indiqué séparément si le flux est incomplet.
- Titres nettoyés, catégories officielles et dates d'obtention. Les dates sont décodées à partir des timestamps du Lodestone (sans exécuter ses scripts) et présentées dans le fuseau horaire de ton navigateur. Si une date n'est pas disponible, aucune n'est inventée.
- Recherche par nom/catégorie, filtre par catégorie, tri et pagination par 50.
- Comparaison avec les amis configurés par identifiant de haut fait : commun, exclusif à l'un ou à l'autre. Les dates de chacun et les points officiels sont affichés si disponibles. La comparaison exhaustive est désactivée si une liste est privée, indisponible ou incomplète. Au plus 15 pages sont lues par profil comme en 6.6; une collection très importante peut rester partielle.
- Les statistiques incluent les points de hauts faits et leur courbe commence avec la première collecte 6.7. Tous les anciens échantillons de la 6.6 sont conservés. Aucun ancien nombre de points n'est reconstruit.
- Si l'iLvl officiel n'est pas fourni, les statistiques peuvent montrer la moyenne des pièces relevées pour la classe active, clairement étiquetée **non officielle**; un iLvl officiel absent reste affiché comme inconnu.
- Si un profil rend ses hauts faits privés, ses nouveaux fichiers ne republient pas ces hauts faits ou ces points. Les valeurs de points dans l'historique courant sont également retirées dès que la confidentialité est détectée. Les commits historiques d'un dépôt public restent néanmoins accessibles.

Les données 6.6 existantes restent lisibles avant la première collecte 6.7 (les nouveaux champs peuvent apparaître comme inconnus). La comparaison n'écrit dans aucun profil Firebase.

### Validation

Le lecteur a été testé sur la première page Lodestone transmise par l'utilisateur, qui contenait 50 entrées sur 67 annoncées et 495 points, avec reconnaissance des 50 dates et catégories ainsi que de la pagination. Le fichier fourni n'est pas inclus dans le ZIP. Les deux pages complètes ont déjà été collectées par la version 6.6 en production. La nouvelle version n'a pas encore été déployée ni testée visuellement en production.

25 tests Python, suites JavaScript du frontend et du Worker existant, et contrôles des identifiants HTML réussis localement. Les tests des listes partielles et privées, de la comparaison, de la confidentialité des points et de l'historique sont inclus.

### Retour arrière

Si une difficulté apparaît après la fusion, reviens au code 6.6 avec un revert du commit de fusion. Ne restaure pas les données Firestore manuellement. La branche et le ZIP 6.6 restent disponibles pour revenir à l'ancienne interface.
