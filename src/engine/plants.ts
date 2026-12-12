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
    if (localTemp < 1 || localTemp > 42) return false;

    if (rng.next() > fertility) return false;

    const biome = terrain.biomes[cellIdx] as BiomeId;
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
      maxAge: rng.int(4200, 10500),
      kind: getPlantKindForBiome(biome),
      seedCooldown: rng.int(240, 600),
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

    // 1. Croissance, vieillissement, gel hivernal et essaimage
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

      if (localTemp < 1.5 || localTemp > 41) {
        // Gel hivernal ou canicule extrême : la plante dépérit progressivement
        const coldSeverity = localTemp < 1.5 ? Math.min(1, (1.5 - localTemp) / 8) : 0.6;
        p.energy -= (0.0012 + coldSeverity * 0.0028) * stepTicks;
      } else {
        // Croissance normale selon fertilité + saison + confort thermique
        const tempComfort = 1 - Math.min(1, Math.abs(localTemp - 19) / 22);
        const growth =
          0.00055 * fertility * season.growthFactor * (0.35 + 0.65 * tempComfort) * stepTicks;
        p.energy = Math.min(1, p.energy + growth);

        // Essaimage local quand la plante est mûre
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

      const alive = p.energy > 0.04 && p.age < p.maxAge;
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
    if (!plant || plant.energy <= 0.04) return 0;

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
      if (p.energy > 0.04) {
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
