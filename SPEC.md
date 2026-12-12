# BioForge — Spécification & Vision du Projet

> **Statut** : Document de vision et spécification fonctionnelle (volontairement **agnostique du langage et de la stack technique**).  
> Les choix d'architecture technique, de langage, de moteur de rendu et de découpage en jalons seront décidés lors de la prochaine session.

---

## 1. Vision générale

**BioForge** est un **terrarium évolutif 2D** pensé avant tout comme un **observatoire scientifique et organique**.

Le principe : l'utilisateur configure et génère un monde naturel procédural (biomes, relief, climat, graine RNG), y dépose une population initiale, puis **laisse la nature, la sélection naturelle et le hasard opérer** — sans micro-gestion obligatoire. L'utilisateur observe ensuite l'émergence d'écosystèmes, de chaînes alimentaires, de comportements complexes et de nouvelles espèces au fil des générations.

### Piliers du projet
1. **Observation & Émergence** : on pose les règles physiques et biologiques, on lance, et on découvre ce qui apparaît.
2. **Esthétique naturelle & lisible** : une carte organique vue du dessus qui donne envie d'être regardée en grand écran.
3. **Profondeur scientifique** : des outils d'inspection (cerveau neuronal en direct, courbes de population, arbre phylogénétique) pour comprendre *pourquoi* telle espèce domine ou s'éteint.
4. **Haute performance & avance rapide** : pouvoir observer tranquillement à ×1 ou faire défiler des centaines de générations en ×50.
5. **Projet extensible** : une base propre et modulaire, utilisable rapidement sur une première version, puis enrichissable sur la durée.

---

## 2. Direction visuelle

- **Style** : **Carte naturelle organique vue du dessus**.
  - Terrain détaillé avec transitions visuelles propres entre biomes (eau profonde, eau peu profonde, plages/sable, plaines, forêts, forêts denses, déserts, montagnes/neige).
  - Relief subtil / ombrage topographique pour donner de la profondeur au terrain.
  - Effets environnementaux visibles : cycle des saisons (teintes de végétation, neige hivernale) et éventuellement cycle jour/nuit.
- **Créatures** :
  - Rendu stylisé et expressif (forme de corps reflétant la taille/le régime, yeux, orientation, léger mouvement organique).
  - Couleur liée à l'espèce / lignée pour repérer visuellement les groupes sur la carte.
  - Calques optionnels activables par l'observateur : cônes de vision, traces de déplacement, indicateurs d'énergie ou de régime.

---

## 3. Systèmes fonctionnels détaillés

### 3.1. Génération procédurale du monde
Avant de lancer une simulation, un écran de création permet de paramétrer le monde (avec **aperçu instantané** de la carte générée) :
- **Graine aléatoire (Seed RNG)** : saisissable manuellement ou générée aléatoirement pour pouvoir rejouer / partager un monde identique.
- **Paramètres de terrain** : taille de la carte, niveau de la mer / quantité d'eau, relief/montagnes.
- **Paramètres climatiques** : température moyenne globale, humidité, intensité des saisons.
- **Paramètres évolutifs** : taille de la population initiale, taux et amplitude de mutation.

La génération combine plusieurs couches de bruit procédural (altitude, humidité, température) pour produire des biomes cohérents et réalistes.

### 3.2. Saisons, climat & chaîne alimentaire
- **Cycle des saisons** (Printemps, Été, Automne, Hiver) qui fait varier :
  - la température locale,
  - la vitesse de pousse et la densité de la végétation,
  - l'aspect visuel du monde.
- **Ressources** :
  - **Plantes / végétation** : poussent selon la fertilité du biome, la proximité de l'eau et la saison.
  - **Carcasses / viande** : apparaissent lorsqu'une créature meurt (de faim, de vieillesse ou tuée), se décomposent lentement et nourrissent carnivores et charognards.
  - **Eau / obstacles** : zones infranchissables ou pénalisantes selon les traits de la créature.

### 3.3. Créatures, génome & cerveau neuronal
Chaque créature est un agent autonome défini par deux volets héréditaires :

1. **Génome physique & écologique** (traits continus soumis aux mutations) :
   - Taille corporelle (influence endurance, force de combat et coût énergétique).
   - Vitesse maximale / agilité.
   - Portée et angle de vision.
   - Régime alimentaire continu : `0.0` (herbivore pur) ↔ `0.5` (omnivore) ↔ `1.0` (carnivore pur), avec compromis d'efficacité digestive.
   - Tolérance thermique (adaptation au froid ou à la chaleur selon les biomes).
   - Couleur / marqueurs visuels hérités de la lignée.

