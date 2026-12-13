# BioForge — Architecture Technique

Ce document explique simplement **comment est construit BioForge**, pourquoi chaque choix technique a été fait et comment les différents morceaux communiquent entre eux.

Il complète [SPEC.md](./SPEC.md) (la vision fonctionnelle) et [ROADMAP.md](./ROADMAP.md) (le découpage en étapes).

---

## 1. Vue d'ensemble de la stack technique

| Composant | Technologie | Rôle expliqué simplement |
| :--- | :--- | :--- |
| **Langage** | **TypeScript (strict)** | Du JavaScript avec des types vérifiés automatiquement pour éviter les bugs silencieux. |
| **Interface (UI)** | **React 19 + Tailwind CSS** | Permet de construire l'observatoire (boutons de vitesse, inspecteur de créature, graphiques, arbre phylogénétique) proprement et rapidement. |
| **Outil de build** | **Vite** | Serveur de développement ultra-rapide en local et compilateur pour créer une version partageable (web statique). |
| **Rendu 2D** | **Canvas 2D natif (HTML5)** | La "toile de dessin" du navigateur. Pas de dépendance lourde, net au zoom, et terrain pré-rendu en cache pour tenir 60 FPS. |
| **Calculs (×1 → Turbo)** | **Web Worker natif** | Un deuxième fil d'exécution en arrière-plan dédié à la simulation : l'écran et les boutons restent fluides même en avance rapide ×50 ou en mode Turbo headless. |
| **Cerveaux & Génétique** | **Réseau `22 → 12 → 6` (`tanh`)** | Cerveau léger sans allocation par tick + génome continu, crossover sexué, spéciation et phéromones. |
| **Sauvegarde locale** | **IndexedDB + Export/Import `.bioforge.json`** | Base de données intégrée au navigateur (sauvegarde automatique locale) + fichiers portables (format v4) pour partager un monde. |
| **Tests** | **Vitest** | Permet de tester le moteur de simulation directement sans ouvrir de navigateur (notamment le déterminisme RNG). |

---

## 2. Le principe fondamental : découplage strict Moteur / Affichage

