import type { SeededRng } from './rng';

/**
 * Génome physique et écologique continu d'une créature.
 * Chaque trait impose des compromis énergétiques naturels.
 */
export interface Genome {
  /** Taille corporelle [3.4 .. 8.5] : endurance et force vs coût métabolique */
  size: number;
  /** Vitesse maximale [0.55 .. 1.45] : mobilité vs coût quadratique */
  maxSpeed: number;
  /** Portée de vision [40 .. 120] */
  visionRange: number;
  /** Angle total du cône de vision en radians [0.9 .. 2.8] */
  visionFov: number;
  /** Régime alimentaire continu : 0.0 (herbivore) ↔ 0.5 (omnivore) ↔ 1.0 (carnivore) */
  diet: number;
  /** Température optimale de confort en °C [-10 .. 38] */
  optimalTemp: number;
  /** Adaptation aquatique continue : 0.0 (terrestre) ↔ 0.5 (amphibien) ↔ 1.0 (aquatique) */
  aquatic: number;
  /** Teinte HSL de la lignée [0 .. 360) */
  hue: number;
}

export const GENOME_BOUNDS = {
  size: [3.4, 8.5],
  maxSpeed: [0.55, 1.45],
  visionRange: [40, 120],
  visionFov: [0.9, 2.8],
  diet: [0.0, 1.0],
  optimalTemp: [-10, 38],
  aquatic: [0.0, 1.0],
} as const;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Crée un génome initial spécialisé selon la niche fondatrice :
 * - 0 : petit herbivore agile de plaine chaude (terrestre)
 * - 1 : grand herbivore forestier / fraîcheur (terrestre)
 * - 2 : opportuniste agile / prédateur terrestre
 * - 3 : herbivore côtier / amphibien (adapté aux plages et eaux peu profondes)
 * - 4 : poisson herbivore pélagique (aquatique)
 * - 5 : prédateur marin véloce (« requin », aquatique)
 */
export function createInitialGenome(
  baseTemp: number,
  rng: SeededRng,
  speciesHue?: number,
  nicheIndex = 0,
): Genome {
  let size = rng.range(4.3, 5.4);
  let maxSpeed = rng.range(0.76, 1.04);
  let diet = rng.range(0.04, 0.2);
  let optimalTemp = baseTemp + rng.range(-3, 3);
  let aquatic = rng.range(0.02, 0.14);

  if (nicheIndex === 0) {
    size = rng.range(3.8, 4.7);
    maxSpeed = rng.range(0.9, 1.12);
    diet = rng.range(0.04, 0.16);
    optimalTemp = baseTemp + 4.5 + rng.range(-1.5, 1.5);
    aquatic = rng.range(0.02, 0.12);
  } else if (nicheIndex === 1) {
    size = rng.range(5.5, 6.6);
    maxSpeed = rng.range(0.7, 0.92);
    diet = rng.range(0.06, 0.2);
    optimalTemp = baseTemp - 5.5 + rng.range(-1.5, 1.5);
    aquatic = rng.range(0.02, 0.14);
  } else if (nicheIndex === 2) {
    size = rng.range(4.8, 5.8);
    maxSpeed = rng.range(0.96, 1.14);
    diet = rng.range(0.6, 0.74);
    optimalTemp = baseTemp + rng.range(-2, 2);
    aquatic = rng.range(0.04, 0.16);
  } else if (nicheIndex === 3) {
    // Herbivore côtier / amphibien (prêt à explorer rivages et terre côtière)
    size = rng.range(4.1, 5.2);
    maxSpeed = rng.range(0.84, 1.06);
    diet = rng.range(0.04, 0.18);
    optimalTemp = baseTemp + rng.range(-2, 2);
    aquatic = rng.range(0.58, 0.76);
  } else if (nicheIndex === 4) {
    // Poisson herbivore pélagique
    size = rng.range(4.4, 5.8);
    maxSpeed = rng.range(0.88, 1.12);
    diet = rng.range(0.03, 0.16);
    optimalTemp = baseTemp - 1.5 + rng.range(-2, 2);
    aquatic = rng.range(0.9, 0.99);
  } else if (nicheIndex === 5) {
    // Prédateur marin véloce (« requin »)
    size = rng.range(5.2, 6.3);
    maxSpeed = rng.range(1.04, 1.24);
    diet = rng.range(0.66, 0.78);
    optimalTemp = baseTemp - 1 + rng.range(-2, 2);
    aquatic = rng.range(0.9, 0.99);
  }

  return {
    size,
    maxSpeed,
    visionRange: rng.range(64, 88),
    visionFov: rng.range(1.65, 2.35),
    diet,
    optimalTemp: clamp(optimalTemp, GENOME_BOUNDS.optimalTemp[0], GENOME_BOUNDS.optimalTemp[1]),
    aquatic,
    hue: speciesHue !== undefined ? speciesHue : rng.range(20, 340),
  };
}

