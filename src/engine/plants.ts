import {
  BiomeId,
  MAP_SIZE_DIMENSIONS,
  PLANT_STRIDE,
  type ClimateModifiers,
  type MapSizePreset,
  type SeasonState,
  type SerializedPlant,
  type TerrainData,
} from '../shared/types';
import { SeededRng } from './rng';

export interface Plant {
  id: number;
  x: number;
  y: number;
  cellIdx: number;
  /** Énergie / maturité dans [0 .. 1] */
  energy: number;
  age: number;
  maxAge: number;
  /**
   * 0 = herbe/fleur de plaine, 1 = buisson/baies forestières (vivace),
   * 2 = plante aride, 3 = algue côtière (eau peu profonde), 4 = plancton/varech (eau profonde)
   */
  kind: 0 | 1 | 2 | 3 | 4;
  seedCooldown: number;
}

const BIOME_FERTILITY: Record<BiomeId, number> = {
  [BiomeId.DeepWater]: 0.54,
  [BiomeId.ShallowWater]: 0.72,
  [BiomeId.Beach]: 0.28,
  [BiomeId.Desert]: 0.12,
  [BiomeId.Plains]: 0.72,
  [BiomeId.Forest]: 0.92,
  [BiomeId.DenseForest]: 1.0,
  [BiomeId.Mountain]: 0,
  [BiomeId.Snow]: 0,
};

function getPlantKindForBiome(biome: BiomeId): 0 | 1 | 2 | 3 | 4 {
  if (biome === BiomeId.DeepWater) return 4;
  if (biome === BiomeId.ShallowWater) return 3;
  if (biome === BiomeId.Forest || biome === BiomeId.DenseForest) return 1;
  if (biome === BiomeId.Desert || biome === BiomeId.Beach) return 2;
  return 0;
}

function isAquaticKind(kind: 0 | 1 | 2 | 3 | 4): boolean {
  return kind === 3 || kind === 4;
}

/**
 * Système de végétation individuel 100 % pur et déterministe.
 * Les plantes poussent selon la fertilité du biome, l'humidité et la température saisonnière,
 * se ressèment autour d'elles et flétrissent en cas de gel ou de vieillesse.
 */
export class PlantSystem {
  private plants: Plant[] = [];
  private cellOccupancy: Uint8Array;
  private maxPlants: number;
  private nextId = 1;

  constructor(terrain: TerrainData, mapSize: MapSizePreset, rng: SeededRng, initialSeason: SeasonState) {
    this.cellOccupancy = new Uint8Array(terrain.cols * terrain.rows);
    this.maxPlants = MAP_SIZE_DIMENSIONS[mapSize].maxPlants;
    this.seedInitialPlants(terrain, rng, initialSeason);
  }

  get count(): number {
    return this.plants.length;
  }

  get list(): readonly Plant[] {
    return this.plants;
  }

  private getCellFertility(terrain: TerrainData, cellIdx: number): number {
    const biome = terrain.biomes[cellIdx] as BiomeId;
    const base = BIOME_FERTILITY[biome];
    if (base <= 0) return 0;
    if (biome === BiomeId.DeepWater || biome === BiomeId.ShallowWater) {
      return base;
    }
    const humidity = terrain.humidity[cellIdx];
    return base * (0.42 + 0.58 * humidity);
  }

  private countByHabitat(): { landCount: number; waterCount: number } {
    let landCount = 0;
    let waterCount = 0;
    for (let i = 0; i < this.plants.length; i += 1) {
      if (isAquaticKind(this.plants[i].kind)) {
        waterCount += 1;
      } else {
        landCount += 1;
      }
    }
    return { landCount, waterCount };
  }

  private hasDenseNeighbors(
    terrain: TerrainData,
    col: number,
    row: number,
    radius = 2,
    maxAllowed = 1,
  ): boolean {
    let count = 0;
    const minC = Math.max(0, col - radius);
    const maxC = Math.min(terrain.cols - 1, col + radius);
    const minR = Math.max(0, row - radius);
    const maxR = Math.min(terrain.rows - 1, row + radius);

    for (let r = minR; r <= maxR; r += 1) {
      const rowOff = r * terrain.cols;
      for (let c = minC; c <= maxC; c += 1) {
        if (this.cellOccupancy[rowOff + c] > 0) {
          count += 1;
          if (count > maxAllowed) return true;
        }
      }
    }
    return false;
  }