Pour pouvoir faire tourner BioForge à **×50**, tester la simulation automatiquement, ou même réécrire le moteur plus tard, **le moteur (`src/engine/`) ne connaît rien du navigateur** :
- Aucun import React, DOM, `window`, `document` ou `Canvas` dans `src/engine/`.
- Tout l'aléatoire passe par notre générateur déterministe (`src/engine/rng.ts`) — jamais `Math.random()` dans le moteur.
- Le moteur tourne à l'intérieur d'un **Web Worker** (`src/worker/sim.worker.ts`) et envoie au thread principal des **snapshots légers** (les données nécessaires pour dessiner la scène et mettre à jour l'interface).

```mermaid
flowchart LR
    subgraph MainThread["Thread Principal (Navigateur)"]
        UI["Interface React (src/ui/)\nContrôles, Inspecteur, Courbes"]
        Cam["Caméra 2D (src/renderer/camera.ts)\nPan, Zoom, Coordonnées"]
        Canvas["Rendu Canvas 2D (src/renderer/)\nTerrain en cache, Plantes, Créatures"]
        Storage["Persistance (src/storage/)\nIndexedDB + JSON"]
    end

    subgraph WorkerThread["Web Worker (Arrière-plan)"]
        Bridge["Pont Worker (src/worker/sim.worker.ts)\nBoucle de ticks & Throttling"]
        Engine["Moteur pur (src/engine/)\nRNG, Terrain, Saisons, Créatures, Cerveaux"]
    end

    UI -->|"Commandes typées (PLAY, PAUSE, SPEED...)"| Bridge
    Cam --> Canvas
    Bridge -->|"Avance de 1..N ticks"| Engine
    Engine -->|"Snapshot léger"| Bridge
    Bridge -->|"État à afficher (max 60 Hz)"| Canvas
    Bridge -->|"Statistiques & État"| UI
    Storage <-->|"Sauvegarde / Chargement"| UI
```

---

## 3. Organisation des dossiers

```text
bioforge/
├── README.md                  # Présentation, guide utilisateur et commandes
├── SPEC.md                    # Vision et spécification fonctionnelle
├── ARCHITECTURE.md            # Ce document (architecture technique v1.0)
├── ROADMAP.md                 # Feuille de route complète (Steps 0 à 10)
├── LICENSE                    # Licence MIT
├── package.json               # Scripts et dépendances npm (v1.0.0)
├── tsconfig.json              # Configuration TypeScript stricte
├── vite.config.ts             # Configuration Vite + Tailwind + Vitest
├── index.html                 # Page HTML racine
├── public/
│   └── favicon.svg            # Icône vectorielle BioForge
└── src/
    ├── main.tsx               # Point d'entrée React
    ├── App.tsx                # Assemblage plein écran : Canvas + HUD + raccourcis + Worker
    ├── index.css              # Styles globaux, scrollbars et thème sombre observatoire
    │
    ├── shared/                # Contrats partagés entre Thread principal et Worker
    │   ├── types.ts           # Types de données (Config, Snapshot, Événements, Save v4)
    │   └── protocol.ts        # Messages typés échangés (Main <-> Worker)
    │
    ├── engine/                # Moteur de simulation 100 % pur (zéro DOM)
    │   ├── rng.ts             # Générateur pseudo-aléatoire déterministe (Mulberry32)
    │   ├── noise.ts           # Bruit procédural 2D / fBm déterministe
    │   ├── terrain.ts         # Génération d'îles, cratères et recalcul dynamique des biomes
    │   ├── biomes.ts          # Courbes de mobilité / coût énergétique par biome (terre & mer)
    │   ├── seasons.ts         # Horloge annuelle, saisons et amplitude thermique
    │   ├── plants.ts          # Flore terrestre et aquatique (5 types)
    │   ├── pheromones.ts      # Grille chimique 2 canaux (piste verte / alarme rouge)
    │   ├── genome.ts          # Génome continu, mutations et crossover
    │   ├── brain.ts           # Réseau neuronal 22 -> 12 -> 6 (tanh) et crossover
    │   ├── species.ts         # Registre phylogénétique et spéciation automatique
    │   ├── spatialGrid.ts     # Grille spatiale O(1) pour requêtes de voisinage
    │   ├── creatures.ts       # Physique, métabolisme, prédation, reproduction hybride
    │   ├── events.ts          # Crises climatiques, marée, tsunamis, météores et aléatoire
    │   ├── history.ts         # Échantillonnage temporel sous-échantillonné (<= 320 pts)
    │   ├── simulation.ts      # Orchestrateur complet (step, serialize, loadState)
    │   └── *.test.ts          # Suites Vitest unitaires & d'intégration déterministe
    │
    ├── worker/                # Exécution en arrière-plan
    │   ├── sim.worker.ts      # Boucle temps réel (×1..×50), mode Turbo et +1 An headless
    │   └── workerClient.ts    # Client typé côté thread principal
    │
    ├── renderer/              # Moteur de rendu Canvas 2D (indépendant de React)
    │   ├── camera.ts          # Caméra 2D (zoom vers curseur, pan, recentrage)
    │   ├── terrainLayer.ts    # Cache offscreen du terrain, relief NW->SE et teintes climatiques
    │   └── canvasRenderer.ts  # Boucle RAF, créatures, phéromones, ondes de choc & tsunamis
    │
    ├── ui/                    # Composants React (interface utilisateur)
    │   ├── HudBar.tsx         # Barre flottante Play/Pause, +1 An, vitesses, stats, SEX % & sonde biome
    │   ├── OverlayMenu.tsx    # Barre supérieure (Observatoire, Mondes, Événements, calques, ?)
    │   ├── WorldCreatorPanel.tsx  # Panneau de génération de monde, évolution & calques terrain
    │   ├── CreatureInspector.tsx  # Inspecteur temps réel & visualisation du réseau de neurones
    │   ├── ObservatoryModal.tsx   # Courbes (avec fenêtre temporelle & marqueurs) + phylogénie
    │   ├── EventsMenu.tsx     # Déclenchement des crises, tsunamis, météores & mode aléatoire
    │   └── WorldsModal.tsx    # Sauvegardes IndexedDB, export/import .bioforge.json & partage
    │
    └── storage/               # Persistance locale et partage
        ├── worldDb.ts         # Stockage IndexedDB (autosave + slots manuels + miniatures)
        ├── validation.ts      # Validation stricte du format bioforge-world v4
        ├── fileIO.ts          # Lecture et téléchargement de fichiers .bioforge.json
        ├── shareUrl.ts        # Encodage/décodage des graines et paramètres dans l'URL
        └── storage.test.ts    # Tests de persistance et déterminisme JSON
```

---

## 4. Comment fonctionnent les vitesses ×1 à ×50 et le mode Turbo ?

1. La simulation avance par **pas de temps fixes** appelés **ticks** (`60 ticks/seconde` à vitesse `×1`, `7 200 ticks = 1 an`).
2. Quand l'utilisateur choisit `×5`, `×15` ou `×50`, le Web Worker exécute plusieurs ticks d'affilée dans une même tranche de calcul, et n'envoie un snapshot à l'écran qu'au maximum ~50–60 fois par seconde.
3. En mode **Turbo** ou lors d'un saut **+1 An**, le moteur passe en mode **headless** (aucun buffer de créatures/plantes/phéromones n'est empaqueté ni dessiné à chaque frame), permettant de parcourir des centaines de générations rapidement.

---

## 5. Règles d'or pour faire évoluer BioForge proprement

1. **Jamais de `Math.random()` dans `src/engine/`** : toujours utiliser `SeededRng` pour préserver le déterminisme strict d'une graine (Seed).
2. **Jamais d'état de simulation dans React** : React affiche les snapshots reçus du Worker et envoie des commandes typées ; la source de vérité vit dans `src/engine/`.
3. **Terrain mis en cache** : le terrain procédural est rendu sur un canvas mémoire (`terrainLayer.ts`) avec ombrage topographique et mis à jour uniquement lors des changements de saison, d'impact météoritique ou de variation climatique/marée.
4. **Indexation spatiale** : les recherches de plantes, carcasses et partenaires utilisent des grilles spatiales uniformes (`SpatialGrid`) en temps constant moyen $O(1)$.
5. **Extensibilité** : les futures extensions post-v1 (mémoire récurrente, pathogènes/maladies, export timelapse) s'ajoutent comme sous-modules purs dans `src/engine/` sans coupler le moteur au DOM.
