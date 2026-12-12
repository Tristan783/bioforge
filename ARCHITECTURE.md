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
| **Calculs (×1 → ×50)** | **Web Worker natif** | Un deuxième fil d'exécution en arrière-plan dédié à la simulation : l'écran et les boutons restent fluides même en avance rapide ×50. |
| **Sauvegarde locale** | **IndexedDB + Export/Import `.bioforge.json`** | Base de données intégrée au navigateur (sauvegarde automatique locale) + fichiers portables pour partager un monde. |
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
├── SPEC.md                    # Vision et spécification fonctionnelle
├── ARCHITECTURE.md            # Ce document (architecture technique)
├── ROADMAP.md                 # Feuille de route détaillée (Steps 0 à 6)
├── package.json               # Scripts et dépendances npm
├── tsconfig.json              # Configuration TypeScript stricte
├── vite.config.ts             # Configuration Vite + Tailwind + Vitest
├── index.html                 # Page HTML racine
└── src/
    ├── main.tsx               # Point d'entrée React
    ├── App.tsx                # Assemblage plein écran : Canvas + HUD + Worker
    ├── index.css              # Styles globaux & thème sombre observatoire
    │
    ├── shared/                # Contrats partagés entre Thread principal et Worker
    │   ├── types.ts           # Types de données (Config, Snapshot, etc.)
    │   └── protocol.ts        # Messages typés échangés (Main <-> Worker)
    │
    ├── engine/                # Moteur de simulation 100 % pur (zéro DOM)
    │   ├── rng.ts             # Générateur pseudo-aléatoire déterministe (Mulberry32)
    │   ├── simulation.ts      # Orchestrateur de la simulation (tick, état, snapshot)
    │   └── simulation.test.ts # Tests unitaires headless du moteur
    │
    ├── worker/                # Exécution en arrière-plan
    │   ├── sim.worker.ts      # Code exécuté dans le Web Worker
    │   └── workerClient.ts    # Client typé côté thread principal
    │
    ├── renderer/              # Moteur de rendu Canvas 2D (indépendant de React)
    │   ├── camera.ts          # Gestion de la caméra (zoom, pan, conversions)
    │   └── canvasRenderer.ts  # Boucle requestAnimationFrame & dessin 2D
    │
    ├── ui/                    # Composants React (interface utilisateur)
    │   └── HudBar.tsx         # Barre flottante Play/Pause/Vitesse/Zoom
    │
    └── storage/               # Persistance locale (Step 6)
        └── README.md          # Documentation du futur module IndexedDB + JSON
```

---

## 4. Comment fonctionnent les vitesses ×1 à ×50 ?

1. La simulation avance par **pas de temps fixes** appelés **ticks** (ex. `60 ticks/seconde` à vitesse `×1`).
2. Quand l'utilisateur choisit `×5`, `×15` ou `×50`, le Web Worker exécute plusieurs ticks d'affilée dans une même tranche de calcul.
3. **Découplage d'affichage** : même si le moteur calcule `3 000 ticks/seconde` en `×50`, le Worker n'envoie un snapshot à l'écran qu'au maximum **~60 fois par seconde** (ou moins en mode headless). Le navigateur ne gaspille donc jamais de temps à dessiner des images invisibles.

---

## 5. Règles d'or pour faire évoluer BioForge proprement

1. **Jamais de `Math.random()` dans `src/engine/`** : toujours utiliser `rng.next()` pour préserver la reproductibilité d'une graine (Seed).
2. **Jamais d'état de simulation dans React** : React affiche les données reçues du Worker et envoie des commandes ; la vérité unique vit dans `src/engine/`.
3. **Terrain mis en cache** : dès le Step 1, le terrain procédural sera dessiné sur un *OffscreenCanvas* (ou canvas mémoire) et copié en une seule opération à chaque frame.
4. **Indexation spatiale** : dès le Step 3 (créatures), on utilisera une grille spatiale uniforme dans `src/engine/` pour que la recherche de nourriture/voisins reste rapide ($O(1)$ en moyenne) au lieu de comparer chaque créature à toutes les autres ($O(N^2)$).
5. **Extensibilité** : les futures fonctionnalités hors v1 (phéromones, maladies, catastrophes climatiques, reproduction sexuée) s'ajouteront comme de nouveaux sous-modules dans `src/engine/` sans casser l'architecture existante.