  private trySpawnAtCell(
    terrain: TerrainData,
    col: number,
    row: number,
    rng: SeededRng,
    season: SeasonState,
    initialEnergy: number,
    habitatFilter: 'any' | 'land' | 'water' = 'any',
  ): boolean {
    if (this.plants.length >= this.maxPlants) return false;
    if (col < 0 || col >= terrain.cols || row < 0 || row >= terrain.rows) return false;

    const cellIdx = row * terrain.cols + col;
    if (this.cellOccupancy[cellIdx] > 0) return false;

    const fertility = this.getCellFertility(terrain, cellIdx);
    if (fertility <= 0) return false;

    const biome = terrain.biomes[cellIdx] as BiomeId;
    const kind = getPlantKindForBiome(biome);
    const aquatic = isAquaticKind(kind);

    if (habitatFilter === 'land' && aquatic) return false;
    if (habitatFilter === 'water' && !aquatic) return false;

    // Anti-amas local : évite de concentrer des centaines de plantes dans un seul coin
    if (this.hasDenseNeighbors(terrain, col, row, 2, aquatic ? 1 : 2)) {
      return false;
    }

    const tempFactor = kind === 4 ? 0.28 : kind === 3 ? 0.35 : 1.0;
    const localTemp = terrain.temperature[cellIdx] + season.temperatureOffset * tempFactor;

    if (aquatic) {
      if (localTemp < -4 || localTemp > 42) return false;
    } else if (kind === 2) {
      if (localTemp < -6 || localTemp > 46) return false;
    } else if (kind === 1) {
      if (localTemp < -2 || localTemp > 42) return false;
    } else if (localTemp < 1 || localTemp > 42) {
      return false;
    }

    const spawnProb = kind === 1 ? fertility * 0.55 : fertility;
    if (rng.next() > spawnProb) return false;

    const x = (col + 0.15 + rng.next() * 0.7) * terrain.cellSize;
    const y = (row + 0.15 + rng.next() * 0.7) * terrain.cellSize;

    this.cellOccupancy[cellIdx] = 1;
    this.plants.push({
      id: this.nextId++,
      x,
      y,
      cellIdx,
      energy: initialEnergy,
      age: 0,
      maxAge:
        kind === 1
          ? rng.int(12000, 22000)
          : aquatic
            ? rng.int(6500, 14000)
            : rng.int(4200, 10500),
      kind,
      seedCooldown:
        kind === 1
          ? rng.int(540, 1080)
          : aquatic
            ? rng.int(320, 680)
            : rng.int(240, 600),
    });

    return true;
  }

  private seedNearby(
    terrain: TerrainData,
    rng: SeededRng,
    season: SeasonState,
    p: Plant,
    minCells: number,
    spanCells: number,
    initialEnergy: number,
    filter: 'any' | 'land' | 'water',
  ): void {
    const angle = rng.next() * Math.PI * 2;
    const dist = (minCells + rng.next() * spanCells) * terrain.cellSize;
    const childCol = Math.floor((p.x + Math.cos(angle) * dist) / terrain.cellSize);
    const childRow = Math.floor((p.y + Math.sin(angle) * dist) / terrain.cellSize);
    this.trySpawnAtCell(terrain, childCol, childRow, rng, season, initialEnergy, filter);
  }

  private seedInitialPlants(terrain: TerrainData, rng: SeededRng, season: SeasonState): void {
    const targetInitial = Math.floor(this.maxPlants * 0.56);
    const targetLand = Math.floor(targetInitial * 0.55);
    const maxLandAttempts = targetLand * 18;

    for (let i = 0; i < maxLandAttempts && this.plants.length < targetLand; i += 1) {
      const col = Math.floor(rng.next() * terrain.cols);
      const row = Math.floor(rng.next() * terrain.rows);
      const energy = 0.35 + rng.next() * 0.55;
      this.trySpawnAtCell(terrain, col, row, rng, season, energy, 'land');
    }

    const maxWaterAttempts = (targetInitial - targetLand) * 18;
    for (let i = 0; i < maxWaterAttempts && this.plants.length < targetInitial; i += 1) {
      const col = Math.floor(rng.next() * terrain.cols);
      const row = Math.floor(rng.next() * terrain.rows);
      const energy = 0.4 + rng.next() * 0.55;
      this.trySpawnAtCell(terrain, col, row, rng, season, energy, 'water');
    }
  }

