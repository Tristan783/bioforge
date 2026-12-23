import {
  BiomeId,
  CARCASS_STRIDE,
  CREATURE_STRIDE,
  MAP_SIZE_DIMENSIONS,
  type BiteEffect,
  type ClimateModifiers,
  type DietCounts,
  type InspectedCreatureDetail,
  type SeasonState,
  type SerializedCarcass,
  type SerializedCreature,
  type SerializedSpeciesRecord,
  type SimulationConfig,
  type TerrainData,
} from '../shared/types';
import { getBiomeLocomotion } from './biomes';
import {
  BRAIN_HIDDEN,
  BRAIN_INPUTS,
  BRAIN_MEMORY_SIZE,
  BRAIN_OUTPUTS,
  BrainInput,
  BrainOutput,
  createStarterBrain,
  crossoverBrain,
  deserializeBrain,
  evaluateBrain,
  mutateBrain,
  serializeBrain,
  updateMemoryState,
  type NeuralBrain,
} from './brain';
import {
  cloneGenome,
  createInitialGenome,
  crossoverGenome,
  mutateGenome,
  type Genome,
} from './genome';
import type { PheromoneGrid } from './pheromones';
import type { PlantSystem } from './plants';
import type { SeededRng } from './rng';
import { SpatialGrid } from './spatialGrid';
import { SpeciesRegistry } from './species';

export interface Creature {
  id: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  /** Énergie interne (capacité max proportionnelle à la taille) */
  energy: number;
  maxEnergy: number;
  age: number;
  maxAge: number;
  swimPhase: number;
  reproCooldown: number;
  attackCooldown: number;
  genome: Genome;
  brain: NeuralBrain;
  speciesId: number;
  generation: number;
  offspringCount: number;
  /** Nombre de congénères (même espèce) proches au dernier tick */
  nearbyKinCount: number;
  /** Mémoire interne récurrente multi-échelles (courte, moyenne, longue) */
  memory: Float32Array;
  /** Dernières entrées/activations cachées/sorties mémorisées pour l'inspecteur neuronal (Step 5) */
  lastInputs: Float32Array;
  lastHidden: Float32Array;
  lastOutputs: Float32Array;
}

export interface Carcass {
  x: number;
  y: number;
  energy: number;
  maxEnergy: number;
}

const CARCASS_DECAY_PER_TICK = 0.00038;
const BITE_EFFECT_DURATION_TICKS = 18;
const MAX_BITE_EFFECTS = 24;
const SOCIAL_GROUP_RADIUS = 60;
const SOCIAL_GROUP_RADIUS_SQ = SOCIAL_GROUP_RADIUS * SOCIAL_GROUP_RADIUS;

export function computeHerdDefenseMult(preyKinCount: number): number {
  return 1 - Math.min(0.25, Math.max(0, preyKinCount) * 0.08);
}

export function computePackAttackMult(attackerKinCount: number): number {
  return 1 + Math.min(0.25, Math.max(0, attackerKinCount) * 0.125);
}

function normalizeAngle(a: number): number {
  let res = a;
  while (res > Math.PI) res -= Math.PI * 2;
  while (res < -Math.PI) res += Math.PI * 2;
  return res;
}

function getBiomeAt(terrain: TerrainData, x: number, y: number): BiomeId {
  const col = Math.min(terrain.cols - 1, Math.max(0, Math.floor(x / terrain.cellSize)));
  const row = Math.min(terrain.rows - 1, Math.max(0, Math.floor(y / terrain.cellSize)));
  return terrain.biomes[row * terrain.cols + col] as BiomeId;
}

function getCellIndexAt(terrain: TerrainData, x: number, y: number): number {
  const col = Math.min(terrain.cols - 1, Math.max(0, Math.floor(x / terrain.cellSize)));
  const row = Math.min(terrain.rows - 1, Math.max(0, Math.floor(y / terrain.cellSize)));
  return row * terrain.cols + col;
}

function isHabitableLand(biome: BiomeId): boolean {
  return (
    biome === BiomeId.Plains ||
    biome === BiomeId.Forest ||
    biome === BiomeId.DenseForest ||
    biome === BiomeId.Beach ||
    biome === BiomeId.Desert
  );
}

/** Capacité de réserves énergétiques proportionnelle à la masse corporelle (stratégie K). */
export function computeMaxEnergy(size: number): number {
  return 0.55 + Math.pow(size / 4.8, 2.35) * 1.1;
}

/** Longévité accrue pour les grands organismes. */
function computeMaxAge(size: number, rng: SeededRng): number {
  return Math.round(rng.int(10500, 15500) * (0.72 + (size / 5.0) * 0.42));
}

/**
 * Rendement nutritionnel selon le type de plante et la taille corporelle.
 * Retourne 0 si la ressource terrestre est physiquement inaccessible pour cette taille :
 * - kind=0 (herbes/baies basses) : réservées aux petits/moyens (size < 6.0)
 * - kind=1 (grands buissons/arbres vivaces) : réservés aux moyens/grands (size >= 4.7)
 * - kind=2 (plantes arides/côtières) : accessibles à toutes les tailles
 * - kind=3 (algues côtières) & kind=4 (plancton/varech marin) : accessibles à quiconque y accède
 */
export function computePlantGainFactor(size: number, kind: 0 | 1 | 2 | 3 | 4): number {
  if (kind === 1) {
    if (size < 4.7) return 0;
    const t = Math.min(1, (size - 4.7) / 1.6);
    return 0.38 + t * 0.66;
  }
  if (kind === 2) {
    return 0.6;
  }
  if (kind === 3) {
    return 0.58;
  }
  if (kind === 4) {
    return 0.68;
  }
  if (size >= 6.0) return 0;
  if (size <= 4.8) {
    return 0.52;
  }
  const fade = 1 - (size - 4.8) / 1.2;
  return 0.18 + fade * 0.34;
}

/**
 * Système évolutif des créatures (Step 4 — 100 % pur et déterministe).
 * Boucles d'indexation sans allocation pour tenir ×50 de façon fluide,
 * compromis digestifs concaves (herbivores vs carnivores) et niches fondatrices.
 */
export class CreatureSystem {
  private creatures: Creature[] = [];
  private carcasses: Carcass[] = [];
  private biteEffects: BiteEffect[] = [];
  private plantGrid: SpatialGrid;
  private carcassGrid: SpatialGrid;
  private creatureGrid: SpatialGrid;
  private species = new SpeciesRegistry();
  private maxCreatures: number;
  private landCap = 0;
  private waterCap = 0;
  private nextId = 1;

  private activeSpeciesCount = 0;
  private maxGeneration = 1;
  private dietCounts: DietCounts = { herbivores: 0, omnivores: 0, carnivores: 0 };
  private sexualBirthCount = 0;
  private asexualBirthCount = 0;

  constructor(terrain: TerrainData, config: SimulationConfig, rng: SeededRng) {
    const worldW = terrain.cols * terrain.cellSize;
    const worldH = terrain.rows * terrain.cellSize;
    this.plantGrid = new SpatialGrid(worldW, worldH, 36);
    this.carcassGrid = new SpatialGrid(worldW, worldH, 36);
    this.creatureGrid = new SpatialGrid(worldW, worldH, 36);
    this.maxCreatures = MAP_SIZE_DIMENSIONS[config.mapSize].maxCreatures;
    this.computeHabitatCaps(terrain);

    this.spawnWave(terrain, config, config.initialCreatures, 0, rng);
    this.refreshMetrics(0);
  }

  get count(): number {
    return this.creatures.length;
  }

  get carcassCount(): number {
    return this.carcasses.length;
  }

  get activeSpecies(): number {
    return this.activeSpeciesCount;
  }

  get totalSpecies(): number {
    return this.species.totalCount;
  }

  get highestGeneration(): number {
    return this.maxGeneration;
  }

  get currentDietCounts(): DietCounts {
    return this.dietCounts;
  }

  get sexualBirths(): number {
    return this.sexualBirthCount;
  }

  get asexualBirths(): number {
    return this.asexualBirthCount;
  }

  get speciesRegistry(): SpeciesRegistry {
    return this.species;
  }

  get list(): readonly Creature[] {
    return this.creatures;
  }

  get carcassList(): readonly Carcass[] {
    return this.carcasses;
  }

  getRecentBiteEffects(currentTick: number): BiteEffect[] {
    const out: BiteEffect[] = [];
    for (let i = 0; i < this.biteEffects.length; i += 1) {
      const ev = this.biteEffects[i];
      if (currentTick >= ev.tick && currentTick - ev.tick <= BITE_EFFECT_DURATION_TICKS) {
        out.push({ ...ev });
      }
    }
    return out;
  }

