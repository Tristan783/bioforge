import type { SerializedBrain } from '../shared/types';
import type { SeededRng } from './rng';

export const BRAIN_INPUTS = 22;
export const BRAIN_HIDDEN = 12;
export const BRAIN_OUTPUTS = 6;

/**
 * Index des 22 entrées sensorielles :
 * 0: proximité herbe / plante basse [0..1]
 * 1: angle relatif herbe / plante basse [-1..1]
 * 2: proximité proie / carcasse [0..1]
 * 3: angle relatif proie / carcasse [-1..1]
 * 4: proximité danger / prédateur [0..1]
 * 5: angle relatif danger [-1..1]
 * 6: énergie normalisée [0..1]
 * 7: alerte milieu hostile / bordure [-1..1]
 * 8: inconfort thermique local [-1..1] (<0 trop froid, >0 trop chaud)
 * 9: gradient thermique avant [-1..1] (+ = plus chaud devant)
 * 10: gradient thermique latéral [-1..1] (+ = plus chaud à droite)
 * 11: pente d'altitude avant [-1..1] (+ = montée devant, - = descente)
 * 12: signal saisonnier sin (photopériode [-1..1])
 * 13: signal saisonnier cos (photopériode [-1..1])
 * 14: proximité grand buisson vivace [0..1]
 * 15: angle relatif grand buisson vivace [-1..1]
 * 16: proximité flore aquatique (algue / plancton) [0..1]
 * 17: angle relatif flore aquatique [-1..1]
 * 18: intensité phéromone verte locale [0..1]
 * 19: gradient phéromone verte (droite - gauche) [-1..1]
 * 20: intensité phéromone rouge locale [0..1]
 * 21: gradient phéromone rouge (droite - gauche) [-1..1]
 */
export const enum BrainInput {
  PlantProx = 0,
  PlantAngle = 1,
  MeatProx = 2,
  MeatAngle = 3,
  DangerProx = 4,
  DangerAngle = 5,
  Energy = 6,
  WaterAlert = 7,
  TempDiscomfort = 8,
  TempGradForward = 9,
  TempGradRight = 10,
  ElevGradForward = 11,
  SeasonSin = 12,
  SeasonCos = 13,
  BushProx = 14,
  BushAngle = 15,
  AquaPlantProx = 16,
  AquaPlantAngle = 17,
  PheroGreenHere = 18,
  PheroGreenGrad = 19,
  PheroRedHere = 20,
  PheroRedGrad = 21,
}

export const BRAIN_INPUT_LABELS: readonly string[] = [
  'Herbe (dist.)',
  'Herbe (angle)',
  'Proie/Viande (dist.)',
  'Proie/Viande (angle)',
  'Danger (dist.)',
  'Danger (angle)',
  'Énergie',
  'Milieu hostile',
  'Inconfort therm.',
  'Grad. temp. avant',
  'Grad. temp. droite',
  'Pente altitude',
  'Saison (sin)',
  'Saison (cos)',
  'Buisson (dist.)',
  'Buisson (angle)',
  'Algue/Planct. (d)',
  'Algue/Planct. (a)',
  'Phéro. V (local)',
  'Phéro. V (dir.)',
  'Phéro. R (local)',
  'Phéro. R (dir.)',
];

/**
 * Index des 6 sorties motrices :
 * 0: rotation [-1..1]
 * 1: accélération / vitesse voulue [0..1]
 * 2: volonté de mordre / manger / attaquer [-1..1]
 * 3: volonté de se reproduire [-1..1]
 * 4: émission phéromone verte (piste / attraction) [0..1]
 * 5: émission phéromone rouge (alarme / danger) [0..1]
 */
export const enum BrainOutput {
  Turn = 0,
  Thrust = 1,
  Bite = 2,
  Reproduce = 3,
  EmitGreen = 4,
  EmitRed = 5,
}