  /**
   * Fait évoluer la végétation. Appelé par le moteur (typiquement tous les `stepTicks` ticks).
   */
  update(
    terrain: TerrainData,
    rng: SeededRng,
    season: SeasonState,
    stepTicks = 4,
    climate?: ClimateModifiers,
  ): void {
    const plants = this.plants;
    const { cols, rows } = terrain;
    const climateTempDelta = climate?.tempDelta ?? 0;
    const climateGrowthMult = climate?.plantGrowthMult ?? 1;
    const hasImpactWinter =
      climate?.activeEvents.some((ev) => ev.type === 'impact_winter') ?? false;
    const seasonalOnly = season.temperatureOffset - climateTempDelta;

    // 1. Croissance, vieillissement, gel hivernal / dormance et essaimage
    let writeIdx = 0;
    const currentLen = plants.length;

    for (let i = 0; i < currentLen; i += 1) {
      const p = plants[i];
      p.age += stepTicks;
      if (p.seedCooldown > 0) {
        p.seedCooldown -= stepTicks;
      }

      const fertility = this.getCellFertility(terrain, p.cellIdx);
      const currentBiome = terrain.biomes[p.cellIdx] as BiomeId;
      const inWater = currentBiome === BiomeId.DeepWater || currentBiome === BiomeId.ShallowWater;
      const plantIsAqua = p.kind === 3 || p.kind === 4;

      if (inWater !== plantIsAqua) {
        // Plante submergée (montée des eaux) ou échouée à sec (baisse des eaux / cratère)
        p.energy -= 0.016 * stepTicks;
      } else if (plantIsAqua) {
        // Flore aquatique : l'eau tamponne les saisons normales, mais subit les crises climatiques et hivers d'impact
        const tempFactor = p.kind === 4 ? 0.28 : 0.35;
        const crisisTempFactor = p.kind === 4 ? 0.6 : 0.72;
        const waterTemp =
          terrain.temperature[p.cellIdx] +
          seasonalOnly * tempFactor +
          climateTempDelta * crisisTempFactor;
        const waterSeasonMult =
          (p.kind === 4 ? 0.72 + 0.28 * season.growthFactor : 0.58 + 0.42 * season.growthFactor) *
          climateGrowthMult;

        const isSevereCrisis =
          Math.abs(climateTempDelta) >= 4 || hasImpactWinter || climateGrowthMult < 0.72;

        if (waterTemp < -2 && !isSevereCrisis) {
          // Hiver normal rigoureux : plancher de dormance stable
          if (p.energy > 0.28) {
            p.energy = Math.max(0.28, p.energy - 0.0003 * stepTicks);
          }
        } else if (isSevereCrisis && (waterTemp < 4.5 || waterTemp > 25.5 || hasImpactWinter)) {
          // Crise climatique marine (glaciation, canicule/blanchissement ou nuage d'impact)
          const coldStress = waterTemp < 4.5 ? Math.min(1, (4.5 - waterTemp) / 10) : 0;
          const heatStress = waterTemp > 25.5 ? Math.min(1, (waterTemp - 25.5) / 8) : 0;
          const ashStress = hasImpactWinter ? 0.35 : 0;
          const totalStress = Math.min(1.25, Math.max(coldStress, heatStress) + ashStress);
          const refugeDamp = p.kind === 4 && p.energy <= 0.18 ? 0.45 : 1;
          p.energy -= (0.00035 + totalStress * 0.0007) * refugeDamp * stepTicks;
        } else {
          const tempComfort = 1 - Math.min(1, Math.abs(waterTemp - 16) / 25);
          const baseRate = p.kind === 4 ? 0.0005 : 0.00054;
          const growth =
            baseRate * fertility * waterSeasonMult * (0.5 + 0.5 * tempComfort) * stepTicks;
          p.energy = Math.min(1, p.energy + growth);

          if (
            p.energy >= 0.84 &&
            p.seedCooldown <= 0 &&
            plants.length < this.maxPlants &&
            climateGrowthMult >= 0.55 &&
            !hasImpactWinter
          ) {
            p.seedCooldown = rng.int(340, 680);
            this.seedNearby(terrain, rng, season, p, 4, 14, 0.26, 'water');
          }
        }
      } else {
        const localTemp = terrain.temperature[p.cellIdx] + season.temperatureOffset;

        if (p.kind === 1) {
          // Buissons forestiers vivaces : entrent en dormance en hiver (plancher à 0.38) sans mourir
          if (localTemp < 1.5 || localTemp > 41) {
            if (p.energy > 0.38) {
              p.energy = Math.max(0.38, p.energy - 0.00055 * stepTicks);
            }
          } else {
            const tempComfort = 1 - Math.min(1, Math.abs(localTemp - 18) / 23);
            const growth =
              0.00038 * fertility * season.growthFactor * (0.35 + 0.65 * tempComfort) * stepTicks;
            p.energy = Math.min(1, p.energy + growth);

            if (
              p.energy >= 0.88 &&
              p.seedCooldown <= 0 &&
              plants.length < this.maxPlants &&
              season.growthFactor > 0.4
            ) {
              p.seedCooldown = rng.int(540, 1080);
              this.seedNearby(terrain, rng, season, p, 4, 10, 0.2, 'land');
            }
          }
        } else if (p.kind === 2) {
          // Plantes arides : tolèrent des températures extrêmes (-6°C .. 46°C), pousse lente
          if (localTemp < -6 || localTemp > 46) {
            p.energy -= 0.0012 * stepTicks;
          } else {
            const tempComfort = 1 - Math.min(1, Math.abs(localTemp - 24) / 28);
            const growth =
              0.00032 *
              fertility *
              (0.45 + 0.55 * season.growthFactor) *
              (0.4 + 0.6 * tempComfort) *
              stepTicks;
            p.energy = Math.min(1, p.energy + growth);

            if (
              p.energy >= 0.85 &&
              p.seedCooldown <= 0 &&
              plants.length < this.maxPlants &&
              season.growthFactor > 0.3
            ) {
              p.seedCooldown = rng.int(420, 860);
              this.seedNearby(terrain, rng, season, p, 3, 9, 0.18, 'land');
            }
          }
        } else {
          // Herbes et fleurs de plaine (kind = 0) : poussent vite et reculent en hiver (gel modéré)
          if (localTemp < 0.8 || localTemp > 41) {
            const coldSeverity = localTemp < 0.8 ? Math.min(1, (0.8 - localTemp) / 9) : 0.6;
            p.energy -= (0.00065 + coldSeverity * 0.00145) * stepTicks;
          } else {
            const tempComfort = 1 - Math.min(1, Math.abs(localTemp - 19) / 22);
            const growth =
              0.00055 * fertility * season.growthFactor * (0.35 + 0.65 * tempComfort) * stepTicks;
            p.energy = Math.min(1, p.energy + growth);

            if (
              p.energy >= 0.85 &&
              p.seedCooldown <= 0 &&
              plants.length < this.maxPlants &&
              season.growthFactor > 0.35
            ) {
              p.seedCooldown = rng.int(360, 780);
              this.seedNearby(terrain, rng, season, p, 3, 9, 0.18, 'land');
            }
          }
        }
      }

      const minEnergy = p.kind === 1 ? 0.08 : 0.04;
      const alive = p.energy > minEnergy && p.age < p.maxAge;
      if (alive) {
        plants[writeIdx++] = p;
      } else {
        this.cellOccupancy[p.cellIdx] = 0;
      }
    }

    // Conserver aussi les nouvelles pousses ajoutées pendant la boucle
    for (let i = currentLen; i < plants.length; i += 1) {
      plants[writeIdx++] = plants[i];
    }
    plants.length = writeIdx;

    // 2. Repousse spontanée avec quotas stricts terre / océan sous maxPlants
    const { landCount, waterCount } = this.countByHabitat();
    const maxLand = Math.floor(this.maxPlants * 0.56);
    const maxWater = Math.floor(this.maxPlants * 0.44);

    if (plants.length < this.maxPlants && landCount < maxLand && season.growthFactor > 0.42) {
      const sparseBonus = landCount < maxLand * 0.45 ? 3 : 0;
      const landAttempts = (season.season === 'spring' ? 4 : 3) + sparseBonus;
      for (let a = 0; a < landAttempts && plants.length < this.maxPlants; a += 1) {
        const col = Math.floor(rng.next() * cols);
        const row = Math.floor(rng.next() * rows);
        this.trySpawnAtCell(terrain, col, row, rng, season, 0.25, 'land');
      }
    }

    if (
      plants.length < this.maxPlants &&
      waterCount < maxWater &&
      climateGrowthMult >= 0.42
    ) {
      const sparseWaterBonus = waterCount < maxWater * 0.45 ? 3 : 0;
      const waterAttempts = Math.max(1, Math.round((3 + sparseWaterBonus) * climateGrowthMult));
      for (let a = 0; a < waterAttempts && plants.length < this.maxPlants; a += 1) {
        const col = Math.floor(rng.next() * cols);
        const row = Math.floor(rng.next() * rows);
        this.trySpawnAtCell(terrain, col, row, rng, season, 0.28, 'water');
      }
    }
  }