  private pushBiteEffect(effect: BiteEffect): void {
    this.biteEffects.push(effect);
    if (this.biteEffects.length > MAX_BITE_EFFECTS) {
      this.biteEffects.splice(0, this.biteEffects.length - MAX_BITE_EFFECTS);
    }
  }

  private computeHabitatCaps(terrain: TerrainData): void {
    let landCount = 0;
    let waterCount = 0;
    for (let i = 0; i < terrain.biomes.length; i += 1) {
      const b = terrain.biomes[i] as BiomeId;
      if (b === BiomeId.DeepWater || b === BiomeId.ShallowWater) {
        waterCount += 1;
      } else if (isHabitableLand(b)) {
        landCount += 1;
      }
    }
    const total = landCount + waterCount;
    let landRatio = 0.5;
    if (landCount > 0 && waterCount > 0) {
      landRatio = Math.min(0.6, Math.max(0.4, landCount / total));
    } else if (landCount > 0) {
      landRatio = 0.85;
    } else if (waterCount > 0) {
      landRatio = 0.15;
    }
    this.landCap = Math.round(this.maxCreatures * landRatio);
    this.waterCap = this.maxCreatures - this.landCap;
  }

  private spawnWave(
    terrain: TerrainData,
    config: SimulationConfig,
    targetCount: number,
    tick: number,
    rng: SeededRng,
  ): void {
    const { cols, cellSize } = terrain;
    const clampedTarget = Math.min(this.maxCreatures, Math.max(0, targetCount));
    if (clampedTarget <= 0) return;

    const landCells: number[] = [];
    const fertileLandCells: number[] = [];
    const fallbackLandCells: number[] = [];
    const shallowCells: number[] = [];
    const deepCells: number[] = [];

    for (let idx = 0; idx < terrain.biomes.length; idx += 1) {
      const b = terrain.biomes[idx] as BiomeId;
      if (isHabitableLand(b)) {
        landCells.push(idx);
        if (b === BiomeId.Plains || b === BiomeId.Forest || b === BiomeId.DenseForest) {
          fertileLandCells.push(idx);
        }
      } else if (b === BiomeId.ShallowWater) {
        shallowCells.push(idx);
      } else if (b === BiomeId.DeepWater) {
        deepCells.push(idx);
      } else {
        fallbackLandCells.push(idx);
      }
    }

    const landPool = landCells.length > 0 ? landCells : fallbackLandCells;
    const waterPool =
      deepCells.length > 0 || shallowCells.length > 0
        ? [...shallowCells, ...deepCells]
        : landPool;
    const coastalPool = shallowCells.length > 0 ? shallowCells : waterPool;
    const allCells = landPool.length > 0 ? landPool : waterPool;
    if (allCells.length === 0) return;

    const origin = config.lifeOrigin ?? 'mixed';
    const initialFauna = config.initialFauna ?? 'complete';
    const niches =
      initialFauna === 'herbivores'
        ? origin === 'land'
          ? [0, 1]
          : origin === 'ocean'
            ? [3, 4]
            : [0, 1, 4]
        : origin === 'land'
          ? [0, 1, 2]
          : origin === 'ocean'
            ? [3, 4, 5]
            : [0, 1, 2, 4, 5];

    const baseHue = rng.range(0, 360);
    const founderSpeciesIds: number[] = [];
    for (let s = 0; s < niches.length; s += 1) {
      const niche = niches[s];
      const spHue = (baseHue + s * (360 / niches.length) + rng.range(-10, 10) + 360) % 360;
      const g = createInitialGenome(config.baseTemperature, rng, spHue, niche);
      const thermalBias = niche === 0 ? 0.8 : niche === 1 ? -0.8 : 0;
      const plantChannel = niche === 1 ? 'bush' : niche >= 3 ? 'aqua' : 'small';
      const b = createStarterBrain(g.diet, rng, thermalBias, plantChannel, niche === 3);
      const sp = this.species.createSpecies(null, g, b, spHue, tick, rng);
      sp.livingCount = 0;
      founderSpeciesIds.push(sp.id);
    }

    for (let i = 0; i < clampedTarget; i += 1) {
      let nicheSlot = 0;
      if (initialFauna === 'herbivores') {
        if (origin === 'land' || origin === 'ocean') {
          nicheSlot = i % 2;
        } else {
          // Mode mixte herbivores seuls : ~60 % sur terre (0, 1), ~40 % en mer (4)
          const isMarine = i % 5 >= 3;
          nicheSlot = isMarine ? 2 : i % 2;
        }
      } else if (origin === 'land' || origin === 'ocean') {
        nicheSlot = i % 10 === 9 ? 2 : i % 2;
      } else {
        // Mode mixte : ~60 % sur terre (0, 1, 2), ~40 % en mer (4 herbivore, 5 requin)
        const isMarine = i % 5 >= 3;
        if (isMarine) {
          nicheSlot = i % 15 === 14 ? 4 : 3;
        } else {
          nicheSlot = i % 10 === 7 ? 2 : i % 2;
        }
      }

      const niche = niches[nicheSlot];
      const spId = founderSpeciesIds[nicheSlot];
      const sp = this.species.getById(spId)!;
      const targetTemp = sp.founderGenome.optimalTemp;
      const pool =
        niche === 3
          ? coastalPool
          : niche >= 4
            ? waterPool
            : niche === 2 && fertileLandCells.length > 0
              ? fertileLandCells
              : landPool.length > 0
                ? landPool
                : waterPool;

      // Choisit la meilleure cellule parmi 3 candidates selon le confort thermique de la niche
      let bestCellIdx = pool[Math.floor(rng.next() * pool.length)];
      let bestTempDiff = Math.abs(terrain.temperature[bestCellIdx] - targetTemp);
      for (let k = 0; k < 2; k += 1) {
        const cand = pool[Math.floor(rng.next() * pool.length)];
        const diff = Math.abs(terrain.temperature[cand] - targetTemp);
        if (diff < bestTempDiff) {
          bestTempDiff = diff;
          bestCellIdx = cand;
        }
      }

      const col = bestCellIdx % cols;
      const row = Math.floor(bestCellIdx / cols);
      const x = (col + 0.2 + rng.next() * 0.6) * cellSize;
      const y = (row + 0.2 + rng.next() * 0.6) * cellSize;

      const genome = mutateGenome(sp.founderGenome, 0.22, 0.12, rng);
      genome.hue = (sp.hue + rng.range(-6, 6) + 360) % 360;
      const brain = mutateBrain(sp.founderBrain, 0.1, 0.1, rng);
      const maxEnergy = computeMaxEnergy(genome.size);

      sp.totalBorn += 1;

      this.creatures.push({
        id: this.nextId++,
        x,
        y,
        angle: rng.range(-Math.PI, Math.PI),
        speed: 0.4,
        energy: maxEnergy * rng.range(0.58, 0.8),
        maxEnergy,
        age: rng.int(0, 400),
        maxAge: computeMaxAge(genome.size, rng),
        swimPhase: rng.range(0, Math.PI * 2),
        reproCooldown: rng.int(110, 260),
        attackCooldown: 0,
        genome,
        brain,
        speciesId: sp.id,
        generation: 1,
        offspringCount: 0,
        nearbyKinCount: 0,
        memory: new Float32Array(BRAIN_MEMORY_SIZE),
        lastInputs: new Float32Array(BRAIN_INPUTS),
        lastHidden: new Float32Array(BRAIN_HIDDEN),
        lastOutputs: new Float32Array(BRAIN_OUTPUTS),
      });
    }
  }

  private refreshMetrics(tick: number): void {
    this.activeSpeciesCount = this.species.syncLivingCounts(this.creatures, tick);

    let maxGen = 1;
    let herbs = 0;
    let omnis = 0;
    let carns = 0;

    for (let i = 0; i < this.creatures.length; i += 1) {
      const c = this.creatures[i];
      if (c.generation > maxGen) maxGen = c.generation;
      if (c.genome.diet < 0.35) {
        herbs += 1;
      } else if (c.genome.diet <= 0.65) {
        omnis += 1;
      } else {
        carns += 1;
      }
    }

    this.maxGeneration = maxGen;
    this.dietCounts = { herbivores: herbs, omnivores: omnis, carnivores: carns };
  }

