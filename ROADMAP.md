# BioForge — Feuille de Route (Steps 0 → 10)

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

## Step 7 — Équilibrage écologique terrestre, Niches & Spéciation lisible *(Terminé)*

**Objectif :** Faire émerger de vraies stratégies de survie saisonnières (r/K, migration, économie au repos) et des morphologies variées (petits agiles vs grands robustes) tout en rendant l'arbre phylogénétique clairement lisible.

- [x] **Hivers exigeants & végétation différenciée (petits vs grands)** :
  - Hivers rudes qui déciment l'herbe des plaines (`kind = 0`), réservée aux petits/moyens (`size < 6.0`).
  - Buissons forestiers (`kind = 1`) **vivaces** (dormance hivernale, souche persistante), très riches mais réservés aux moyens/grands (`size ≥ 4.7`), avec filtrage dès la vision.
  - Plantes arides/côtières (`kind = 2`) résistantes aux extrêmes et accessibles à toutes les tailles (zone de pont évolutif).
- [x] **Cycles de vie r/K & réserves hivernales** :
  - Rythme de reproduction ralenti selon la taille et le régime.
  - Réserves énergétiques (`maxEnergy`) et longévité (`maxAge`) nettement accrues avec la taille corporelle.
- [x] **Signal saisonnier & économie d'énergie au repos (non scriptée)** :
  - Ajout de 2 entrées sensorielles saisonnières (`Saison sin`, `Saison cos`) dans le réseau de neurones (`BRAIN_INPUTS` 12 → 14, format de sauvegarde v2 strict).
  - Vitesse minimale abaissée et réduction naturelle du métabolisme au repos (y compris dans le froid), laissant les lignées apprendre d'elles-mêmes à ralentir ou migrer.
- [x] **Spéciation & Arbre phylogénétique lisibles** :
  - Seuil de spéciation biologique durci (`SPECIATION_THRESHOLD = 0.165`).
  - Filtre par défaut **« Lignées majeures »** dans `ObservatoryModal.tsx` avec bouton pour afficher toutes les espèces.

**Critère de validation :** Sur plusieurs années accélérées (+1 An / Turbo), les hivers restent exigeants sans vider la carte, plusieurs niches morphologiques (petits rapides vs grands à fortes réserves) coexistent, des comportements saisonniers émergent spontanément, et l'arbre phylogénétique reste lisible à quelques dizaines de branches majeures.

---

## Step 8 — Écosystème aquatique, Biomes & Amphibiens *(Terminé)*

**Objectif :** Peupler les océans et rivages avec une véritable chaîne alimentaire marine, un choix d'origine de la vie (Terre, Mer ou Mixte) et des courbes de mobilité/efficacité réalistes par biome.

- [x] **Origine de la vie configurable** :
  - Sélecteur dans `WorldCreatorPanel` (et lien de partage URL `?origin=...`) : **Mixte (Terre + Mer)**, **Terre seule**, ou **Océan primitif**.
- [x] **Zéro mur physique & courbes d'efficacité par biome** :
  - Suppression du mur physique terre ↔ eau : toute créature peut franchir la côte librement (avec rebond doux sur les 4 bords extérieurs de la carte) + capteur neuronal adaptatif (`Milieu hostile`).
  - Trait génétique continu `aquatic` (`0.0` terrestre ↔ `0.5` amphibien ↔ `1.0` aquatique) avec avantage net aux spécialistes face aux généralistes amphibiens.
  - Différenciation par biome via `optimalTemp` : faible écart sur terre tempérée, fort écart dans la **neige / montagne** et le **désert**.
- [x] **Flore aquatique, 3 canaux plantes & prédateurs marins (« requins »)** :
  - **Algues côtières (`kind = 3`, eau peu profonde)** et **plancton / varech marin (`kind = 4`, eau profonde)** avec quotas séparés terre/océan, anti-amas O(1) et forte stabilité hivernale.
  - Cerveau étendu à **18 entrées** séparant **Herbes**, **Buissons vivaces** et **Algues/Plancton**.
  - Niche prédatrice aquatique véloce (requins) et équilibre fluide en Grande carte (LOD Canvas au dézoom).
- [x] **Rendu, Inspecteur & Observatoire** :
  - Silhouette évolutive selon `aquatic` (corps effilé, nageoires pectorales et queue fourchue ondulante).
  - Fiche d'aisance par biome (Terre, Eau, Neige, Désert) dans `CreatureInspector`.
  - Courbe `Aquatique moy.` dans l'onglet *Dérive génétique* de `ObservatoryModal` et format de sauvegarde **v3**.

**Critère de validation :** En mode *Océan primitif*, la vie marine prospère (herbivores + requins) et certaines lignées amphibiennes finissent par coloniser les côtes et les terres ; en mode *Mixte*, écosystèmes terrestres et marins coexistent durablement.

---

## Step 9 — Reproduction sexuée (crossover), Phéromones & Colonisation côtière *(Terminé)*