export const BRAIN_OUTPUT_LABELS: readonly string[] = [
  'Rotation',
  'Vitesse',
  'Mordre / Manger',
  'Reproduction',
  'Émettre Vert',
  'Émettre Rouge',
];

/**
 * Réseau de neurones léger (12 -> 8 -> 4) stocké en tableaux typés plats
 * pour garantir une exécution rapide en ×50 sans allocations.
 */
export interface NeuralBrain {
  /** Poids Entrées -> Cachée (12 × 8 = 96) */
  wIH: Float32Array;
  /** Biais couche cachée (8) */
  bH: Float32Array;
  /** Poids Cachée -> Sorties (8 × 4 = 32) */
  wHO: Float32Array;
  /** Biais sorties (4) */
  bO: Float32Array;
}

function clampWeight(w: number): number {
  return w < -4 ? -4 : w > 4 ? 4 : w;
}

/**
 * Initialise un cerveau hybride : léger bruit aléatoire + instincts initiaux de survie
 * (chercher la nourriture adaptée au régime, éviter l'eau profonde, fuir le danger,
 * suivre ou éviter les gradients thermiques / de pente selon `thermalBias`).
 */
export function createStarterBrain(
  diet: number,
  rng: SeededRng,
  thermalBias = 0,
  preferredPlantChannel: 'small' | 'bush' | 'aqua' = 'small',
  coastalBridge = false,
): NeuralBrain {
  const wIH = new Float32Array(BRAIN_INPUTS * BRAIN_HIDDEN);
  const bH = new Float32Array(BRAIN_HIDDEN);
  const wHO = new Float32Array(BRAIN_HIDDEN * BRAIN_OUTPUTS);
  const bO = new Float32Array(BRAIN_OUTPUTS);

  for (let h = 0; h < BRAIN_HIDDEN; h += 1) {
    const scaleIH = h >= 8 ? 0.07 : 0.22;
    const row = h * BRAIN_INPUTS;
    for (let inp = 0; inp < BRAIN_INPUTS; inp += 1) {
      wIH[row + inp] = rng.range(-scaleIH, scaleIH);
    }
    bH[h] = h >= 8 ? rng.range(-0.05, 0.05) : rng.range(-0.15, 0.15);
  }
  for (let o = 0; o < BRAIN_OUTPUTS; o += 1) {
    const row = o * BRAIN_HIDDEN;
    for (let h = 0; h < BRAIN_HIDDEN; h += 1) {
      const scaleHO = h >= 8 ? 0.07 : 0.22;
      wHO[row + h] = rng.range(-scaleHO, scaleHO);
    }
    bO[o] = rng.range(-0.1, 0.1);
  }

  const setIH = (inp: number, hid: number, val: number) => {
    wIH[hid * BRAIN_INPUTS + inp] = val;
  };
  const setHO = (hid: number, out: number, val: number) => {
    wHO[out * BRAIN_HIDDEN + hid] = val;
  };

  const plantProxInp =
    preferredPlantChannel === 'bush'
      ? BrainInput.BushProx
      : preferredPlantChannel === 'aqua'
        ? BrainInput.AquaPlantProx
        : BrainInput.PlantProx;
  const plantAngleInp =
    preferredPlantChannel === 'bush'
      ? BrainInput.BushAngle
      : preferredPlantChannel === 'aqua'
        ? BrainInput.AquaPlantAngle
        : BrainInput.PlantAngle;

  // Neurone caché 0 : orientation vers la ressource végétale de la niche fondatrice
  const plantAffinity = Math.max(0.25, 1.15 - diet);
  setIH(plantAngleInp, 0, 1.45);
  if (coastalBridge) {
    setIH(BrainInput.PlantAngle, 0, 0.55);
  }
  setHO(0, BrainOutput.Turn, 1.1 * plantAffinity);

  // Neurone caché 1 : orientation et poursuite vers viande / carcasse
  setIH(BrainInput.MeatAngle, 1, 1.6);
  setIH(BrainInput.MeatProx, 1, 0.35);
  setHO(1, BrainOutput.Turn, 1.25);
  setHO(1, BrainOutput.Thrust, 0.55);

  // Neurone caché 2 : fuite devant un danger + accélération
  setIH(BrainInput.DangerAngle, 2, -2.1);
  setIH(BrainInput.DangerProx, 2, 0.65);
  setHO(2, BrainOutput.Turn, 1.55);
  setHO(2, BrainOutput.Thrust, 0.85);

  // Neurone caché 3 : évitement des milieux hostiles / bordures
  setIH(BrainInput.WaterAlert, 3, 2.3);
  setHO(3, BrainOutput.Turn, 1.85);

  // Neurone caché 4 : exploration de base
  bH[4] = 0.55;
  setIH(plantProxInp, 4, 0.45);
  setIH(BrainInput.MeatProx, 4, 0.45);
  setHO(4, BrainOutput.Thrust, 1.1);

  // Neurone caché 5 : déclenchement de la morsure
  setIH(BrainInput.PlantProx, 5, preferredPlantChannel === 'small' ? 1.2 : 0.75);
  setIH(BrainInput.BushProx, 5, preferredPlantChannel === 'bush' ? 1.2 : 0.75);
  setIH(BrainInput.AquaPlantProx, 5, preferredPlantChannel === 'aqua' ? 1.2 : 0.75);
  setIH(BrainInput.MeatProx, 5, 1.2);
  setHO(5, BrainOutput.Bite, 1.35);

  // Neurone caché 6 : thermotaxie latérale (tourner vers une zone plus chaude/fraîche)
  bH[6] = 0;
  setIH(BrainInput.TempGradRight, 6, 1.25 * thermalBias + rng.range(-0.15, 0.15));
  setIH(BrainInput.TempDiscomfort, 6, -0.45);
  setHO(6, BrainOutput.Turn, 1.05);

  // Neurone caché 7 : réponse aux gradients avant (température + pente d'altitude)
  bH[7] = 0;
  setIH(BrainInput.TempGradForward, 7, 0.7 * thermalBias + rng.range(-0.2, 0.2));
  setIH(BrainInput.ElevGradForward, 7, -0.55 * thermalBias + rng.range(-0.2, 0.2));
  setIH(BrainInput.TempDiscomfort, 7, -0.35 * thermalBias);
  setHO(7, BrainOutput.Thrust, 0.45);

  bO[BrainOutput.Thrust] = 0.25;
  bO[BrainOutput.Bite] = 0.15;
  bO[BrainOutput.Reproduce] = 0.35;
  bO[BrainOutput.EmitGreen] = -0.35;
  bO[BrainOutput.EmitRed] = -0.35;

  return { wIH, bH, wHO, bO };
}