  /** Fait avancer toutes les créatures, les interactions, les phéromones et la spéciation d'un tick. */
  update(
    terrain: TerrainData,
    plants: PlantSystem,
    pheromones: PheromoneGrid,
    rng: SeededRng,
    season: SeasonState,
    config: SimulationConfig,
    tick: number,
    climate?: ClimateModifiers,
  ): void {
    const worldW = terrain.cols * terrain.cellSize;
    const worldH = terrain.rows * terrain.cellSize;
    const margin = terrain.cellSize * 1.5;
    const climateTempDelta = climate?.tempDelta ?? 0;
    const seasonalOnly = season.temperatureOffset - climateTempDelta;
    const hasImpactWinter =
      climate?.activeEvents.some((ev) => ev.type === 'impact_winter') ?? false;

    // 1. Indexation spatiale (plantes, carcasses, créatures)
    this.plantGrid.clear();
    const plantList = plants.list;
    for (let i = 0; i < plantList.length; i += 1) {
      const p = plantList[i];
      const edible = p.kind === 1 ? p.energy >= 0.28 : p.energy > 0.04;
      if (edible) {
        this.plantGrid.insert(p.x, p.y, i);
      }
    }

    this.carcassGrid.clear();
    for (let i = 0; i < this.carcasses.length; i += 1) {
      const car = this.carcasses[i];
      if (car.energy > 0) {
        this.carcassGrid.insert(car.x, car.y, i);
      }
    }

    this.creatureGrid.clear();
    for (let i = 0; i < this.creatures.length; i += 1) {
      const c = this.creatures[i];
      if (c.energy > 0) {
        this.creatureGrid.insert(c.x, c.y, i);
      }
    }

    const pGridCols = this.plantGrid.cols;
    const pGridRows = this.plantGrid.rows;
    const pGridCell = this.plantGrid.cellSize;
    const pBuckets = this.plantGrid.buckets;

    const carGridCols = this.carcassGrid.cols;
    const carGridRows = this.carcassGrid.rows;
    const carGridCell = this.carcassGrid.cellSize;
    const carBuckets = this.carcassGrid.buckets;

    const cGridCols = this.creatureGrid.cols;
    const cGridRows = this.creatureGrid.rows;
    const cGridCell = this.creatureGrid.cellSize;
    const cBuckets = this.creatureGrid.buckets;

    const creatures = this.creatures;
    const initialCount = creatures.length;
    let landLiving = 0;
    let waterLiving = 0;
    let landPredators = 0;
    let waterPredators = 0;
    let landPrey = 0;
    let waterPrey = 0;
    for (let i = 0; i < initialCount; i += 1) {
      const c = creatures[i];
      if (c.energy <= 0) continue;
      if (c.genome.aquatic >= 0.5) {
        waterLiving += 1;
        if (c.genome.diet >= 0.35) waterPredators += 1;
        else waterPrey += 1;
      } else {
        landLiving += 1;
        if (c.genome.diet >= 0.35) landPredators += 1;
        else landPrey += 1;
      }
    }

    for (let i = 0; i < initialCount; i += 1) {
      const c = creatures[i];
      if (c.energy <= 0) continue;

      c.age += 1;
      if (c.reproCooldown > 0) c.reproCooldown -= 1;
      if (c.attackCooldown > 0) c.attackCooldown -= 1;

      const g = c.genome;
      const visionRange = g.visionRange;
      const visionSq = visionRange * visionRange;
      const halfFov = g.visionFov * 0.5;
      const closeSenseSq = g.size * g.size * 2.2;

      // 2. Perception sensorielle : bordure du monde ou milieu hostile devant soi
      const lookDist = g.size * 2.6 + 5;
      const cosA = Math.cos(c.angle);
      const sinA = Math.sin(c.angle);
      const aheadX = c.x + cosA * lookDist;
      const aheadY = c.y + sinA * lookDist;
      const isHostileAt = (px: number, py: number): boolean => {
        if (px < margin || px > worldW - margin || py < margin || py > worldH - margin) {
          return true;
        }
        return getBiomeLocomotion(getBiomeAt(terrain, px, py), g.aquatic, g.optimalTemp).hostile;
      };
      const aheadBlocked = isHostileAt(aheadX, aheadY);

      let waterAlert = 0;
      if (aheadBlocked) {
        const leftA = c.angle - 0.85;
        const rightA = c.angle + 0.85;
        const leftOk = !isHostileAt(c.x + Math.cos(leftA) * lookDist, c.y + Math.sin(leftA) * lookDist);
        const rightOk = !isHostileAt(c.x + Math.cos(rightA) * lookDist, c.y + Math.sin(rightA) * lookDist);

        if (leftOk && !rightOk) waterAlert = -1;
        else if (rightOk && !leftOk) waterAlert = 1;
        else waterAlert = i % 2 === 0 ? 1 : -1;
      }

      // 3. Perception séparée des 3 canaux de plantes (herbes/basses, grands buissons, flore aquatique)
      let bestSmallIdx = -1;
      let bestSmallDistSq = visionSq;
      let bestSmallScore = 0;
      let bestSmallRelAngle = 0;

      let bestBushIdx = -1;
      let bestBushDistSq = visionSq;
      let bestBushScore = 0;
      let bestBushRelAngle = 0;

      let bestAquaIdx = -1;
      let bestAquaDistSq = visionSq;
      let bestAquaScore = 0;
      let bestAquaRelAngle = 0;

      if (g.diet < 0.52 && c.energy < c.maxEnergy * 0.92) {
        const minCol = Math.max(0, Math.floor((c.x - visionRange) / pGridCell));
        const maxCol = Math.min(pGridCols - 1, Math.floor((c.x + visionRange) / pGridCell));
        const minRow = Math.max(0, Math.floor((c.y - visionRange) / pGridCell));
        const maxRow = Math.min(pGridRows - 1, Math.floor((c.y + visionRange) / pGridCell));

        for (let row = minRow; row <= maxRow; row += 1) {
          const rowOff = row * pGridCols;
          for (let col = minCol; col <= maxCol; col += 1) {
            const bucket = pBuckets[rowOff + col];
            for (let b = 0; b < bucket.length; b += 1) {
              const pIdx = bucket[b];
              const p = plantList[pIdx];
              const edible = p.kind === 1 ? p.energy >= 0.28 : p.energy > 0.04;
              if (!edible) continue;
              const gainFactor = computePlantGainFactor(g.size, p.kind);
              if (gainFactor <= 0) continue;
              const dx = p.x - c.x;
              const dy = p.y - c.y;
              const d2 = dx * dx + dy * dy;
              if (d2 >= visionSq) continue;
              const rel = normalizeAngle(Math.atan2(dy, dx) - c.angle);
              if (Math.abs(rel) <= halfFov || d2 < closeSenseSq) {
                const dist = Math.sqrt(d2);
                const avail = p.kind === 1 ? p.energy - 0.1 : p.energy;
                const score = (avail * gainFactor) / (dist + 14);
                if (p.kind === 1) {
                  if (score > bestBushScore) {
                    bestBushScore = score;
                    bestBushDistSq = d2;
                    bestBushIdx = pIdx;
                    bestBushRelAngle = rel;
                  }
                } else if (p.kind >= 3) {
                  if (score > bestAquaScore) {
                    bestAquaScore = score;
                    bestAquaDistSq = d2;
                    bestAquaIdx = pIdx;
                    bestAquaRelAngle = rel;
                  }
                } else if (score > bestSmallScore) {
                  bestSmallScore = score;
                  bestSmallDistSq = d2;
                  bestSmallIdx = pIdx;
                  bestSmallRelAngle = rel;
                }
              }
            }
          }
        }
      }

      // 4. Perception des carcasses par odorat 360° longue portée (adaptée aux cartes moyennes/grandes)
      const scentRange = visionRange * 2.4;
      let bestCarcassIdx = -1;
      let bestCarcassDistSq = scentRange * scentRange;
      let bestCarcassRelAngle = 0;

      if (g.diet >= 0.16 && c.energy < c.maxEnergy * 0.92) {
        if (this.carcasses.length <= 64) {
          for (let carIdx = 0; carIdx < this.carcasses.length; carIdx += 1) {
            const car = this.carcasses[carIdx];
            if (car.energy <= 0) continue;
            const dx = car.x - c.x;
            const dy = car.y - c.y;
            const d2 = dx * dx + dy * dy;
            if (d2 >= bestCarcassDistSq) continue;
            bestCarcassDistSq = d2;
            bestCarcassIdx = carIdx;
            bestCarcassRelAngle = normalizeAngle(Math.atan2(dy, dx) - c.angle);
          }
        } else {
          const minCol = Math.max(0, Math.floor((c.x - scentRange) / carGridCell));
          const maxCol = Math.min(carGridCols - 1, Math.floor((c.x + scentRange) / carGridCell));
          const minRow = Math.max(0, Math.floor((c.y - scentRange) / carGridCell));
          const maxRow = Math.min(carGridRows - 1, Math.floor((c.y + scentRange) / carGridCell));

          for (let row = minRow; row <= maxRow; row += 1) {
            const rowOff = row * carGridCols;
            for (let col = minCol; col <= maxCol; col += 1) {
              const bucket = carBuckets[rowOff + col];
              for (let b = 0; b < bucket.length; b += 1) {
                const carIdx = bucket[b];
                const car = this.carcasses[carIdx];
                if (car.energy <= 0) continue;
                const dx = car.x - c.x;
                const dy = car.y - c.y;
                const d2 = dx * dx + dy * dy;
                if (d2 >= bestCarcassDistSq) continue;
                bestCarcassDistSq = d2;
                bestCarcassIdx = carIdx;
                bestCarcassRelAngle = normalizeAngle(Math.atan2(dy, dx) - c.angle);
              }
            }
          }
        }
      }

      // 5. Perception des autres créatures : proies trophiques & prédateurs (boucle directe)
      const isAquaticParent = g.aquatic >= 0.5;
      const habitatLiving = isAquaticParent ? waterLiving : landLiving;
      const otherLiving = isAquaticParent ? landLiving : waterLiving;
      const habitatPreds = isAquaticParent ? waterPredators : landPredators;
      const habitatPrey = isAquaticParent ? waterPrey : landPrey;
      const predCrowded = g.diet >= 0.35 && habitatPreds > Math.max(5, habitatPrey * 0.42);
      const huntEnergyCap = predCrowded ? 0.65 : 0.8;

      const starvingCannibal = c.energy < c.maxEnergy * 0.2 && g.diet > 0.78;
      const myPower = g.size * (0.65 + g.diet * 0.75);
      const canHunt = g.diet >= 0.36 && c.energy < c.maxEnergy * huntEnergyCap;
      const preyDetectRange = canHunt
        ? visionRange * (1 + Math.max(0, g.diet - 0.35) * 1.15)
        : visionRange;
      const preyDetectSq = preyDetectRange * preyDetectRange;
      const closeCreatureSq = g.size * g.size * 4;

      let bestPreyIdx = -1;
      let bestPreyDistSq = preyDetectSq;
      let bestPreyRelAngle = 0;

      let bestDangerDistSq = visionSq;
      let bestDangerRelAngle = 0;
      let hasDanger = false;

      let bestKinDistSq = visionSq;
      let bestKinRelAngle = 0;
      let hasKin = false;
      let nearbyKinCount = 0;

      {
        const queryRange = canHunt ? preyDetectRange : visionRange;
        const minCol = Math.max(0, Math.floor((c.x - queryRange) / cGridCell));
        const maxCol = Math.min(cGridCols - 1, Math.floor((c.x + queryRange) / cGridCell));
        const minRow = Math.max(0, Math.floor((c.y - queryRange) / cGridCell));
        const maxRow = Math.min(cGridRows - 1, Math.floor((c.y + queryRange) / cGridCell));

        for (let row = minRow; row <= maxRow; row += 1) {
          const rowOff = row * cGridCols;
          for (let col = minCol; col <= maxCol; col += 1) {
            const bucket = cBuckets[rowOff + col];
            for (let b = 0; b < bucket.length; b += 1) {
              const otherIdx = bucket[b];
              if (otherIdx === i) continue;
              const other = creatures[otherIdx];
              if (other.energy <= 0) continue;

              const dx = other.x - c.x;
              const dy = other.y - c.y;
              const d2 = dx * dx + dy * dy;
              if (d2 >= preyDetectSq) continue;

              // Congénères (même espèce) : perception 360° de proximité pour bancs, troupeaux et meutes
              if (other.speciesId === c.speciesId && d2 < visionSq) {
                if (d2 <= SOCIAL_GROUP_RADIUS_SQ) {
                  nearbyKinCount += 1;
                }
                if (d2 < bestKinDistSq) {
                  bestKinDistSq = d2;
                  bestKinRelAngle = normalizeAngle(Math.atan2(dy, dx) - c.angle);
                  hasKin = true;
                }
              }

              const rel = normalizeAngle(Math.atan2(dy, dx) - c.angle);
              if (Math.abs(rel) > halfFov && d2 > closeCreatureSq) continue;

              const otherPower = other.genome.size * (0.65 + other.genome.diet * 0.75);

              // Danger : prédateur de niveau trophique supérieur (reste borné à visionSq)
              if (
                d2 < visionSq &&
                other.genome.diet >= 0.36 &&
                other.genome.diet > g.diet + 0.18 &&
                otherPower >= myPower * 0.62
              ) {
                if (d2 < bestDangerDistSq) {
                  bestDangerDistSq = d2;
                  bestDangerRelAngle = rel;
                  hasDanger = true;
                }
              }

              // Proie : créature de niveau trophique inférieur, proie blessée/opportuniste
              // ou famine extrême sur une autre espèce
              const isTrophicPrey = other.genome.diet < g.diet - 0.18;
              const isOpportunisticPrey =
                g.diet >= 0.45 &&
                other.energy < other.maxEnergy * 0.35 &&
                other.speciesId !== c.speciesId;
              const isEmergencyPrey = starvingCannibal && other.speciesId !== c.speciesId;
              if (
                canHunt &&
                (isTrophicPrey || isOpportunisticPrey || isEmergencyPrey) &&
                myPower >= otherPower * 0.62
              ) {
                if (d2 < bestPreyDistSq) {
                  bestPreyDistSq = d2;
                  bestPreyIdx = otherIdx;
                  bestPreyRelAngle = rel;
                }
              }
            }
          }
        }
      }

      // Cible carnée la plus proche (carcasse ou proie vivante)
      let meatProx = 0;
      let meatAngle = 0;
      const preferCarcass =
        bestCarcassIdx >= 0 && (bestPreyIdx < 0 || bestCarcassDistSq <= bestPreyDistSq);
      if (preferCarcass) {
        meatProx = 1 - Math.sqrt(bestCarcassDistSq) / scentRange;
        meatAngle = bestCarcassRelAngle / Math.PI;
      } else if (bestPreyIdx >= 0) {
        meatProx = 1 - Math.sqrt(bestPreyDistSq) / preyDetectRange;
        meatAngle = bestPreyRelAngle / Math.PI;
      }

      const cellIdx = getCellIndexAt(terrain, c.x, c.y);
      const localTemp = terrain.temperature[cellIdx] + season.temperatureOffset;

      // Sonde les gradients locaux (température avant/droite et pente d'altitude avant)
      const gradProbe = terrain.cellSize * 2.5;
      const idxAhead = getCellIndexAt(terrain, c.x + cosA * gradProbe, c.y + sinA * gradProbe);
      const idxBehind = getCellIndexAt(terrain, c.x - cosA * gradProbe, c.y - sinA * gradProbe);
      const idxRight = getCellIndexAt(terrain, c.x - sinA * gradProbe, c.y + cosA * gradProbe);
      const idxLeft = getCellIndexAt(terrain, c.x + sinA * gradProbe, c.y - cosA * gradProbe);

      // 6. Évaluation du cerveau neuronal (18 entrées dont 3 canaux plantes et photopériode)
      const inputs = c.lastInputs;
      inputs[BrainInput.PlantProx] =
        bestSmallIdx >= 0 ? 1 - Math.sqrt(bestSmallDistSq) / visionRange : 0;
      inputs[BrainInput.PlantAngle] = bestSmallIdx >= 0 ? bestSmallRelAngle / Math.PI : 0;
      inputs[BrainInput.MeatProx] = meatProx;
      inputs[BrainInput.MeatAngle] = meatAngle;
      inputs[BrainInput.DangerProx] = hasDanger
        ? 1 - Math.sqrt(bestDangerDistSq) / visionRange
        : 0;
      inputs[BrainInput.DangerAngle] = hasDanger ? bestDangerRelAngle / Math.PI : 0;
      inputs[BrainInput.Energy] = Math.min(1, c.energy / c.maxEnergy);
      inputs[BrainInput.WaterAlert] = waterAlert;
      inputs[BrainInput.TempDiscomfort] = Math.max(
        -1,
        Math.min(1, (localTemp - g.optimalTemp) / 20),
      );
      inputs[BrainInput.TempGradForward] = Math.max(
        -1,
        Math.min(1, (terrain.temperature[idxAhead] - terrain.temperature[idxBehind]) / 4.0),
      );
      inputs[BrainInput.TempGradRight] = Math.max(
        -1,
        Math.min(1, (terrain.temperature[idxRight] - terrain.temperature[idxLeft]) / 4.0),
      );
      inputs[BrainInput.ElevGradForward] = Math.max(
        -1,
        Math.min(1, (terrain.elevation[idxAhead] - terrain.elevation[idxBehind]) / 0.12),
      );
      const seasonRad = season.yearProgress * Math.PI * 2;
      inputs[BrainInput.SeasonSin] = Math.sin(seasonRad);
      inputs[BrainInput.SeasonCos] = Math.cos(seasonRad);
      inputs[BrainInput.BushProx] =
        bestBushIdx >= 0 ? 1 - Math.sqrt(bestBushDistSq) / visionRange : 0;
      inputs[BrainInput.BushAngle] = bestBushIdx >= 0 ? bestBushRelAngle / Math.PI : 0;
      inputs[BrainInput.AquaPlantProx] =
        bestAquaIdx >= 0 ? 1 - Math.sqrt(bestAquaDistSq) / visionRange : 0;
      inputs[BrainInput.AquaPlantAngle] = bestAquaIdx >= 0 ? bestAquaRelAngle / Math.PI : 0;

      c.nearbyKinCount = nearbyKinCount;

      const pheroSample = pheromones.sampleDirection(c.x, c.y, cosA, sinA, g.size * 2.5 + 10);
      inputs[BrainInput.PheroGreenHere] = pheroSample.greenHere;
      inputs[BrainInput.PheroGreenGrad] = pheroSample.greenGrad;
      inputs[BrainInput.PheroRedHere] = pheroSample.redHere;
      inputs[BrainInput.PheroRedGrad] = pheroSample.redGrad;

      inputs[BrainInput.KinProx] = hasKin ? 1 - Math.sqrt(bestKinDistSq) / visionRange : 0;
      inputs[BrainInput.KinAngle] = hasKin ? bestKinRelAngle / Math.PI : 0;
      inputs[BrainInput.KinDensity] = Math.min(1, nearbyKinCount / 5);

      inputs[BrainInput.MemShort] = c.memory[0];
      inputs[BrainInput.MemMid] = c.memory[1];
      inputs[BrainInput.MemLong] = c.memory[2];

      evaluateBrain(c.brain, inputs, c.lastHidden, c.lastOutputs);
      updateMemoryState(c.memory, c.lastOutputs);

      const turnOut = c.lastOutputs[BrainOutput.Turn];
      const thrustOut = c.lastOutputs[BrainOutput.Thrust];
      const biteOut = c.lastOutputs[BrainOutput.Bite];
      const reproOut = c.lastOutputs[BrainOutput.Reproduce];
      const emitGreenOut = c.lastOutputs[BrainOutput.EmitGreen];
      const emitRedOut = c.lastOutputs[BrainOutput.EmitRed];

      // 7. Pilotage, pointe de vitesse de chasse et physique terrain
      const agility = 0.21 * (5.0 / g.size);
      c.angle += turnOut * Math.min(0.28, agility);
      if (aheadBlocked && waterAlert !== 0) {
        c.angle += waterAlert * 0.14;
      }
      c.angle = normalizeAngle(c.angle);

      const currentBiome = terrain.biomes[cellIdx] as BiomeId;
      const loco = getBiomeLocomotion(currentBiome, g.aquatic, g.optimalTemp);
      const terrainSpeedMult = loco.speedMult;
      const terrainEnergyMult = loco.energyMult;

      const huntBurst =
        canHunt && bestPreyIdx >= 0 && meatProx > 0.12
          ? 1.13 + Math.max(0, g.diet - 0.36) * 0.24
          : 1.0;
      const fleeBurst = hasDanger ? 1.15 : 1.0;
      const speedBurst = Math.max(huntBurst, fleeBurst);
      const desiredSpeed = g.maxSpeed * speedBurst * (0.03 + 0.97 * thrustOut) * terrainSpeedMult;
      c.speed += (desiredSpeed - c.speed) * 0.3;

      // Zéro mur physique terre/eau ; rebond doux sur les 4 bordures extérieures de la carte
      let nextX = c.x + Math.cos(c.angle) * c.speed;
      let nextY = c.y + Math.sin(c.angle) * c.speed;
      let bounced = false;
      let vx = Math.cos(c.angle);
      let vy = Math.sin(c.angle);
      if (nextX < margin) {
        nextX = margin;
        vx = Math.abs(vx);
        bounced = true;
      } else if (nextX > worldW - margin) {
        nextX = worldW - margin;
        vx = -Math.abs(vx);
        bounced = true;
      }
      if (nextY < margin) {
        nextY = margin;
        vy = Math.abs(vy);
        bounced = true;
      } else if (nextY > worldH - margin) {
        nextY = worldH - margin;
        vy = -Math.abs(vy);
        bounced = true;
      }
      if (bounced) {
        c.angle = normalizeAngle(Math.atan2(vy, vx));
      }
      c.x = nextX;
      c.y = nextY;

      c.swimPhase = (c.swimPhase + (0.08 + c.speed * 0.34)) % (Math.PI * 2);

      // 8. Courbes trophiques à plateau neutre + partitionnement thermique
      const wantsBite = biteOut > -0.15;
      const thermalMatch = Math.max(0.55, 1.08 - Math.abs(localTemp - g.optimalTemp) * 0.028);
      const plantDiet = Math.max(0, g.diet - 0.22) / 0.48;
      const plantEfficiency =
        g.diet >= 0.7 ? 0 : Math.pow(Math.max(0, 1 - plantDiet), 1.1) * thermalMatch;
      const meatEfficiency =
        g.diet <= 0.12 ? 0 : Math.pow(Math.min(1, (g.diet - 0.12) / 0.7), 0.62);

      // 8a. Plante : mange le candidat le plus proche parmi les 3 canaux végétaux à portée
      if (wantsBite && g.diet < 0.52) {
        const eatRangeSq = (g.size + 3.2) * (g.size + 3.2);
        let chosenIdx = -1;
        let chosenDistSq = eatRangeSq;

        if (bestSmallIdx >= 0 && bestSmallDistSq <= chosenDistSq) {
          chosenDistSq = bestSmallDistSq;
          chosenIdx = bestSmallIdx;
        }
        if (bestBushIdx >= 0 && bestBushDistSq <= chosenDistSq) {
          chosenDistSq = bestBushDistSq;
          chosenIdx = bestBushIdx;
        }
        if (bestAquaIdx >= 0 && bestAquaDistSq <= chosenDistSq) {
          chosenIdx = bestAquaIdx;
        }

        if (chosenIdx >= 0) {
          const targetPlant = plantList[chosenIdx];
          const plantKind = targetPlant ? targetPlant.kind : 0;
          const gainFactor = computePlantGainFactor(g.size, plantKind);
          if (gainFactor > 0) {
            const harvested = plants.consumePlant(chosenIdx);
            if (harvested > 0) {
              c.energy = Math.min(c.maxEnergy, c.energy + harvested * gainFactor * plantEfficiency);
            }
          }
        }
      }

      // 8b. Carcasse (charognards / omnivores / carnivores)
      if (bestCarcassIdx >= 0 && wantsBite && g.diet >= 0.16) {
        const carRange = g.size + 4.2;
        if (bestCarcassDistSq <= carRange * carRange) {
          const car = this.carcasses[bestCarcassIdx];
          if (car.energy > 0) {
            const biteAmount = Math.min(car.energy, 0.52);
            car.energy -= biteAmount;
            c.energy = Math.min(c.maxEnergy, c.energy + biteAmount * 1.15 * meatEfficiency);
          }
        }
      }

      // 8c. Chasse / Prédation sur proie vivante (progressive dès diet >= 0.36)
      if (bestPreyIdx >= 0 && canHunt && c.attackCooldown <= 0 && wantsBite) {
        const prey = creatures[bestPreyIdx];
        const attackRange = g.size + prey.genome.size + 3.0;
        if (prey.energy > 0 && bestPreyDistSq <= attackRange * attackRange) {
          const huntFactor = Math.min(1, Math.max(0.22, (g.diet - 0.3) / 0.58));
          const packMult = computePackAttackMult(c.nearbyKinCount);
          const herdMult = computeHerdDefenseMult(prey.nearbyKinCount);
          const damage =
            (0.3 + g.diet * 0.46) *
            (g.size / 4.8) *
            (0.55 + 0.45 * huntFactor) *
            packMult *
            herdMult;
          const drained = Math.min(prey.energy, damage);
          prey.energy -= damage;
          const killed = prey.energy <= 0;
          const tissueBonus = (killed ? 0.34 : 0.09) * (prey.genome.size / 4.8);
          c.energy = Math.min(
            c.maxEnergy,
            c.energy + (drained + tissueBonus) * 0.78 * meatEfficiency,
          );
          c.attackCooldown = Math.round((predCrowded ? 102 : 78) - g.diet * 16);
          this.pushBiteEffect({
            x: prey.x,
            y: prey.y,
            tick,
            killed,
          });
        }
      }

      // 9. Métabolisme continu (taille + vitesse + vision + milieu + économie au repos + inconfort thermique)
      const sizeFactor = Math.pow(g.size / 4.8, 1.18);
      const speedRatio = Math.min(1, c.speed / Math.max(0.1, g.maxSpeed));
      const restFactor = 0.45 + 0.55 * Math.pow(speedRatio, 0.7);
      const hostileBasePenalty = loco.hostile
        ? 1 + (terrainEnergyMult - 1) * 0.55
        : Math.max(0.82, Math.min(1.05, terrainEnergyMult));
      const dietMetab = 1 + Math.max(0, g.diet - 0.55) * 0.18;
      const baseCost =
        0.00031 * sizeFactor * dietMetab * restFactor * hostileBasePenalty;
      const moveCost = 0.00052 * c.speed * c.speed * sizeFactor * terrainEnergyMult;
      const visionCost = 0.00003 * (g.visionRange / 72);
      const isWaterBiome = currentBiome === BiomeId.DeepWater || currentBiome === BiomeId.ShallowWater;
      const effectiveLocalTemp = isWaterBiome
        ? terrain.temperature[cellIdx] + seasonalOnly * 0.3 + climateTempDelta * 0.7
        : localTemp;
      const tempGap = Math.max(0, Math.abs(effectiveLocalTemp - g.optimalTemp) - 7);
      const coldRestRelief =
        effectiveLocalTemp < g.optimalTemp
          ? 1 - 0.4 * Math.max(0, 1 - speedRatio / 0.35)
          : 1;
      const crisisThermalMult = isWaterBiome && Math.abs(climateTempDelta) >= 6 ? 1.38 : 1.0;
      const thermalCost = tempGap * 0.000032 * coldRestRelief * crisisThermalMult;
      const marineCrisisStress =
        isWaterBiome && (hasImpactWinter || Math.abs(climateTempDelta) >= 8)
          ? (Math.max(0, Math.abs(climateTempDelta) - 7) * 0.000028 +
              (hasImpactWinter ? 0.0001 : 0)) *
            c.maxEnergy
          : 0;

      let pheroEmitCost = 0;
      const greenEmit = emitGreenOut > 0.55 ? (emitGreenOut - 0.55) * 0.45 : 0;
      const redEmit = emitRedOut > 0.55 ? (emitRedOut - 0.55) * 0.45 : 0;
      if (greenEmit > 0 || redEmit > 0) {
        pheromones.deposit(c.x, c.y, greenEmit, redEmit);
        pheroEmitCost = (greenEmit + redEmit) * 0.00004;
      }

      c.energy -= baseCost + moveCost + visionCost + thermalCost + marineCrisisStress + pheroEmitCost;

      // 10. Reproduction hybride r/K : crossover sexué prioritaire (y compris espèces proches) vs repli asexué rare
      const sizeReproScale = 0.75 + Math.pow(g.size / 4.8, 1.45) * 0.55;
      const reproThreshold =
        c.maxEnergy * (0.54 + Math.max(0, g.diet - 0.35) * 0.18 + (predCrowded ? 0.14 : 0));
      const fallbackThreshold = c.maxEnergy * Math.min(0.98, 0.95 + g.diet * 0.02);
      const pioneerFallback = g.diet >= 0.28 ? c.maxEnergy * 0.8 : fallbackThreshold;
      const cooldownTicks = Math.round((270 + Math.max(0, g.diet - 0.4) * 260) * sizeReproScale);

      const habitatCap = isAquaticParent ? this.waterCap : this.landCap;
      const effectiveCap =
        otherLiving < 5 ? Math.round(this.maxCreatures * 0.85) : habitatCap;
      const roleCap = g.diet < 0.35 ? Math.round(effectiveCap * 0.8) : effectiveCap;
      const predCap = Math.max(
        6,
        Math.min(Math.round(effectiveCap * 0.25), Math.round(habitatPrey * 0.35) + 3),
      );
      const canReproByCap =
        creatures.length < this.maxCreatures &&
        (g.diet >= 0.35
          ? habitatLiving < effectiveCap && habitatPreds < predCap
          : habitatLiving < roleCap);

      if (
        c.energy >= reproThreshold &&
        c.reproCooldown <= 0 &&
        canReproByCap &&
        (reproOut > -0.35 || c.energy >= pioneerFallback)
      ) {
        // Chercher un partenaire compatible : même espèce ou espèce proche (sauf grand écart morpho/écologique)
        let mate: Creature | null = null;
        const mateRadius = g.size * 7.5 + 85 + (isWaterBiome ? 25 : 0) + (g.diet >= 0.36 ? 90 : 0);
        let bestMateDistSq = mateRadius * mateRadius;
        const mMinCol = Math.max(0, Math.floor((c.x - mateRadius) / cGridCell));
        const mMaxCol = Math.min(cGridCols - 1, Math.floor((c.x + mateRadius) / cGridCell));
        const mMinRow = Math.max(0, Math.floor((c.y - mateRadius) / cGridCell));
        const mMaxRow = Math.min(cGridRows - 1, Math.floor((c.y + mateRadius) / cGridCell));

        for (let row = mMinRow; row <= mMaxRow; row += 1) {
          const rowOff = row * cGridCols;
          for (let col = mMinCol; col <= mMaxCol; col += 1) {
            const bucket = cBuckets[rowOff + col];
            for (let b = 0; b < bucket.length; b += 1) {
              const other = creatures[bucket[b]];
              if (
                other === c ||
                other.energy < other.maxEnergy * 0.42 ||
                other.reproCooldown > 0 ||
                other.lastOutputs[BrainOutput.Reproduce] <= -0.75
              ) {
                continue;
              }
              const dx = other.x - c.x;
              const dy = other.y - c.y;
              const d2 = dx * dx + dy * dy;
              if (d2 >= bestMateDistSq) continue;
              const compatible =
                Math.abs(g.diet - other.genome.diet) <= 0.2 &&
                (other.speciesId === c.speciesId ||
                  (Math.abs(g.size - other.genome.size) <= 2.4 &&
                    Math.abs(g.aquatic - other.genome.aquatic) <= 0.48));
              if (compatible) {
                bestMateDistSq = d2;
                mate = other;
              }
            }
          }
        }

        let childEnergy = 0;
        let childGenome: Genome | null = null;
        let childBrain: NeuralBrain | null = null;
        let baseSpeciesId = c.speciesId;
        let baseGeneration = c.generation;

        if (mate) {
          // Crossover sexué : coût énergétique partagé et avantageux
          const contribA = c.energy * 0.27;
          const contribB = mate.energy * 0.27;
          childEnergy = contribA + contribB;
          c.energy *= 0.72;
          mate.energy *= 0.72;
          c.reproCooldown = cooldownTicks;
          mate.reproCooldown = Math.round(cooldownTicks * 0.85);
          c.offspringCount += 1;
          mate.offspringCount += 1;

          childGenome = crossoverGenome(g, mate.genome, config.mutationRate, config.mutationStrength, rng);
          childBrain = crossoverBrain(c.brain, mate.brain, config.mutationRate, config.mutationStrength, rng);
          baseSpeciesId = c.energy >= mate.energy ? c.speciesId : mate.speciesId;
          baseGeneration = Math.max(c.generation, mate.generation);
          this.sexualBirthCount += 1;
        } else if (
          c.energy >= pioneerFallback &&
          rng.next() < (creatures.length < 16 ? 0.05 : g.diet >= 0.28 ? 0.012 : 0.0018)
        ) {
          // Repli asexué d'urgence rare et coûteux : moteur pionnier de spéciation si aucun partenaire
          childEnergy = c.energy * 0.32;
          c.energy *= 0.36;
          c.reproCooldown = Math.round(cooldownTicks * 2.4);
          c.offspringCount += 1;

          const exploreStrength = Math.min(0.6, config.mutationStrength * 1.35);
          childGenome = mutateGenome(g, config.mutationRate, exploreStrength, rng);
          childBrain = mutateBrain(c.brain, config.mutationRate, exploreStrength, rng);
          this.asexualBirthCount += 1;
        }

        if (childGenome && childBrain) {
          const childSpeciesId = this.species.registerBirth(
            baseSpeciesId,
            childGenome,
            childBrain,
            tick,
            rng,
          );
          const childMaxEnergy = computeMaxEnergy(childGenome.size);

          const spawnAngle = normalizeAngle(c.angle + Math.PI + rng.range(-0.35, 0.35));
          const offset = (g.size + childGenome.size) * 0.75;
          const cx = Math.min(worldW - margin, Math.max(margin, c.x + Math.cos(spawnAngle) * offset));
          const cy = Math.min(worldH - margin, Math.max(margin, c.y + Math.sin(spawnAngle) * offset));
          const childHostile = getBiomeLocomotion(
            getBiomeAt(terrain, cx, cy),
            childGenome.aquatic,
            childGenome.optimalTemp,
          ).hostile;

          creatures.push({
            id: this.nextId++,
            x: childHostile ? c.x : cx,
            y: childHostile ? c.y : cy,
            angle: rng.range(-Math.PI, Math.PI),
            speed: 0.3,
            energy: Math.min(childMaxEnergy, childEnergy),
            maxEnergy: childMaxEnergy,
            age: 0,
            maxAge: computeMaxAge(childGenome.size, rng),
            swimPhase: rng.range(0, Math.PI * 2),
            reproCooldown: cooldownTicks,
            attackCooldown: 12,
            genome: childGenome,
            brain: childBrain,
            speciesId: childSpeciesId,
            generation: baseGeneration + 1,
            offspringCount: 0,
            nearbyKinCount: 0,
            memory: new Float32Array(BRAIN_MEMORY_SIZE),
            lastInputs: new Float32Array(BRAIN_INPUTS),
            lastHidden: new Float32Array(BRAIN_HIDDEN),
            lastOutputs: new Float32Array(BRAIN_OUTPUTS),
          });
          if (childGenome.aquatic >= 0.5) {
            waterLiving += 1;
            if (childGenome.diet >= 0.35) waterPredators += 1;
            else waterPrey += 1;
          } else {
            landLiving += 1;
            if (childGenome.diet >= 0.35) landPredators += 1;
            else landPrey += 1;
          }
        }
      }
    }

    // 11. Balayage des morts et dépôt des carcasses
    let writeIdx = 0;
    for (let i = 0; i < creatures.length; i += 1) {
      const c = creatures[i];
      if (c.energy > 0 && c.age < c.maxAge) {
        creatures[writeIdx++] = c;
      } else {
        const carcassEnergy = Math.max(0, c.energy) * 0.6 + 0.55 * (c.genome.size / 4.8);
        this.carcasses.push({
          x: c.x,
          y: c.y,
          energy: carcassEnergy,
          maxEnergy: carcassEnergy,
        });
      }
    }
    creatures.length = writeIdx;

    // 11b. Purge des effets visuels de morsure expirés
    let effectWrite = 0;
    for (let i = 0; i < this.biteEffects.length; i += 1) {
      const ev = this.biteEffects[i];
      if (tick - ev.tick <= BITE_EFFECT_DURATION_TICKS) {
        this.biteEffects[effectWrite++] = ev;
      }
    }
    this.biteEffects.length = effectWrite;

    // 12. Compacter les plantes consommées et décomposer les carcasses
    plants.compactConsumed();

    let carcassWrite = 0;
    for (let i = 0; i < this.carcasses.length; i += 1) {
      const car = this.carcasses[i];
      car.energy -= CARCASS_DECAY_PER_TICK;
      if (car.energy > 0) {
        this.carcasses[carcassWrite++] = car;
      }
    }
    this.carcasses.length = carcassWrite;

    // 13. Repeuplement pionnier automatique si activé et population éteinte
    if (this.creatures.length === 0 && config.autoReseed && config.initialCreatures > 0) {
      const pioneerCount = Math.min(24, Math.max(12, Math.floor(config.initialCreatures * 0.4)));
      this.spawnWave(terrain, config, pioneerCount, tick, rng);
    }

    // 14. Mise à jour des compteurs d'espèces, générations et régimes
    this.refreshMetrics(tick);
  }

