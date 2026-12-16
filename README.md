# Agend'AI

Extension Chrome locale et légère de gestion d'agenda et d'événements avec calendrier interactif, groupes colorés glissables/fermables, récurrence annuelle, notes détaillées et sauvegarde/importation JSON.

## Fonctionnalités principales

- **Ajout rapide local (sans clé API)** : Création et mise à jour d'événements depuis un texte naturel (dates numériques ou avec mois en français, heure optionnelle, récurrence et notes).
- **Navigation directe vers la date** : Cliquer sur n'importe quel événement déplace automatiquement le calendrier vers le mois, l'année et le jour correspondants et met l'événement en surbrillance.
- **Calendrier interactif** : Navigation par mois (`▲` / `▼`), par année (`⏮` / `⏭`), retour rapide à aujourd'hui (`Aujourd'hui`) et filtrage par jour sélectionné.
- **Groupes personnalisés façon onglets** : Création de groupes avec couleur personnalisée, réorganisation par glisser-déposer (*drag & drop*) et fermeture rapide via `×` (persistance dans `chrome.storage.local`).
- **Tri chronologique** : Affichage des événements triés de la date/heure la plus proche vers la plus lointaine.
- **Récurrence annuelle & notes** : Répétition annuelle (`♾️ Chaque année`) et ajout/modification de notes (`📝`) sur chaque événement.
- **Export / Import JSON** : Sauvegarde complète et restauration des groupes et événements actifs.

## Installation (Mode développeur Chrome)

1. Télécharge ou clone ce dépôt sur ta machine.
2. Ouvre Chrome et accède à `chrome://extensions`.
3. Active le **Mode développeur** (*Developer mode*) en haut à droite.
4. Clique sur **Charger l'extension non empaquetée** (*Load unpacked*) et sélectionne le dossier du projet.
5. Épingle **Agend'AI** dans la barre d'outils pour y accéder rapidement.

## Structure du projet

```text
.
├── manifest.json
├── popup.html
├── popup.js
├── icon.png
<<<<<<< HEAD
└── README.md
=======
└── README.md
>>>>>>> 35076f3 (Initial commit: Agend'AI extension)