export function cloneBrain(b: NeuralBrain): NeuralBrain {
  return {
    wIH: new Float32Array(b.wIH),
    bH: new Float32Array(b.bH),
    wHO: new Float32Array(b.wHO),
    bO: new Float32Array(b.bO),
  };
}

/** Mute les poids et biais d'un cerveau parent selon `rate` et `strength`. */
export function mutateBrain(
  parent: NeuralBrain,
  rate: number,
  strength: number,
  rng: SeededRng,
): NeuralBrain {
  const child = cloneBrain(parent);
  const scale = strength * 1.45;

  const mutateArray = (arr: Float32Array) => {
    for (let i = 0; i < arr.length; i += 1) {
      if (rng.next() < rate) {
        const delta = (rng.next() + rng.next() - 1) * scale;
        arr[i] = clampWeight(arr[i] + delta);
      }
    }
  };

  mutateArray(child.wIH);
  mutateArray(child.bH);
  mutateArray(child.wHO);
  mutateArray(child.bO);

  return child;
}

/** Croise les poids synaptiques et biais de deux cerveaux parents puis applique des mutations douces. */
export function crossoverBrain(
  a: NeuralBrain,
  b: NeuralBrain,
  rate: number,
  strength: number,
  rng: SeededRng,
): NeuralBrain {
  const child = cloneBrain(a);

  const blendArray = (arrA: Float32Array, arrB: Float32Array, out: Float32Array) => {
    for (let i = 0; i < out.length; i += 1) {
      out[i] = rng.next() < 0.5 ? arrA[i] : arrB[i];
    }
  };

  blendArray(a.wIH, b.wIH, child.wIH);
  blendArray(a.bH, b.bH, child.bH);
  blendArray(a.wHO, b.wHO, child.wHO);
  blendArray(a.bO, b.bO, child.bO);

  return mutateBrain(child, rate, strength, rng);
}