**Objectif :** Permettre aux créatures de combiner leurs gènes par croisement sexué, de communiquer par pistes chimiques (phéromones) et de faciliter naturellement la sortie des eaux en mode Océan.

- [x] **Reproduction sexuée (crossover) hybride avec barrière d'espèce** :
  - Reproduction sexuée prioritaire dès qu'un partenaire compatible (même espèce ou distance génétique sous le seuil) est proche et prêt à se reproduire : mélange des gènes physiques (`crossoverGenome`) et des poids synaptiques (`crossoverBrain`) + mutations, avec coût énergétique partagé.
  - Repli asexué d'urgence conservé uniquement si un individu isolé déborde d'énergie (`fallbackThreshold`), avec indicateur `SEX %` en direct dans le HUD et l'Observatoire.
- [x] **Phéromones (2 signaux libres contrôlés par le cerveau)** :
  - Grille basse résolution (`PheromoneGrid`) avec diffusion et évaporation douces pour deux canaux chimiques : **Signal A (Vert — piste / ralliement / partenaire)** et **Signal B (Rouge — alarme / danger / territoire)**.
  - Cerveau étendu à **`22 → 12 → 6`** (+4 entrées de gradient phéromonal, +2 sorties d'émission et 4 neurones cachés libres pour l'émergence), format de sauvegarde **v4** strict.
  - Calque visuel **« Phéromones »** activable dans `OverlayMenu` et rendu fluide sur Canvas 2D.
- [x] **Pont côtier (« sortie des eaux »)** :
  - Plantes de plage (`Beach`) plus fréquentes (`0.28`) et léger câblage exploratoire vers la flore côtière pour favoriser la colonisation terrestre depuis l'océan.

**Critère de validation :** On observe des croisements sexués entre individus compatibles, des traces de phéromones vertes/rouges émerger spontanément avec des réactions collectives visibles, et une véritable sortie des eaux en mode *Océan*.

---

## Step 10 — Événements climatiques & Catastrophes *(Terminé)*

**Objectif :** Soumettre un écosystème mature à des crises environnementales progressives (manuelles ou aléatoires rares), observer la résilience des espèces et lire l'impact évolutif dans l'Observatoire.

- [x] **Panneau « Événements » & crises progressives temporaires (1 à 3 ans, cumulables)** :
  - **Ère glaciaire** : refroidissement progressif global (`-10 °C`), avancée de la neige et pression thermique sur les espèces terrestres et marines non adaptées au froid.
  - **Sécheresse / Canicule** : réchauffement (`+7 °C`) et baisse d'humidité desséchant les plaines/forêts vers le désert tout en préservant des zones refuges.
  - **Montée / Baisse des eaux & Marée douce** : variation progressive du niveau de la mer (`seaLevel`) + marée naturelle continue (`±1,4 %`) et événement **Tsunami** côtier.
  - Sélecteur **Événements aléatoires** (`Désactivé / Rares / Fréquents`, sur *Rares* par défaut) et bandeau discret des crises actives avec temps restant.
- [x] **Impact de météore (ciblage au clic ou aléatoire)** :
  - Mode viseur sur la carte (ou impact aléatoire) creusant un vrai cratère sur le terrain, détruisant la flore/faune locale (avec carcasses), déclenchant un bref **hiver d'impact** et un **tsunami radial** en cas d'impact océanique.
