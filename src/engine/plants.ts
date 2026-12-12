import {
  BiomeId,
  MAP_SIZE_DIMENSIONS,
  PLANT_STRIDE,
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
  /** 0 = herbe/fleur de plaine, 1 = buisson/baies forestières, 2 = plante aride */
  kind: 0 | 1 | 2;
  seedCooldown: number;
}

const BIOME_FERTILITY: Record<BiomeId, number> = {
  [BiomeId.DeepWater]: 0,
  [BiomeId.ShallowWater]: 0,
  [BiomeId.Beach]: 0.08,
  [BiomeId.Desert]: 0.12,
  [BiomeId.Plains]: 0.72,
  [BiomeId.Forest]: 0.92,
  [BiomeId.DenseForest]: 1.0,
  [BiomeId.Mountain]: 0,
  [BiomeId.Snow]: 0,
};

function getPlantKindForBiome(biome: BiomeId): 0 | 1 | 2 {
  if (biome === BiomeId.Forest || biome === BiomeId.DenseForest) return 1;
  if (biome === BiomeId.Desert || biome === BiomeId.Beach) return 2;
  return 0;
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
    const humidity = terrain.humidity[cellIdx];
    return base * (0.42 + 0.58 * humidity);
  }

  private trySpawnAtCell(
    terrain: TerrainData,
    col: number,
    row: number,
    rng: SeededRng,
    season: SeasonState,
    initialEnergy: number,
  ): boolean {
    if (this.plants.length >= this.maxPlants) return false;
    if (col < 0 || col >= terrain.cols || row < 0 || row >= terrain.rows) return false;

    const cellIdx = row * terrain.cols + col;
    if (this.cellOccupancy[cellIdx] > 0) return false;

    const fertility = this.getCellFertility(terrain, cellIdx);
    if (fertility <= 0) return false;

    const localTemp = terrain.temperature[cellIdx] + season.temperatureOffset;
    const biome = terrain.biomes[cellIdx] as BiomeId;
    const kind = getPlantKindForBiome(biome);

    if (kind === 2) {
      if (localTemp < -6 || localTemp > 46) return false;
    } else if (kind === 1) {
      if (localTemp < -2 || localTemp > 42) return false;
    } else if (localTemp < 1 || localTemp > 42) {
      return false;
    }

    // Les buissons forestiers vivaces (kind=1) sont plus rares et demandent plus de sélectivité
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
      maxAge: kind === 1 ? rng.int(12000, 22000) : rng.int(4200, 10500),
      kind,
      seedCooldown: kind === 1 ? rng.int(540, 1080) : rng.int(240, 600),
    });

    return true;
  }

  private seedInitialPlants(terrain: TerrainData, rng: SeededRng, season: SeasonState): void {
    const targetInitial = Math.floor(this.maxPlants * 0.45);
    const maxAttempts = targetInitial * 14;

    for (let i = 0; i < maxAttempts && this.plants.length < targetInitial; i += 1) {
      const col = Math.floor(rng.next() * terrain.cols);
      const row = Math.floor(rng.next() * terrain.rows);
      const energy = 0.35 + rng.next() * 0.55;
      this.trySpawnAtCell(terrain, col, row, rng, season, energy);
    }
  }

  /**
   * Fait évoluer la végétation. Appelé par le moteur (typiquement tous les `stepTicks` ticks).
   */
  update(terrain: TerrainData, rng: SeededRng, season: SeasonState, stepTicks = 4): void {
    const plants = this.plants;
    const { cols, rows, cellSize } = terrain;

    // 1. Croissance, vieillissement, gel hivernal / dormance et essaimage
    let writeIdx = 0;
    const currentLen = plants.length;

    for (let i = 0; i < currentLen; i += 1) {
      const p = plants[i];
      p.age += stepTicks;
      if (p.seedCooldown > 0) {
        p.seedCooldown -= stepTicks;
      }

      const localTemp = terrain.temperature[p.cellIdx] + season.temperatureOffset;
      const fertility = this.getCellFertility(terrain, p.cellIdx);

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
            const angle = rng.next() * Math.PI * 2;
            const dist = (4 + rng.next() * 10) * cellSize;
            const childCol = Math.floor((p.x + Math.cos(angle) * dist) / cellSize);
            const childRow = Math.floor((p.y + Math.sin(angle) * dist) / cellSize);
            this.trySpawnAtCell(terrain, childCol, childRow, rng, season, 0.2);
          }
        }
      } else if (p.kind === 2) {
        // Plantes arides : tolèrent des températures extrêmes (-6°C .. 46°C), pousse lente
        if (localTemp < -6 || localTemp > 46) {
          p.energy -= 0.0012 * stepTicks;
        } else {
          const tempComfort = 1 - Math.min(1, Math.abs(localTemp - 24) / 28);
          const growth =
            0.00032 * fertility * (0.45 + 0.55 * season.growthFactor) * (0.4 + 0.6 * tempComfort) * stepTicks;
          p.energy = Math.min(1, p.energy + growth);

          if (
            p.energy >= 0.85 &&
            p.seedCooldown <= 0 &&
            plants.length < this.maxPlants &&
            season.growthFactor > 0.3
          ) {
            p.seedCooldown = rng.int(420, 860);
            const angle = rng.next() * Math.PI * 2;
            const dist = (3 + rng.next() * 9) * cellSize;
            const childCol = Math.floor((p.x + Math.cos(angle) * dist) / cellSize);
            const childRow = Math.floor((p.y + Math.sin(angle) * dist) / cellSize);
            this.trySpawnAtCell(terrain, childCol, childRow, rng, season, 0.18);
          }
        }
      } else {
        // Herbes et fleurs de plaine (kind = 0) : poussent vite mais dépérissent au gel hivernal
        if (localTemp < 1.5 || localTemp > 41) {
          const coldSeverity = localTemp < 1.5 ? Math.min(1, (1.5 - localTemp) / 8) : 0.6;
          p.energy -= (0.0012 + coldSeverity * 0.0028) * stepTicks;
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
            const angle = rng.next() * Math.PI * 2;
            const dist = (3 + rng.next() * 9) * cellSize;
            const childCol = Math.floor((p.x + Math.cos(angle) * dist) / cellSize);
            const childRow = Math.floor((p.y + Math.sin(angle) * dist) / cellSize);
            this.trySpawnAtCell(terrain, childCol, childRow, rng, season, 0.18);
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

    // 2. Repousse spontanée douce au printemps/été (évite l'extinction définitive après un hiver dur)
    if (plants.length < this.maxPlants * 0.85 && season.growthFactor > 0.45) {
      const sparseBonus = plants.length < this.maxPlants * 0.45 ? 3 : 0;
      const attempts = (season.season === 'spring' ? 5 : 3) + sparseBonus;
      for (let a = 0; a < attempts; a += 1) {
        const col = Math.floor(rng.next() * cols);
        const row = Math.floor(rng.next() * rows);
        this.trySpawnAtCell(terrain, col, row, rng, season, 0.24);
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
}
