# BioForge — Feuille de Route (Steps 0 → 6)

Ce document découpe la construction de **BioForge** en étapes progressives. Chaque étape apporte un **résultat concret, visible et testable** avant de passer à la suivante.

---

## Step 0 — Socle technique & Documentation *(Terminé)*

**Objectif :** Mettre en place une base de projet propre, testable et prête à évoluer, avec le Web Worker déjà branché au Canvas 2D plein écran.

- [x] Rédiger `ARCHITECTURE.md` et `ROADMAP.md`
- [x] Initialiser Vite + React + TypeScript strict + Tailwind CSS + Vitest
- [x] Créer le générateur aléatoire déterministe (`src/engine/rng.ts`)
- [x] Créer le moteur minimal (`src/engine/simulation.ts`) et ses tests unitaires
- [x] Mettre en place le protocole typé et le Web Worker (`src/shared/`, `src/worker/`)
- [x] Créer la caméra 2D interactive (pan + zoom vers le curseur) et le Canvas plein écran (`src/renderer/`)
- [x] Créer la barre HUD minimale (`Play / Pause / +1 Tick / Vitesse / Recentrer / Seed`)

**Critère de validation :** L'app tourne en local, la grille de monde est fluide au zoom/pan, le compteur de ticks avance depuis le Web Worker (jusqu'à ×50), et `npm run typecheck`, `npm test` et `npm run build` passent tous.

---

## Step 1 — Génération procédurale du terrain *(Terminé)*

**Objectif :** Remplacer la grille vide par une vraie carte naturelle organique générée à partir d'une graine RNG.

- [x] Implémenter un générateur de bruit procédural déterministe (Simplex/Perlin multi-octaves / fBm) dans `src/engine/`
- [x] Générer 3 couches physiques : **altitude**, **humidité**, **température**
- [x] Classer chaque cellule en biome (eau profonde, eau peu profonde, plage/sable, plaine, forêt, forêt dense, désert, montagne, neige)
- [x] Ajouter un **ombrage topographique** (relief subtil) et un cache de rendu (`offscreen canvas`)
- [x] Créer le **panneau de création de monde** (graine RNG saisissable ou aléatoire, taille, niveau de mer, relief, température, humidité) avec **aperçu instantané**

**Critère de validation :** Deux lancements avec la même graine produisent exactement la même carte ; la carte est belle, lisible et fluide à 60 FPS en zoomant et déplaçant la caméra.

---

## Step 2 — Saisons, Climat & Végétation *(Terminé)*

**Objectif :** Rendre l'environnement vivant et cyclique avant d'y introduire la faune.

