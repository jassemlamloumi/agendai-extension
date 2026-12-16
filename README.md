# Agend'AI

**Agend'AI** est une extension de navigateur intelligente (Manifest V3) conçue pour centraliser et organiser facilement les **matchs** et les **examens**, avec une interface sombre inspirée de Windows 11, des alertes automatiques et une assistance IA.

Créé par **Jassem Lamloumi**.

---

## Fonctionnalités principales

- **Ajout et mise à jour intelligents (IA + fallback local) :** Ajoutez un match ou un examen en langage naturel, ou signalez un report / changement d'horaire.
- **Calendrier mensuel interactif (Dark Mode) :** Visualisation rapide du mois en cours, du jour actuel, des jours avec matchs (vert) ou examens (orange), et filtrage par date.
- **Filtres et recherche instantanée :** Filtrez par *Tous*, *⚽ Matchs* ou *📘 Examens*, et recherchez un événement par mot-clé.
- **Compte à rebours et alertes :** Suivi du temps restant avant chaque événement, badge sur l'icône de l'extension et notifications configurables (`15m`, `30m`, `60m`).
- **Sauvegarde JSON :** Exportez et importez vos événements à tout moment au format `.json`.

---

## Installation rapide (Mode développeur)

1. Téléchargez l'archive **`Agend'AI.zip`** depuis ce dépôt (ou depuis la section **Releases**) et extrayez-la dans un dossier dédié.
2. Ouvrez votre navigateur basé sur Chromium (Chrome, Edge, Brave, etc.) et accédez à `chrome://extensions`.
3. Activez le **Mode développeur** en haut à droite.
4. Cliquez sur **Charger l'extension non empaquetée** et sélectionnez le dossier extrait contenant `manifest.json`.
5. Épinglez **Agend'AI** dans la barre d'outils pour y accéder en un clic.

---

## Structure du projet

- `manifest.json` : Configuration Manifest V3, permissions et métadonnées de l'extension.
- `background.js` : Service worker gérant les alarmes, les notifications et le badge.
- `popup.html` : Interface utilisateur en thème sombre.
- `popup.js` : Logique du calendrier, filtres, import/export JSON et analyse IA.
- `icon.png` : Icône de l'extension.

---

## Auteur

Développé par **Jassem Lamloumi**.