export function cloneGenome(g: Genome): Genome {
  return { ...g };
}

/** Applique des mutations douces et bornées sur chaque trait du génome (+ macro-mutations exploratoires rares). */
export function mutateGenome(
  parent: Genome,
  rate: number,
  strength: number,
  rng: SeededRng,
): Genome {
  const traitProb = Math.min(1, rate * 1.55);

  const mutateTrait = (val: number, min: number, max: number): number => {
    if (rng.next() > traitProb) return val;
    const span = max - min;
    const macroBoost = rng.next() < 0.07 ? 2.2 : 1.0;
    const delta = (rng.next() + rng.next() - 1) * strength * span * 0.48 * macroBoost;
    return clamp(val + delta, min, max);
  };

  return {
    size: mutateTrait(parent.size, GENOME_BOUNDS.size[0], GENOME_BOUNDS.size[1]),
    maxSpeed: mutateTrait(parent.maxSpeed, GENOME_BOUNDS.maxSpeed[0], GENOME_BOUNDS.maxSpeed[1]),
    visionRange: mutateTrait(
      parent.visionRange,
      GENOME_BOUNDS.visionRange[0],
      GENOME_BOUNDS.visionRange[1],
    ),
    visionFov: mutateTrait(
      parent.visionFov,
      GENOME_BOUNDS.visionFov[0],
      GENOME_BOUNDS.visionFov[1],
    ),
    diet: mutateTrait(parent.diet, GENOME_BOUNDS.diet[0], GENOME_BOUNDS.diet[1]),
    optimalTemp: mutateTrait(
      parent.optimalTemp,
      GENOME_BOUNDS.optimalTemp[0],
      GENOME_BOUNDS.optimalTemp[1],
    ),
    aquatic: mutateTrait(
      parent.aquatic,
      GENOME_BOUNDS.aquatic[0],
      GENOME_BOUNDS.aquatic[1],
    ),
    hue: (parent.hue + rng.range(-6, 6) + 360) % 360,
  };
}

/** Combine deux génomes compatibles par crossover génétique puis applique des mutations douces. */
export function crossoverGenome(
  a: Genome,
  b: Genome,
  rate: number,
  strength: number,
  rng: SeededRng,
): Genome {
  const mix = (va: number, vb: number): number => {
    const r = rng.next();
    if (r < 0.35) return va;
    if (r < 0.7) return vb;
    return (va + vb) * 0.5;
  };

  const aRad = (a.hue * Math.PI) / 180;
  const bRad = (b.hue * Math.PI) / 180;
  const avgHue =
    ((Math.atan2(Math.sin(aRad) + Math.sin(bRad), Math.cos(aRad) + Math.cos(bRad)) * 180) /
      Math.PI +
      360) %
    360;

  const blended: Genome = {
    size: mix(a.size, b.size),
    maxSpeed: mix(a.maxSpeed, b.maxSpeed),
    visionRange: mix(a.visionRange, b.visionRange),
    visionFov: mix(a.visionFov, b.visionFov),
    diet: mix(a.diet, b.diet),
    optimalTemp: mix(a.optimalTemp, b.optimalTemp),
    aquatic: mix(a.aquatic, b.aquatic),
    hue: avgHue,
  };

  return mutateGenome(blended, rate, strength, rng);
}

/** Calcule une distance génétique normalisée entre deux génomes (utile pour la spéciation). */
export function genomeDistance(a: Genome, b: Genome): number {
  const dSize = Math.abs(a.size - b.size) / (GENOME_BOUNDS.size[1] - GENOME_BOUNDS.size[0]);
  const dSpeed =
    Math.abs(a.maxSpeed - b.maxSpeed) / (GENOME_BOUNDS.maxSpeed[1] - GENOME_BOUNDS.maxSpeed[0]);
  const dVision =
    Math.abs(a.visionRange - b.visionRange) /
    (GENOME_BOUNDS.visionRange[1] - GENOME_BOUNDS.visionRange[0]);
  const dFov =
    Math.abs(a.visionFov - b.visionFov) /
    (GENOME_BOUNDS.visionFov[1] - GENOME_BOUNDS.visionFov[0]);
  const dDiet = Math.abs(a.diet - b.diet);
  const dTemp =
    Math.abs(a.optimalTemp - b.optimalTemp) /
    (GENOME_BOUNDS.optimalTemp[1] - GENOME_BOUNDS.optimalTemp[0]);
  const dAquatic = Math.abs(a.aquatic - b.aquatic);

  return (
    dSize * 0.18 +
    dSpeed * 0.13 +
    dVision * 0.09 +
    dFov * 0.06 +
    dDiet * 0.2 +
    dTemp * 0.1 +
    dAquatic * 0.24
  );
}
