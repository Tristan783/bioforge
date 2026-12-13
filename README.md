# BioForge — Terrarium Évolutif 2D

**BioForge** est un simulateur d'évolution artificielle et d'écosystèmes en temps réel, 100 % côté navigateur. À partir d'une graine déterministe, des créatures dotées d'un génome continu et d'un réseau de neurones léger naissent, cherchent leur nourriture, communiquent par phéromones, s'adaptent aux saisons et aux catastrophes climatiques, et se différencient spontanément en nouvelles espèces.

---

## Fonctionnalités principales (v1.0)

- **Monde procédural & biomes dynamiques** :
  - Génération d'îles/archipels déterministes à 9 biomes (*Eau profonde, Eau peu profonde, Plage, Désert, Plaine, Forêt, Forêt dense, Montagne, Neige*) avec ombrage topographique et calques scientifiques (Biomes, Altitude, Température, Humidité).
  - Cycle annuel des **saisons** (Printemps, Été, Automne, Hiver), **marée douce** continue et 5 types de flore (herbes, buissons vivaces, plantes arides, algues côtières, plancton/varech).
- **Cerveaux neuronaux, évolution & reproduction sexuée** :
  - Génome continu (`size`, `maxSpeed`, `visionRange`, `visionFov`, `diet`, `optimalTemp`, `aquatic`, `hue`) et réseau de neurones **`22 → 12 → 6`** (`tanh`) calculé sans allocation par tick dans un **Web Worker**.
  - **Reproduction sexuée prioritaire** (crossover génétique et synaptique entre individus compatibles, avec indicateur `SEX %` cumulé) et repli asexué d'urgence rare favorisant la spéciation.
  - **2 canaux de phéromones** contrôlés par le cerveau (piste verte et alarme rouge), avec calque visuel dédié.
  - **3 origines de vie configurables** : *Mixte (Terre + Mer)*, *Terre seule*, ou *Océan primitif* (propice à la sortie des eaux).
- **Événements climatiques & Catastrophes** :
  - Crises temporaires cumulables (**Ère glaciaire**, **Sécheresse**, **Montée / Baisse des eaux**), **Tsunamis** côtiers et **Météores** (ciblés au clic ou aléatoires) creusant de vrais cratères permanents avec hiver d'impact et tsunami radial en cas d'impact marin.
  - Planificateur déterministe d'**événements aléatoires** (*Désactivé / Rares / Fréquents*).
- **Observatoire scientifique & Sauvegarde** :
  - **Inspecteur de créature** en direct : fiche biologique, aisance par biome, suivi caméra et animation temps réel du réseau de neurones.
  - **Observatoire scientifique** : courbes de populations et de dérive génétique (avec sélecteur de fenêtre temporelle *Tout / 20 ans / 5 ans / 2 ans* et marqueurs de crises), plus arbre phylogénétique filtrable (*Vivantes / Majeures / Toutes*).
  - **Persistance complète** : sauvegarde automatique locale dans **IndexedDB**, slots manuels avec miniature, export/import `.bioforge.json` (glisser-déposer supporté) et partage par lien URL.
  - **Vitesses ×1 à ×50**, mode **Turbo** sans rendu et saut **+1 An**.

---

## Raccourcis clavier

| Touche | Action |
| :--- | :--- |
| `Espace` | Lecture / Pause |
| `1` – `6` | Changer la vitesse (`×1`, `×2`, `×5`, `×15`, `×50`, `Turbo`) |
| `O` | Ouvrir / fermer l'Observatoire scientifique |
| `E` | Ouvrir / fermer le panneau Événements & Catastrophes |
| `C` | Recentrer la caméra sur le monde |
| `?` | Afficher / masquer l'aide des raccourcis |
| `Échap` | Annuler le viseur Météore ou fermer la fenêtre/panneau actif |

---

## Démarrage en local

Prérequis : **Node.js 20+** (recommandé : Node 22) et **npm**.

```bash
# Installer les dépendances
npm install

# Lancer le serveur de développement (http://localhost:5173/)
npm run dev
```

### Scripts disponibles

```bash
npm run typecheck   # Vérification TypeScript stricte (tsc --noEmit)
npm test            # Exécution des tests Vitest (moteur pur & persistance)
npm run build       # Build de production dans dist/
npm run preview     # Prévisualisation locale du build dist/
```

---

## Architecture & Déploiement

- Le moteur (`src/engine/`) est 100 % pur et déterministe (`SeededRng`), exécuté dans un Web Worker (`src/worker/sim.worker.ts`) et rendu sur Canvas 2D (`src/renderer/`). Pour plus de détails, voir [ARCHITECTURE.md](./ARCHITECTURE.md), [SPEC.md](./SPEC.md) et [ROADMAP.md](./ROADMAP.md).
- Un workflow GitHub Actions ([deploy.yml](./.github/workflows/deploy.yml)) vérifie les types, exécute les tests, compile l'application et la déploie automatiquement sur **GitHub Pages** à chaque push sur `main`.

---

## Licence

Distribué sous licence [MIT](./LICENSE).