- [x] Implémenter l'horloge annuelle et le **cycle des saisons** (Printemps, Été, Automne, Hiver)
- [x] Faire varier la température locale et la fertilité selon la saison et le biome
- [x] Adapter subtilement les teintes visuelles de la carte selon la saison (verdure printanière, teintes automnales, neige hivernale)
- [x] Ajouter le système de **plantes / végétation** (pousse selon fertilité, proximité de l'eau et saison, densité plafonnée)
- [x] Afficher la saison courante et le nombre de plantes dans le HUD

**Critère de validation :** En accélérant le temps (×15 / ×50), on voit clairement les saisons défiler et la végétation prospérer au printemps/été puis reculer en hiver.

---

## Step 3 — Premières créatures & Physique de base *(Terminé)*

**Objectif :** Introduire des agents mobiles dans le terrarium et valider la physique, l'énergie et les performances.

- [x] Définir la structure d'une créature (position, angle, vitesse, énergie, âge, taille, couleur)
- [x] Implémenter une **grille spatiale** dans `src/engine/` pour des recherches de voisinage rapides
- [x] Gérer les déplacements, les bordures du monde et les obstacles (eau / montagnes infranchissables ou pénalisantes)
- [x] Ajouter le métabolisme (coût d'exister + coût de déplacement), l'alimentation sur les plantes et la mort (apparition de **carcasses** qui se décomposent lentement)
- [x] Implémenter un comportement simple temporaire (aller vers la nourriture proche, éviter l'eau) pour valider le cycle de vie
- [x] Dessiner les créatures de façon organique et expressive (corps, yeux, orientation, léger mouvement)

**Critère de validation :** Des centaines de créatures vivent, mangent, bougent et meurent à 60 FPS sur la carte saisonnière.

---

## Step 4 — Cerveau neuronal, Évolution & Spéciation *(Terminé)*

**Objectif :** Remplacer les réflexes fixes par de vrais cerveaux qui évoluent par sélection naturelle.

- [x] Implémenter le **génome physique** continu (taille, vitesse max, portée/angle de vision, régime alimentaire `0.0` herbivore ↔ `1.0` carnivore, tolérance thermique, couleur de lignée)
- [x] Implémenter le **réseau de neurones léger** (entrées sensorielles → couche cachée `tanh` → sorties motrices : rotation, vitesse, manger/attaquer, se reproduire)
- [x] Activer la **chaîne alimentaire complète** (herbivores, omnivores, chasse/combat carnivores, charognards sur carcasses)
- [x] Implémenter la **reproduction avec mutations** (génome + poids synaptiques)
- [x] Implémenter la **détection automatique d'espèces** (divergence génétique → nouvelle espèce avec ID, couleur, nom généré et parenté)

**Critère de validation :** En laissant tourner plusieurs centaines de générations, des comportements émergents (recherche active de nourriture, fuite, prédation) et plusieurs espèces distinctes apparaissent spontanément.

---

## Step 5 — Observatoire scientifique & Mode ×50 avancé *(Terminé)*

**Objectif :** Donner à l'utilisateur tous les outils d'observation pour comprendre ce qui se passe dans son écosystème.

- [x] Sélection d'une créature au clic + **suivi caméra automatique**
- [x] **Inspecteur de créature en direct** : fiche complète (espèce, génération, âge, énergie, régime, traits, descendants) + **visualisation animée du réseau de neurones**
- [x] **Calques d'observation** activables : cônes de vision, traces de déplacement, indicateurs d'énergie / régime
- [x] **Tableau de bord scientifique** :
  - Courbes temporelles de populations (plantes, herbivores, omnivores, carnivores, espèces)
  - Courbes de dérive génétique (taille, vitesse, vision moyennes)
  - **Arbre phylogénétique** des lignées
- [x] Mode **avance rapide / headless** optimisé pour sauter des centaines de générations sans ramer

**Critère de validation :** L'observatoire permet de suivre une lignée en détail, de voir son cerveau réagir en temps réel et de lire l'histoire évolutive du monde sur les graphiques.

---

## Step 6 — Sauvegarde, Chargement & Partage

**Objectif :** Permettre de conserver ses expériences dans la durée et de les partager.

- [ ] Sérialisation complète d'un monde (configuration, seed RNG, état du terrain/saisons, créatures, espèces, historique des courbes)
- [ ] Persistance automatique locale dans **IndexedDB** (liste de mondes sauvegardés, reprise rapide)
- [ ] **Export / Import** en fichiers `.bioforge.json`
- [ ] Partage rapide d'une graine RNG + paramètres de monde

**Critère de validation :** On peut sauvegarder une simulation en cours, fermer le navigateur, revenir plus tard (ou importer un fichier `.bioforge.json`) et reprendre exactement au même tick.

---

## Step 7 — Équilibrage écologique, Niches & Vie aquatique *(Notes & Pistes d'amélioration)*

**Objectif :** Enrichir la diversité des niches évolutives et lisser les cycles climatiques et phylogénétiques.

- [ ] **Adoucir les hivers & cycles de vie** : éviter que la population ne s'effondre presque à zéro chaque hiver (durée de vie, réserves hivernales / plantes vivaces résistantes au froid)
- [ ] **Diversifier les sources de nourriture terrestres** : ressources demandant une grande taille vs petite taille (éviter que tout le monde converge vers la même taille et vitesse maximale)
- [ ] **Écosystème aquatique & amphibiens** : algues / plancton qui poussent dans l'eau (moins sensibles aux saisons), trait génétique aquatique/nage permettant l'émergence de poissons/amphibiens herbivores et de prédateurs aquatiques
- [ ] **Spéciation & Arbre phylogénétique plus lisibles** : élargir le seuil d'espèce (ou regrouper/filtrer les micro-espèces éphémères) pour un vrai arbre lisible à quelques dizaines de branches plutôt que des milliers

---

## Idées post-v1 (Extensions futures)

Conservées pour plus tard (voir section 6 de [SPEC.md](./SPEC.md)) :
- Phéromones / communication chimique
- Mémoire récurrente dans les cerveaux
- Reproduction sexuée (crossover)
- Pathogènes / maladies
- Panneau d'événements climatiques (sécheresse, ère glaciaire, météore)
- Export timelapse
