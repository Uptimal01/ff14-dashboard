# Mise à jour 6.2 — Routines personnalisables et minuteurs

Cette mise à jour s'applique à la version 6.1 avec Google et Firestore déjà installée. Elle ne contient ni identifiants Lodestone, ni données de personnages, ni configuration Firebase, ni workflow GitHub Actions. Elle ne modifie pas les associations de comptes.

## Installation dans l'ordre

1. Par précaution, dans le site actuel, chaque joueur peut exporter son suivi depuis **Sauvegarde**.
2. Dans Firebase, ouvrir **Cloud Firestore → Règles**. Copier le contenu intégral de `firestore.rules` de ce dossier, le coller dans l'éditeur des règles existantes, puis publier. Vérifier que la publication réussit. Les règles restent compatibles avec les anciennes données et ne donnent accès qu'au propriétaire du profil associé.
3. Sur GitHub, créer une branche `v6-2-routines` à partir de `main` (la version actuelle). Dans la racine de cette branche, utiliser **Add file → Upload files** et déposer `index.html`, `app.js` et `firestore.rules` (remplacer les trois fichiers correspondants). Le dossier `tests/` peut également être mis à jour, si souhaité. Ne pas déposer de vieux fichiers de configuration ou de données.
4. Valider le commit. Créer une Pull Request de `v6-2-routines` vers `main`, puis fusionner quand GitHub confirme qu'il n'y a pas de conflit. Si un conflit apparaît, ne pas écraser les données Lodestone.
5. Attendre le déploiement GitHub Pages, actualiser le site (Ctrl+F5), vérifier la mention **Version 6.2** au pied de page. Se reconnecter avec Google si nécessaire.

## Comment utiliser les nouveautés

- Dans **Missions**, cliquer **Personnaliser** dans la routine quotidienne ou hebdomadaire. Ou aller à **Administration → Personnaliser mes routines**.
- Choisir la liste, écrire le nom, une catégorie (facultative), des détails (facultatifs), et une durée de minuteur en minutes (0 = sans minuteur). Cliquer Ajouter la tâche.
- Modifier, supprimer ou réordonner les tâches à l'aide des boutons. Jusqu'à 50 activités par liste. Les cases cochées suivent leur tâche même après un changement d'ordre.
- Les cases se réinitialisent aux heures habituelles (15 h UTC quotidiennement, mardi 8 h UTC pour la semaine). Les définitions demeurent enregistrées.
- La tâche existante **Expéditions de servants** propose par défaut 60 minutes à titre d'exemple modifiable, pas comme durée de jeu imposée. Indiquer la vraie durée de l'expédition affichée en jeu. Choisir Démarrer. Le compte à rebours montre le temps restant et l'état Terminé ! quand il atteint zéro. Il peut être relancé ou effacé.
- Pour plusieurs servants, ajouter une tâche par servant, avec une durée adaptée. Chaque minuteur est indépendant. Il continue à partir de l'heure de fin enregistrée, même si le site est fermé ou si les cases sont réinitialisées. Il faut que l'enregistrement cloud ait été confirmé. Le site n'interroge pas le jeu pour démarrer/détecter l'expédition automatiquement et n'émet pas de notification système lorsque le navigateur est fermé.
- Les minuteurs et tâches sont propres à chaque compte autorisé. Ils suivent le profil sur d'autres appareils après confirmation cloud.
- Un retour à la liste d'origine demande confirmation et efface les personnalisations, cases et minuteurs de cette liste seule. La réinitialisation des cases ordinaires n'efface pas les minuteurs.

## Vérification après mise en ligne

1. Profil 1 : vérifier les anciennes cases et tâches, puis ajouter par exemple « Servant 2 » avec un minuteur d'une minute.
2. Démarrer le minuteur, actualiser la page après quelques secondes, vérifier qu'il reprend avec le temps restant. Attendre et vérifier « Terminé ! ».
3. Cocher une tâche personnalisée et déplacer celle-ci : la case doit rester cochée. Modifier ensuite le nom, puis supprimer la tâche de test.
4. Effectuer la même vérification sur le profil 2. Un compte associé au profil 1 ne doit pas pouvoir voir les tâches privées ou modifier le profil 2.
5. Si l'enregistrement est refusé, vérifier que les règles 6.2 ont bien été publiées. Ne pas ouvrir les droits à tout le monde.

Tests de logique JavaScript : `node tests/test_frontend.cjs`. Les tests simulés couvrent migration des listes, ajout, édition, suppression, réorganisation, comptes à rebours, changement de période et isolation. La publication des règles et les écritures sur le vrai Firebase restent à vérifier après installation. Les tests locaux ne sont pas une validation par l'émulateur Firestore.