  /**
   * Consomme une plante sans décaler les indices du tableau pendant le tick en cours
   * (préserve la cohérence de la grille spatiale). Appeler `compactConsumed()` en fin de tick.
   */
  consumePlant(index: number): number {
    const plant = this.plants[index];
    if (!plant) return 0;

    if (plant.kind === 1) {
      // Buisson vivace : on récolte la partie aérienne/fruits au-dessus de 0.10, la souche reste vivante
      if (plant.energy < 0.28) return 0;
      const harvested = plant.energy - 0.1;
      plant.energy = 0.1;
      return harvested;
    }

    if (plant.energy <= 0.04) return 0;
    const harvested = plant.energy;
    plant.energy = 0;
    this.cellOccupancy[plant.cellIdx] = 0;
    return harvested;
  }

  /** Supprime les plantes consommées à l'issue d'un tick de créatures. */
  compactConsumed(): void {
    const plants = this.plants;
    let writeIdx = 0;
    for (let i = 0; i < plants.length; i += 1) {
      const p = plants[i];
      const keep = p.kind === 1 ? p.energy >= 0.08 : p.energy > 0.04;
      if (keep) {
        plants[writeIdx++] = p;
      } else {
        this.cellOccupancy[p.cellIdx] = 0;
      }
    }
    plants.length = writeIdx;
  }

