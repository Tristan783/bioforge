# BioForge — Feuille de Route (Steps 0 → 8)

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

## Step 6 — Sauvegarde, Chargement & Partage *(Terminé)*

**Objectif :** Permettre de conserver ses expériences dans la durée et de les partager.

- [x] Sérialisation complète d'un monde (configuration, seed RNG, état du terrain/saisons, créatures, espèces, historique des courbes)
- [x] Persistance automatique locale dans **IndexedDB** (liste de mondes sauvegardés, reprise rapide)
- [x] **Export / Import** en fichiers `.bioforge.json`
- [x] Partage rapide d'une graine RNG + paramètres de monde

**Critère de validation :** On peut sauvegarder une simulation en cours, fermer le navigateur, revenir plus tard (ou importer un fichier `.bioforge.json`) et reprendre exactement au même tick.

---

## Step 7 — Équilibrage écologique terrestre, Niches & Spéciation lisible

**Objectif :** Faire émerger de vraies stratégies de survie saisonnières (r/K, migration, torpeur apprise) et des morphologies variées (petits agiles vs grands robustes) tout en rendant l'arbre phylogénétique clairement lisible.

- [ ] **Hivers exigeants & végétation différenciée (petits vs grands)** :
  - Conserver des hivers véritablement rudes qui déciment l'herbe des plaines (`kind = 0`).
  - Transformer les buissons/fruits forestiers (`kind = 1`) en plantes **vivaces** (plus rares, pousse lente, entrent en dormance hivernale avec valeur nutritive réduite) et **coriaces** : très riches pour les grandes créatures, peu exploitables par les toutes petites.
  - Garder les plantes arides/racines (`kind = 2`) comme ressource rare et résistante aux extrêmes thermiques.
- [ ] **Cycles de vie r/K & réserves hivernales** :
  - Ralentir globalement le rythme de reproduction pour éviter les explosions démographiques suivies d'effondrements.
  - Faire croître fortement la capacité de stockage énergétique (réserves) et la longévité avec la taille corporelle (compromis : petits = peu de réserves mais reproduction plus rapide en été ; grands = grosses réserves pour traverser l'hiver mais reproduction plus lente).
- [ ] **Signal saisonnier & torpeur émergente (non scriptée)** :
  - Ajouter 2 entrées sensorielles saisonnières / photopériode (`sin`/`cos` du cycle annuel) dans le réseau de neurones (`BRAIN_INPUTS` 12 → 14, avec compatibilité descendante lors du chargement d'anciennes sauvegardes).
  - Physique métabolique : rester presque immobile au froid réduit naturellement fortement le coût métabolique de base (économie d'énergie / torpeur émergente), sans jamais forcer l'hibernation — les lignées peuvent ainsi apprendre à hiberner, migrer vers les zones chaudes ou chasser en hiver.
- [ ] **Spéciation & Arbre phylogénétique lisibles** :
  - Durcir nettement le seuil de spéciation biologique (~2,5× plus strict dans `src/engine/species.ts`) pour obtenir quelques dizaines de vraies lignées divergentes.
  - Ajouter dans `ObservatoryModal.tsx` un filtre par défaut **« Lignées majeures »** (masquant les micro-espèces éteintes à très peu de naissances) avec un bouton pour tout afficher.

**Critère de validation :** Sur plusieurs années accélérées (+1 An / Turbo), les hivers restent exigeants sans vider la carte, plusieurs niches morphologiques (petits rapides vs grands à fortes réserves) coexistent, des comportements saisonniers émergent spontanément, et l'arbre phylogénétique reste lisible à quelques dizaines de branches majeures.

---

## Step 8 — Écosystème aquatique & Amphibiens *(Prochaine étape après Step 7)*

**Objectif :** Peupler les océans et rivages avec une véritable chaîne alimentaire aquatique et des transitions terre-mer.

- [ ] **Flore aquatique** : algues / plancton qui poussent dans l'eau (moins sensibles aux saisons que les plantes terrestres).
- [ ] **Trait génétique aquatique** (`0` terrestre ↔ `0.5` amphibien ↔ `1` aquatique) avec compromis naturel nage/marche.
- [ ] **Faune marine & côtière** : poissons herbivores, amphibiens sur les plages/eaux peu profondes et prédateurs aquatiques.

---

## Idées post-v1 (Extensions futures)

Conservées pour plus tard (voir section 6 de [SPEC.md](./SPEC.md)) :
- Phéromones / communication chimique
- Mémoire récurrente dans les cerveaux
- Reproduction sexuée (crossover)
- Pathogènes / maladies
- Panneau d'événements climatiques (sécheresse, ère glaciaire, météore)
- Export timelapse