- [x] **Rendu, Observatoire scientifique & équilibrage sexué** :
  - Effets visuels sur la carte (teinte sèche/givrée dynamique, recalcul de la couche terrain, onde d'impact et vagues de tsunami animées).
  - **Marqueurs de crises** verticaux sur les courbes temporelles de `ObservatoryModal` pour relier chaque effondrement/rebond des espèces à l'événement correspondant.
  - Compatibilité sexuelle inter-espèces élargie et repli asexué coûteux/rare portant le taux de reproduction sexuée à 80–99 %.

**Critère de validation :** On peut déclencher chaque crise manuellement (ou via l'aléatoire), cibler un météore au clic, voir le terrain/climat réagir en direct et retrouver les marqueurs d'événements sur les courbes de l'Observatoire.

---

# BioForge v2 — Biologie, Cerveaux & Évolution avancée (Steps 11 → 16)

Après la **v1.0.0** (Steps 0 → 10), la v2 approfondit la richesse biologique et évolutive de la simulation.

---

## Step 11 — Refonte Prédation & Chaîne trophique *(Terminé)*

**Objectif :** Lever les 5 verrous qui empêchent les prédateurs de survivre et d'émerger sur la durée, pour obtenir de vrais cycles proies/prédateurs et une rampe évolutive continue **Herbivore → Charognard/Omnivore → Prédateur**.

- [x] Carcasses plus nutritives et durables avec **odorat 360°** (`2.4 × visionRange`, pont évolutif charognard dès `diet >= 0.16`)
- [x] Courbes trophiques continues (plateau herbivore neutre jusqu'à `0.22`, chasse progressive dès `diet >= 0.36`, portée de repérage étendue)
- [x] Équilibre chasse vs fuite, quotas séparés Terre/Mer, territorialité et plafond `predCap` indexé sur le nombre de proies de chaque milieu
- [x] Suppression du biais reproductif/métabolique vers `diet = 0 %` et isolement reproductif strict sur `diet` (`<= 0.20`, y compris intra-espèce)
- [x] Effet visuel de flash de morsure sur Canvas 2D (`biteEffects`)
- [x] Option **Faune initiale** (`Complète` / `Herbivores seuls`) dans `WorldCreatorPanel`, paramètre URL `?fauna=...` et rétrocompatibilité v4

**Critère de validation :** Sur carte *Moyenne*, en mode *Complète*, herbivores, omnivores et carnivores coexistent durablement sur 10–15 ans (terre + mer, `SEX % >= 80 %`) ; en mode *Herbivores seuls*, des omnivores/charognards puis des prédateurs émergent spontanément ; les flashs rouges de morsure sont visibles en direct.

---

## Step 12 — Cerveau v2 : Mémoire récurrente & Vie sociale *(Terminé)*

**Objectif :** Donner aux créatures une mémoire interne multi-échelles et la perception de leurs congénères pour faire émerger poursuites tenaces, patrouilles, bancs de poissons, troupeaux défensifs et chasses en meute.

- [x] 3 neurones de mémoire *leaky* dédiés (`Courte ~0,5 s`, `Moyenne ~2 s`, `Longue ~6 s`) dans `brain.ts` (`28 → 14 → 9`), visualisés par des jauges bidirectionnelles dans l'inspecteur neuronal
- [x] Capteurs sensoriels 360° de congénères (`Congénère dist.`, `Congénère angle`, `Densité alliés`) + badge `En groupe (N) / Isolée`
- [x] Interactions de groupe : défense en troupeau (−25 % dégâts) et chasse en meute (+25 % morsure), calque optionnel **Social** sur Canvas 2D et format de sauvegarde **v5**

**Critère de validation :** Les 3 mémoires évoluent à des rythmes distincts dans l'inspecteur, les liens sociaux apparaissent clairement sur la carte, et l'écosystème reste équilibré sur le très long terme (ex. 50 herbivores pour 15 carnivores après 200 ans).

---

## Step 13 — Co-évolution morphologique : Camouflage, Carapace & Épines/Venin *(En cours)*

**Objectif :** Introduire 3 stratégies anti-prédateurs visibles directement sur les silhouettes et créer une vraie course aux armements évolutive.

- [ ] Camouflage adaptatif basé sur le contraste entre la teinte (`hue`) de la créature et son biome (avec bascule d'affichage *Couleurs naturelles / par espèce*)
- [ ] Carapace / armure (`armor`) réduisant les dégâts reçus au prix du poids et de la vitesse
- [ ] Épines / venin (`toxin` & aposématisme) blessant l'attaquant lors d'une morsure
- [ ] Rendu visuel distinctif et courbes de suivi dans l'Observatoire

---

## Step 14 — Stades de vie : Œufs (`Ovipare ↔ Vivipare`) & Juvéniles *(À faire)*

**Objectif :** Remplacer la naissance à taille adulte par un vrai cycle de développement avec un compromis évolutif entre ponte d'œufs et viviparité.

- [ ] Trait génétique continu `oviparity` (`Ovipare` ↔ `Vivipare`)
- [ ] Ponte, incubation et prédation opportuniste des œufs
- [ ] Croissance progressive des juvéniles jusqu'à la maturité sexuelle

---

## Step 15 — Cycle des nutriments & Surpâturage *(À faire)*

**Objectif :** Rendre la fertilité du sol et des océans dynamique pour provoquer des migrations naturelles et des zones refuges.

- [ ] Épuisement local de la fertilité sous le surpâturage et régénération lente
- [ ] Enrichissement local du sol/fond marin par la décomposition des carcasses
- [ ] Calque d'affichage *Fertilité* sur la carte

---

## Step 16 — Pathogènes, Souches évolutives & Immunité *(À faire)*

**Objectif :** Dynamiser les écosystèmes matures grâce à des vagues épidémiques naturelles régulées par la sélection génétique et l'immunité collective.

- [ ] Souches microbiennes émergentes en zone surpeuplée ou autour des carcasses (contagion, virulence, légères mutations)
- [ ] Gène d'immunité (`immunity`) avec coût métabolique permanent + immunité acquise après guérison
- [ ] Calque visuel *Épidémies* et déclenchement optionnel dans `EventsMenu`

---

## Idées hors scope v2 (Pistes ultérieures)

Conservées pour plus tard :
- Export timelapse vidéo (WebM / GIF) & chronique évolutive automatique
- Cycle Jour / Nuit & niches nocturnes
- Mode Laboratoire (espèces invasives `.species.json`, éditeur de génome, pinceaux de terrain)