  /** Empaquette toutes les plantes dans un Float32Array compact [x, y, energy, kind, ...]. */
  packBuffer(): Float32Array {
    const buf = new Float32Array(this.plants.length * PLANT_STRIDE);
    for (let i = 0; i < this.plants.length; i += 1) {
      const p = this.plants[i];
      const base = i * PLANT_STRIDE;
      buf[base] = p.x;
      buf[base + 1] = p.y;
      buf[base + 2] = p.energy;
      buf[base + 3] = p.kind;
    }
    return buf;
  }

  serialize(): { nextId: number; items: SerializedPlant[] } {
    return {
      nextId: this.nextId,
      items: this.plants.map((p) => ({
        id: p.id,
        x: p.x,
        y: p.y,
        cellIdx: p.cellIdx,
        energy: p.energy,
        age: p.age,
        maxAge: p.maxAge,
        kind: p.kind,
        seedCooldown: p.seedCooldown,
      })),
    };
  }

  restore(
    data: { nextId: number; items: SerializedPlant[] },
    terrain: TerrainData,
    mapSize: MapSizePreset,
  ): void {
    const totalCells = terrain.cols * terrain.rows;
    this.cellOccupancy = new Uint8Array(totalCells);
    this.maxPlants = MAP_SIZE_DIMENSIONS[mapSize].maxPlants;
    this.nextId = data.nextId;
    this.plants = data.items.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      cellIdx: p.cellIdx,
      energy: p.energy,
      age: p.age,
      maxAge: p.maxAge,
      kind: p.kind,
      seedCooldown: p.seedCooldown,
    }));

    for (let i = 0; i < this.plants.length; i += 1) {
      const idx = this.plants[i].cellIdx;
      if (idx >= 0 && idx < totalCells) {
        this.cellOccupancy[idx] = 1;
      }
    }
  }

  /** Détruit toute la végétation dans le rayon d'un impact de météore. */
  clearInRadius(x: number, y: number, radius: number): number {
    const r2 = radius * radius;
    const plants = this.plants;
    let writeIdx = 0;
    let removed = 0;

    for (let i = 0; i < plants.length; i += 1) {
      const p = plants[i];
      const dx = p.x - x;
      const dy = p.y - y;
      if (dx * dx + dy * dy <= r2) {
        this.cellOccupancy[p.cellIdx] = 0;
        removed += 1;
      } else {
        plants[writeIdx++] = p;
      }
    }
    plants.length = writeIdx;
    return removed;
  }

  /** Balaie une fraction des plantes littorales (terrestres et algues côtières) prises dans un tsunami. */
  applyTsunami(
    terrain: TerrainData,
    sampleForce: (x: number, y: number) => number,
    effectiveSeaLevel: number,
    rng: SeededRng,
  ): number {
    const plants = this.plants;
    const maxElev = effectiveSeaLevel + 0.14;
    let writeIdx = 0;
    let removed = 0;

    for (let i = 0; i < plants.length; i += 1) {
      const p = plants[i];
      const elev = terrain.elevation[p.cellIdx];
      if (p.kind < 3 && elev < maxElev) {
        const force = sampleForce(p.x, p.y);
        if (force > 0.18 && rng.next() < Math.min(0.82, force * 0.9)) {
          this.cellOccupancy[p.cellIdx] = 0;
          removed += 1;
          continue;
        }
      } else if (p.kind === 3 && elev >= effectiveSeaLevel - 0.14) {
        const force = sampleForce(p.x, p.y);
        if (force > 0.22 && rng.next() < Math.min(0.65, force * 0.72)) {
          this.cellOccupancy[p.cellIdx] = 0;
          removed += 1;
          continue;
        }
      }
      plants[writeIdx++] = p;
    }
    plants.length = writeIdx;
    return removed;
  }
}