/**
 * Évalue le réseau de neurones sans aucune allocation mémoire.
 * `outputs` reçoit : [turn (-1..1), thrust (0..1), bite (-1..1), reproduce (-1..1)].
 */
export function evaluateBrain(
  brain: NeuralBrain,
  inputs: Float32Array,
  hiddenScratch: Float32Array,
  outputs: Float32Array,
): void {
  const { wIH, bH, wHO, bO } = brain;

  // Couche cachée (activation tanh)
  for (let h = 0; h < BRAIN_HIDDEN; h += 1) {
    let sum = bH[h];
    const rowOffset = h * BRAIN_INPUTS;
    for (let i = 0; i < BRAIN_INPUTS; i += 1) {
      sum += wIH[rowOffset + i] * inputs[i];
    }
    hiddenScratch[h] = Math.tanh(sum);
  }

  // Couche de sortie
  for (let o = 0; o < BRAIN_OUTPUTS; o += 1) {
    let sum = bO[o];
    const rowOffset = o * BRAIN_HIDDEN;
    for (let h = 0; h < BRAIN_HIDDEN; h += 1) {
      sum += wHO[rowOffset + h] * hiddenScratch[h];
    }
    const act = Math.tanh(sum);
    outputs[o] =
      o === BrainOutput.Thrust || o === BrainOutput.EmitGreen || o === BrainOutput.EmitRed
        ? (act + 1) * 0.5
        : act;
  }
}

/** Distance synaptique moyenne normalisée entre deux cerveaux (pour la spéciation). */
export function brainDistance(a: NeuralBrain, b: NeuralBrain): number {
  let diffSum = 0;
  const totalWeights = a.wIH.length + a.wHO.length;

  for (let i = 0; i < a.wIH.length; i += 1) {
    diffSum += Math.abs(a.wIH[i] - b.wIH[i]);
  }
  for (let i = 0; i < a.wHO.length; i += 1) {
    diffSum += Math.abs(a.wHO[i] - b.wHO[i]);
  }

  return diffSum / (totalWeights * 1.2);
}

export function serializeBrain(brain: NeuralBrain): SerializedBrain {
  return {
    wIH: Array.from(brain.wIH),
    bH: Array.from(brain.bH),
    wHO: Array.from(brain.wHO),
    bO: Array.from(brain.bO),
  };
}

function copyIntoFloat32(src: readonly number[], expectedLength: number): Float32Array {
  const out = new Float32Array(expectedLength);
  const len = Math.min(src.length, expectedLength);
  for (let i = 0; i < len; i += 1) {
    out[i] = Number.isFinite(src[i]) ? src[i] : 0;
  }
  return out;
}

export function deserializeBrain(raw: SerializedBrain): NeuralBrain {
  return {
    wIH: copyIntoFloat32(raw.wIH, BRAIN_INPUTS * BRAIN_HIDDEN),
    bH: copyIntoFloat32(raw.bH, BRAIN_HIDDEN),
    wHO: copyIntoFloat32(raw.wHO, BRAIN_HIDDEN * BRAIN_OUTPUTS),
    bO: copyIntoFloat32(raw.bO, BRAIN_OUTPUTS),
  };
}