  /** Retourne la fiche complète et les poids neuronaux d'une créature inspectée. */
  getInspectedDetail(creatureId: number): InspectedCreatureDetail | null {
    for (let i = 0; i < this.creatures.length; i += 1) {
      const c = this.creatures[i];
      if (c.id === creatureId && c.energy > 0) {
        const sp = this.species.getById(c.speciesId);
        return {
          id: c.id,
          x: c.x,
          y: c.y,
          speciesId: c.speciesId,
          speciesName: sp?.name ?? `Espèce #${c.speciesId}`,
          speciesHue: sp?.hue ?? c.genome.hue,
          generation: c.generation,
          age: c.age,
          maxAge: c.maxAge,
          energy: c.energy,
          maxEnergy: c.maxEnergy,
          speed: c.speed,
          offspringCount: c.offspringCount,
          size: c.genome.size,
          maxSpeed: c.genome.maxSpeed,
          visionRange: c.genome.visionRange,
          visionFov: c.genome.visionFov,
          diet: c.genome.diet,
          optimalTemp: c.genome.optimalTemp,
          aquatic: c.genome.aquatic,
          nearbyKinCount: c.nearbyKinCount,
          memory: Array.from(c.memory),
          inputs: Array.from(c.lastInputs),
          hidden: Array.from(c.lastHidden),
          outputs: Array.from(c.lastOutputs),
          wIH: Array.from(c.brain.wIH),
          wHO: Array.from(c.brain.wHO),
        };
      }
    }
    return null;
  }

