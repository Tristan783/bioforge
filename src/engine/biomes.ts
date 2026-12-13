import { BiomeId } from '../shared/types';

export interface BiomeLocomotion {
  /** Multiplicateur de vitesse dans ce biome */
  speedMult: number;
  /** Multiplicateur de coût énergétique de déplacement dans ce biome */
  energyMult: number;
  /** Indique si ce biome est physiologiquement hostile (ex. terrestre au large ou poisson échoué) */
  hostile: boolean;
}

export interface HabitatProfileEntry {
  label: string;
  speedPct: number;
  efficiencyPct: number;
  hostile: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Calcule la mobilité et l'efficacité énergétique d'une créature dans un biome donné
 * selon son gène `aquatic` [0..1] et sa température optimale `optimalTemp` [°C].
 *
 * Courbes asymétriques :
 * - En eau profonde, un aquatique pur nage plus vite (> 1.0) et à moindre coût (< 0.7) qu'un terrestre sur terre.
 * - Sur terre (et neige), un aquatique pur est très ralenti et très coûteux.
 * - Sur les biomes tempérés (plaines/forêts), l'écart lié à `optimalTemp` est très faible,
 *   mais il devient décisif dans la neige, les montagnes et les déserts.
 */
export function getBiomeLocomotion(
  biome: BiomeId,
  aquatic: number,
  optimalTemp: number,
): BiomeLocomotion {
  const a = clamp(aquatic, 0, 1);
  const invA = 1 - a;
  const a15 = a * Math.sqrt(a);
  const invA15 = invA * Math.sqrt(invA);
  const invA2 = invA * invA;

  // Compromis généraliste rapide (sans exp/pow) : pic de pénalité autour de a = 0.5
  const dMid = (a - 0.5) * 3.2;
  const dMidSq = dMid * dMid;
  const midPenalty = dMidSq >= 1 ? 0 : (1 - dMidSq) * (1 - dMidSq);

  if (biome === BiomeId.DeepWater) {
    return {
      speedMult: Math.max(0.16, 0.18 + 1.0 * a15 - midPenalty * 0.16),
      energyMult: 0.56 + 5.2 * invA2 + midPenalty * 0.85,
      hostile: a < 0.35,
    };
  }

  if (biome === BiomeId.ShallowWater) {
    return {
      speedMult: 0.4 + 0.68 * a - midPenalty * 0.14,
      energyMult: 0.75 + 1.9 * invA15 + midPenalty * 0.35,
      hostile: false,
    };
  }

  if (biome === BiomeId.Beach) {
    return {
      speedMult: Math.max(0.15, 1.0 - a15 * 0.85 - midPenalty * 0.18),
      energyMult: 1.0 + a15 * 4.2 + midPenalty * 0.65,
      hostile: a > 0.75,
    };
  }

  const landMobility = Math.max(0.12, 0.14 + 0.86 * invA15 - midPenalty * 0.16);
  const aquaticLandCost = a15 * 5.8 + midPenalty * 0.95;
  const hostile = a > 0.65;

  if (biome === BiomeId.Snow) {
    const coldAdapt = clamp((18 - optimalTemp) / 22, 0, 1);
    const landSpeed = 0.42 + 0.54 * coldAdapt;
    const landEnergy = 2.45 - 1.4 * coldAdapt;
    return {
      speedMult: landMobility * landSpeed,
      energyMult: landEnergy + aquaticLandCost,
      hostile,
    };
  }

  if (biome === BiomeId.Mountain) {
    const coldAdapt = clamp((18 - optimalTemp) / 22, 0, 1);
    const landSpeed = 0.52 + 0.38 * coldAdapt;
    const landEnergy = 2.05 - 0.95 * coldAdapt;
    return {
      speedMult: landMobility * landSpeed,
      energyMult: landEnergy + aquaticLandCost,
      hostile,
    };
  }

  if (biome === BiomeId.Desert) {
    const heatAdapt = clamp((optimalTemp - 10) / 20, 0, 1);
    const landSpeed = 0.62 + 0.38 * heatAdapt;
    const landEnergy = 1.95 - 0.95 * heatAdapt;
    return {
      speedMult: landMobility * landSpeed,
      energyMult: landEnergy + aquaticLandCost,
      hostile,
    };
  }

  // Plaines, forêts, forêts denses : différence thermique très légère sur la locomotion
  const tempTiny = 1 - Math.min(0.06, Math.abs(optimalTemp - 16) * 0.002);
  return {
    speedMult: landMobility * tempTiny,
    energyMult: 1.0 + aquaticLandCost,
    hostile,
  };
}

/** Retourne un profil synthétique lisible par milieu pour l'inspecteur de créature. */
export function getHabitatProfile(aquatic: number, optimalTemp: number): HabitatProfileEntry[] {
  const entries: { label: string; biome: BiomeId }[] = [
    { label: 'Terre', biome: BiomeId.Plains },
    { label: 'Eau', biome: BiomeId.DeepWater },
    { label: 'Neige', biome: BiomeId.Snow },
    { label: 'Désert', biome: BiomeId.Desert },
  ];

  return entries.map(({ label, biome }) => {
    const loco = getBiomeLocomotion(biome, aquatic, optimalTemp);
    return {
      label,
      speedPct: Math.round(loco.speedMult * 100),
      efficiencyPct: Math.round((1 / Math.max(0.2, loco.energyMult)) * 100),
      hostile: loco.hostile,
    };
  });
}