2. **Cerveau (réseau de neurones léger)** :
   - **Entrées sensorielles** (exemples) :
     - distance et angle vers la plante la plus proche dans le champ de vision,
     - distance et angle vers la proie / carcasse la plus proche,
     - distance et angle vers le prédateur / danger le plus proche,
     - niveau d'énergie interne,
     - température locale / confort thermique,
     - proximité d'eau ou d'obstacle,
     - biais constant (et éventuellement signal de maturité/âge).
   - **Couche(s) cachée(s)** : neurones avec fonction d'activation non linéaire permettant d'associer plusieurs stimuli (ex. fuir un prédateur sauf si énergie critique, chasser selon la taille relative).
   - **Sorties motrices & décisions** :
     - rotation (gauche / droite),
     - accélération / vitesse voulue,
     - action de manger / attaquer,
     - volonté de se reproduire (si seuil d'énergie atteint).

3. **Cycle de vie, reproduction & spéciation** :
   - Métabolisme continu : exister, bouger vite, être grand ou subir un climat inadapté consomme de l'énergie.
   - Reproduction : une créature avec assez d'énergie peut se diviser (ou se reproduire) en transmettant son génome + son réseau de neurones avec de légères mutations.
   - **Détection automatique d'espèces** : lorsqu'une lignée diverge génétiquement au-delà d'un seuil par rapport à son espèce parente, une nouvelle espèce est enregistrée (avec identifiant, couleur et nom généré), alimentant l'arbre phylogénétique.

### 3.4. Observatoire & Interface utilisateur
Une fois le monde lancé, l'interface est pensée comme un poste d'observation épuré :

- **Caméra interactive** :
  - Zoom fluide et déplacement libre (pan) sur la carte.
  - Clic sur une créature pour l'inspecter et activer le **suivi caméra automatique**.
- **Inspecteur de créature en direct** :
  - Visualisation en temps réel du **réseau de neurones** (neurones qui s'allument selon leur activation, connexions positives/négatives visibles).
  - Fiche complète : espèce, génération, âge, énergie, régime, traits physiques et nombre de descendants.
- **Tableau de bord scientifique** :
  - Courbes temporelles : populations (plantes, herbivores, omnivores, carnivores), nombre d'espèces actives.
  - Courbes de dérive génétique : évolution de la taille moyenne, vitesse moyenne, vision moyenne, etc.
  - **Arbre phylogénétique** : visualisation des lignées qui apparaissent, coexistent ou s'éteignent au fil du temps.
- **Contrôle du temps** :
  - Pause, avance pas à pas, vitesses ×1, ×2, ×5, ×15, ×50.
  - Mode accéléré / headless découplé du rendu pour laisser tourner des centaines de générations sans ramer.
- **Sauvegarde & chargement** :
  - Sauvegarder/recharger un monde complet en local (état de la simulation, graine RNG, historique des courbes et des espèces).
  - Export/import de fichiers de monde ou de graines pour pouvoir reprendre ou partager une expérience.

---

## 4. Exigences non-fonctionnelles

- **Découplage strict Moteur / Affichage** : la simulation doit pouvoir tourner sans dépendre de l'interface graphique (indispensable pour les vitesses ×50, les tests et d'éventuels portages).
- **Performances** : fluide à 60 FPS avec plusieurs centaines de créatures actives (indexation spatiale pour la vision et les collisions, allocations mémoire maîtrisées).
- **Déterminisme** : idéalement reproductible à partir d'une graine RNG.
- **Local-first / Offline** : fonctionne intégralement en local sans dépendance à un serveur payant ou une API externe.
- **Partageable plus tard** : facilement déployable ou partageable (ex. via un lien web public ou un build portable) dans un second temps.

---

## 5. Décisions techniques à prendre lors de la prochaine session

Volontairement non tranchées ici pour être discutées avant de coder :
- **Langage & Stack** (ex. TypeScript/React/Web, Rust + WASM, Godot, C++, Python, etc.).
- **Moteur de rendu 2D** (ex. Canvas 2D, PixiJS, WebGL/shaders, moteur natif).
- **Exécution de la simulation** (ex. thread séparé / Web Worker, WASM, boucle principale).
- **Format de persistance** (ex. IndexedDB, fichiers JSON/binaires, SQLite local).
- **Découpage exact en jalons** (MVP jouable du weekend vs fonctionnalités v2).

---

## 6. Idées d'extensions futures (hors v1)

- Communication chimique / phéromones (marquage de territoire, pistes de nourriture, signaux d'alarme).
- Mémoire récurrente dans les cerveaux (comportements sur la durée : patrouille, chasse coordonnée).
- Reproduction sexuée / croisement génétique (crossover) en plus de la division asexuée.
- Pathogènes, maladies ou parasitisme pour dynamiser les populations.
- Panneau optionnel d'événements climatiques (ère glaciaire, sécheresse, météore) pour tester la résilience d'un écosystème mature.
- Mode timelapse / export de résumés visuels d'une expérience.