  /** Calcule les moyennes génétiques de la population vivante pour les courbes d'évolution. */
  getGeneticAverages(): {
    avgSize: number;
    avgSpeed: number;
    avgVision: number;
    avgDiet: number;
    avgAquatic: number;
  } {
    const n = this.creatures.length;
    if (n === 0) {
      return { avgSize: 0, avgSpeed: 0, avgVision: 0, avgDiet: 0, avgAquatic: 0 };
    }
    let sumSize = 0;
    let sumSpeed = 0;
    let sumVision = 0;
    let sumDiet = 0;
    let sumAquatic = 0;
    for (let i = 0; i < n; i += 1) {
      const g = this.creatures[i].genome;
      sumSize += g.size;
      sumSpeed += g.maxSpeed;
      sumVision += g.visionRange;
      sumDiet += g.diet;
      sumAquatic += g.aquatic;
    }
    return {
      avgSize: sumSize / n,
      avgSpeed: sumSpeed / n,
      avgVision: sumVision / n,
      avgDiet: sumDiet / n,
      avgAquatic: sumAquatic / n,
    };
  }

  /**
   * Empaquette les créatures :
   * [x, y, angle, size, energyRatio, hue, swimPhase, diet, id, visionRange, visionFov, aquatic, speciesId] × N
   */
  packCreatureBuffer(): Float32Array {
    const buf = new Float32Array(this.creatures.length * CREATURE_STRIDE);
    for (let i = 0; i < this.creatures.length; i += 1) {
      const c = this.creatures[i];
      const base = i * CREATURE_STRIDE;
      buf[base] = c.x;
      buf[base + 1] = c.y;
      buf[base + 2] = c.angle;
      buf[base + 3] = c.genome.size;
      buf[base + 4] = Math.max(0, Math.min(1, c.energy / c.maxEnergy));
      buf[base + 5] = c.genome.hue;
      buf[base + 6] = c.swimPhase;
      buf[base + 7] = c.genome.diet;
      buf[base + 8] = c.id;
      buf[base + 9] = c.genome.visionRange;
      buf[base + 10] = c.genome.visionFov;
      buf[base + 11] = c.genome.aquatic;
      buf[base + 12] = c.speciesId;
    }
    return buf;
  }

