# La Terre à bois — Chez les Marchand

App web hors ligne (iPhone / iPad) pour la terre à bois : lignes de lots du cadastre, boussole « trouver la ligne », zones d'essences, points et lignes.
Séparée de l'app du Domaine du Doré Noir. Utilisateurs : Kevin, son chum et son frère.

**Adresse prévue :** https://connex-app.github.io/terre-a-bois/ (dépôt `CONNEX-APP/terre-a-bois`, GitHub Pages)

## Fonctions
- Lots du cadastre rénové chargés automatiquement autour de la zone (service « Cadastre allégé » du gouvernement), numéros de lots et coins.
- Mode proprio (appui long sur le logo + NIP) : choisir nos lots, ajouter points, zones d'essences, lignes (en touchant la carte ou en marchant), repères d'arpentage.
- LIGNE : distance et flèche vers la ligne la plus proche, dedans/dehors de la terre, cap de la ligne, prochain coin, précision GPS avec moyenne quand on reste immobile, mode « suivre la ligne » avec dérive gauche/droite.
- Recalage : un repère d'arpentage trouvé près d'un coin du cadastre décale les lignes pour coller au terrain.
- Hors ligne : MENU → Télécharger (satellite du Québec jusqu'au zoom 18 + fond de carte + cadastre).

## Données
- `data/zone.json` : contour approximatif de la zone (tracé jaune).
- `data/terre.json` : données partagées (lots choisis, points, lignes, zones). Remplacer par l'export du MENU, ou brancher le serveur Apps Script (`google-apps-script/Code.gs`) pour une synchro automatique entre les trois téléphones.
- `data/cadastre.geojson` : copie de secours du cadastre (MENU → Exporter le cadastre).

⚠️ Le plan du cadastre illustre les limites, il ne les détermine pas. Seul un bornage par un arpenteur-géomètre les fixe.

Imagerie et cadastre © Gouvernement du Québec. Fond de carte © OpenFreeMap, © OpenMapTiles, © contributeurs OpenStreetMap. MapLibre GL JS (licence BSD).
