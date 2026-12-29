# Éorzéa — Journal de l'aventurier 6.8
## Correctif du niveau d'objet moyen (iLvl)

Cette mise à jour s'applique à la version **6.7 déjà installée**. Elle ne remplace aucune configuration Firebase, règle de sécurité, donnée publique existante, workflow, catalogue, guide, identifiant Lodestone ou Worker. Elle ne réinitialise pas le suivi manuel.

### Installation

1. Créer une branche `v6-8-ilvl` depuis `main` (version 6.7).
2. Extraire le ZIP puis importer les six fichiers dans cette branche, en conservant le dossier `tests`. Ne supprimer aucun fichier déjà présent.
3. Ouvrir une pull request vers `main`, vérifier les fichiers modifiés et attendre les vérifications éventuelles. Fusionner en l'absence de conflits ou d'échecs.
4. Actions → Synchroniser Lodestone → Run workflow → branche **main** → Run workflow. Attendre le crochet vert.
5. Sur le site, Ctrl+F5 puis Actualiser l'affichage. Ouvrir Équipement.

### Fonctionnement

- Le niveau d'objet officiel publié par le Lodestone, s'il existe, est toujours prioritaire et n'est jamais remplacé par un calcul. Un iLvl officiel absent reste indiqué comme inconnu.
- La précédente moyenne naïve (sommer toutes les pièces et diviser par leur nombre) est supprimée de l'équipement, de l'historique correspondant et des statistiques. La nouvelle estimation utilise les 12 emplacements d'équipement : le cristal de job et l'ancienne ceinture sont exclus, l'arme à deux mains compte deux fois si aucune arme secondaire n'est équipée. Les valeurs calculées sont arrondies à l'entier inférieur. Un emplacement non identifié, manquant ou une pièce sans iLvl rend le calcul indisponible plutôt que d'assimiler une donnée absente à zéro. Par prudence, certains équipements incomplets ne pourront pas être calculés.
- Les objets dont l'iLvl varie avec le niveau ou le job sont détectés depuis les infobulles, ainsi que les noms connus de certaines boucles d'oreilles dans les anciennes données. La valeur nominale reste affichée sur la pièce (ex. 690 pour Halone), explicitement distinguée de sa valeur effective. Aucune courbe de conversion non vérifiée n'est inventée.
- **Équipement → sélectionner un job → iLvl relevé en jeu** : le propriétaire connecté peut enregistrer la valeur exacte affichée dans le jeu. Elle est datée, visible dans Équipement et dans Statistiques lorsque ce job est actif, et n'écrase jamais l'iLvl officiel. Si les pièces ou le niveau relevé changent, le site demande de revérifier l'observation. La valeur est conservée dans le navigateur, isolée par compte, profil, personnage et job; elle ne se synchronise pas dans Firebase, n'est pas partagée avec les amis et n'est pas incluse dans la sauvegarde cloud. Elle peut être effacée à tout moment. Aucun iLvl personnel n'est prérempli dans ce ZIP.
- L'historique des statistiques continue de montrer uniquement l'iLvl officiel, lorsqu'il est publié. Il n'est pas reconstruit à partir des valeurs manuelles.

### Vérifications

- 26 tests Python et suite frontend JavaScript (données simulées), plus la suite du Worker précédent : réussite.
- Le relevé fourni pour l'équipement du botaniste donne 12, conforme à la capture du jeu.
- La boucle d'oreille de Halone est détectée avec son iLvl nominal de 690; le calcul incorrect ne peut plus produire 128 à partir de ces pièces. Le vrai iLvl de mage blanc observé en jeu est 87 : il peut être saisi dans le formulaire. La capture n'établit pas le niveau d'objet effectif exact de la boucle d'oreille adaptative pour tous les niveaux, donc aucune conversion automatique n'est affirmée.
- Les fonctionnalités 6.7 et antérieures sont couvertes par les tests de régression existants. Le correctif n'a pas encore été installé ni testé visuellement sur le site en production.

Références : https://fr.finalfantasyxiv.com/lodestone/playguide/db/ ; https://ffxiv.consolegameswiki.com/wiki/Item_Level ; description de l'objet visible sur la capture transmise.

### Retour arrière

En cas de difficulté, annuler le commit de fusion de la version 6.8 pour revenir au code 6.7. Ne pas restaurer les données Firestore manuellement. Les données de saisie iLvl locales sont indépendantes du suivi existant.