  /** Empaquette les carcasses : [x, y, decayRatio] × M */
  packCarcassBuffer(): Float32Array {
    const buf = new Float32Array(this.carcasses.length * CARCASS_STRIDE);
    for (let i = 0; i < this.carcasses.length; i += 1) {
      const car = this.carcasses[i];
      const base = i * CARCASS_STRIDE;
      buf[base] = car.x;
      buf[base + 1] = car.y;
      buf[base + 2] = Math.max(0, Math.min(1, car.energy / car.maxEnergy));
    }
    return buf;
  }

  serialize(): {
    nextId: number;
    items: SerializedCreature[];
    carcasses: SerializedCarcass[];
    species: { nextId: number; items: SerializedSpeciesRecord[] };
  } {
    return {
      nextId: this.nextId,
      items: this.creatures.map((c) => ({
        id: c.id,
        x: c.x,
        y: c.y,
        angle: c.angle,
        speed: c.speed,
        energy: c.energy,
        maxEnergy: c.maxEnergy,
        age: c.age,
        maxAge: c.maxAge,
        swimPhase: c.swimPhase,
        reproCooldown: c.reproCooldown,
        attackCooldown: c.attackCooldown,
        genome: cloneGenome(c.genome),
        brain: serializeBrain(c.brain),
        speciesId: c.speciesId,
        generation: c.generation,
        offspringCount: c.offspringCount,
        nearbyKinCount: c.nearbyKinCount,
        memory: Array.from(c.memory),
        lastInputs: Array.from(c.lastInputs),
        lastHidden: Array.from(c.lastHidden),
        lastOutputs: Array.from(c.lastOutputs),
      })),
      carcasses: this.carcasses.map((car) => ({
        x: car.x,
        y: car.y,
        energy: car.energy,
        maxEnergy: car.maxEnergy,
      })),
      species: this.species.serialize(),
    };
  }

  restore(
    terrain: TerrainData,
    config: SimulationConfig,
    data: {
      nextId: number;
      items: SerializedCreature[];
      carcasses: SerializedCarcass[];
      species: { nextId: number; items: SerializedSpeciesRecord[] };
      birthStats?: { sexual: number; asexual: number };
    },
    tick: number,
  ): void {
    const worldW = terrain.cols * terrain.cellSize;
    const worldH = terrain.rows * terrain.cellSize;
    this.plantGrid = new SpatialGrid(worldW, worldH, 36);
    this.carcassGrid = new SpatialGrid(worldW, worldH, 36);
    this.creatureGrid = new SpatialGrid(worldW, worldH, 36);
    this.maxCreatures = MAP_SIZE_DIMENSIONS[config.mapSize].maxCreatures;
    this.computeHabitatCaps(terrain);

    this.species.restore(data.species);
    this.nextId = data.nextId;
    this.biteEffects = [];
    this.sexualBirthCount = data.birthStats?.sexual ?? 0;
    this.asexualBirthCount = data.birthStats?.asexual ?? 0;

    const toFloat32 = (src: readonly number[] | undefined, len: number): Float32Array => {
      const out = new Float32Array(len);
      if (!src) return out;
      const n = Math.min(src.length, len);
      for (let i = 0; i < n; i += 1) {
        out[i] = Number.isFinite(src[i]) ? src[i] : 0;
      }
      return out;
    };

    this.creatures = data.items.map((raw) => ({
      id: raw.id,
      x: raw.x,
      y: raw.y,
      angle: raw.angle,
      speed: raw.speed,
      energy: raw.energy,
      maxEnergy: raw.maxEnergy,
      age: raw.age,
      maxAge: raw.maxAge,
      swimPhase: raw.swimPhase,
      reproCooldown: raw.reproCooldown,
      attackCooldown: raw.attackCooldown,
      genome: cloneGenome(raw.genome),
      brain: deserializeBrain(raw.brain),
      speciesId: raw.speciesId,
      generation: raw.generation,
      offspringCount: raw.offspringCount,
      nearbyKinCount: raw.nearbyKinCount ?? 0,
      memory: toFloat32(raw.memory, BRAIN_MEMORY_SIZE),
      lastInputs: toFloat32(raw.lastInputs, BRAIN_INPUTS),
      lastHidden: toFloat32(raw.lastHidden, BRAIN_HIDDEN),
      lastOutputs: toFloat32(raw.lastOutputs, BRAIN_OUTPUTS),
    }));

    this.carcasses = data.carcasses.map((car) => ({
      x: car.x,
      y: car.y,
      energy: car.energy,
      maxEnergy: car.maxEnergy,
    }));

    this.refreshMetrics(tick);
  }

  /**
   * Applique les effets d'un impact de météore :
   * - mort instantanée + carcasses dans le cœur du cratère (<= 0.85 * radius)
   * - souffle et blessures dans la couronne périphérique (<= 1.35 * radius)
   */
  applyMeteorImpact(
    terrain: TerrainData,
    x: number,
    y: number,
    radius: number,
    tick: number,
  ): number {
    const worldW = terrain.cols * terrain.cellSize;
    const worldH = terrain.rows * terrain.cellSize;
    const margin = terrain.cellSize * 1.5;
    const innerR = radius * 0.72;
    const outerR = radius * 1.3;
    const outerR2 = outerR * outerR;

    const creatures = this.creatures;
    let writeIdx = 0;
    let killed = 0;

    for (let i = 0; i < creatures.length; i += 1) {
      const c = creatures[i];
      const dx = c.x - x;
      const dy = c.y - y;
      const d2 = dx * dx + dy * dy;

      if (d2 <= outerR2) {
        const dist = Math.sqrt(d2);
        if (dist <= innerR) {
          const carcassEnergy = Math.max(0.12, c.energy * 0.55 + 0.14 * (c.genome.size / 5.0));
          this.carcasses.push({
            x: c.x,
            y: c.y,
            energy: carcassEnergy,
            maxEnergy: carcassEnergy,
          });
          killed += 1;
          continue;
        }

        // Onde de choc périphérique : blessure + projection radiale
        c.energy -= c.maxEnergy * 0.25;
        if (c.energy <= 0) {
          const carcassEnergy = 0.14 * (c.genome.size / 5.0);
          this.carcasses.push({
            x: c.x,
            y: c.y,
            energy: carcassEnergy,
            maxEnergy: carcassEnergy,
          });
          killed += 1;
          continue;
        }
        const push = ((outerR - dist) / Math.max(1, outerR - innerR)) * 18;
        const nx = dist > 1e-4 ? dx / dist : 1;
        const ny = dist > 1e-4 ? dy / dist : 0;
        c.x = Math.min(worldW - margin, Math.max(margin, c.x + nx * push));
        c.y = Math.min(worldH - margin, Math.max(margin, c.y + ny * push));
      }

      creatures[writeIdx++] = c;
    }

    creatures.length = writeIdx;
    if (killed > 0) {
      this.refreshMetrics(tick);
    }
    return killed;
  }

  /**
   * Pousse et blesse les créatures prises dans la vague d'un tsunami :
   * - basses terres : fort impact sur les terrestres
   * - zone côtière peu profonde : déferlement violent bousculant poissons et amphibiens
   * - eau profonde (crête du front) : turbulence modérée et dérive des bancs
   */
  applyTsunami(
    terrain: TerrainData,
    sampleWave: (x: number, y: number) => { strength: number; pushX: number; pushY: number },
    effectiveSeaLevel: number,
    tick: number,
  ): number {
    const worldW = terrain.cols * terrain.cellSize;
    const worldH = terrain.rows * terrain.cellSize;
    const margin = terrain.cellSize * 1.5;
    const maxLandElev = effectiveSeaLevel + 0.14;
    const minShallowElev = effectiveSeaLevel - 0.14;

    const creatures = this.creatures;
    let writeIdx = 0;
    let killed = 0;

    for (let i = 0; i < creatures.length; i += 1) {
      const c = creatures[i];
      const cellIdx = getCellIndexAt(terrain, c.x, c.y);
      const elev = terrain.elevation[cellIdx];

      if (elev < maxLandElev) {
        const wave = sampleWave(c.x, c.y);
        if (wave.strength > 0.05) {
          const pushDist = wave.strength * (2.6 + (1 - c.genome.aquatic * 0.45) * 2.2);
          c.x = Math.min(worldW - margin, Math.max(margin, c.x + wave.pushX * pushDist));
          c.y = Math.min(worldH - margin, Math.max(margin, c.y + wave.pushY * pushDist));

          let damage = 0;
          if (elev >= effectiveSeaLevel && c.genome.aquatic < 0.55) {
            const landVuln = 1 - c.genome.aquatic / 0.55;
            damage = wave.strength * landVuln * 0.0065 * c.maxEnergy;
          } else if (elev >= minShallowElev && wave.strength > 0.2) {
            damage = wave.strength * 0.0045 * c.maxEnergy;
          } else if (elev < minShallowElev && wave.strength > 0.35) {
            damage = wave.strength * 0.0015 * c.maxEnergy;
          }

          if (damage > 0) {
            c.energy -= damage;
            if (c.energy <= 0) {
              const carcassEnergy = 0.12 * (c.genome.size / 5.0);
              this.carcasses.push({
                x: c.x,
                y: c.y,
                energy: carcassEnergy,
                maxEnergy: carcassEnergy,
              });
              killed += 1;
              continue;
            }
          }
        }
      }

      creatures[writeIdx++] = c;
    }

    creatures.length = writeIdx;
    if (killed > 0) {
      this.refreshMetrics(tick);
    }
    return killed;
  }
}
