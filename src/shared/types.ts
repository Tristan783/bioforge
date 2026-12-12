export type SimulationSpeed = 1 | 2 | 5 | 15 | 50;

export type MapSizePreset = 'small' | 'medium' | 'large';

export type TerrainViewMode = 'biome' | 'elevation' | 'temperature' | 'humidity';

export const MAP_SIZE_DIMENSIONS: Record<
  MapSizePreset,
  { cols: number; rows: number; cellSize: number; label: string }
> = {
  small: { cols: 240, rows: 150, cellSize: 4, label: 'Petite' },
  medium: { cols: 360, rows: 225, cellSize: 4, label: 'Moyenne' },
  large: { cols: 480, rows: 300, cellSize: 4, label: 'Grande' },
};

export interface SimulationConfig {
  seed: string;
  mapSize: MapSizePreset;
  /** Niveau de la mer dans [0.25 .. 0.65] */
  seaLevel: number;
  /** Intensité du relief / montagnes dans [0.5 .. 1.8] */
  mountainStrength: number;
  /** Température moyenne globale en °C [-5 .. 35] */
  baseTemperature: number;
  /** Humidité globale dans [0.0 .. 1.0] */
  baseHumidity: number;
  /** Dimensions monde dérivées de mapSize (calculées automatiquement) */
  worldWidth: number;
  worldHeight: number;
}

export const enum BiomeId {
  DeepWater = 0,
  ShallowWater = 1,
  Beach = 2,
  Desert = 3,
  Plains = 4,
  Forest = 5,
  DenseForest = 6,
  Mountain = 7,
  Snow = 8,
}

export interface BiomeMeta {
  id: BiomeId;
  name: string;
  /** Couleur RGB de base [r, g, b] */
  rgb: readonly [number, number, number];
  /** Couleur CSS pour l'UI */
  hex: string;
}

export const BIOME_METADATA: Record<BiomeId, BiomeMeta> = {
  [BiomeId.DeepWater]: {
    id: BiomeId.DeepWater,
    name: 'Eau profonde',
    rgb: [24, 58, 92],
    hex: '#183a5c',
  },
  [BiomeId.ShallowWater]: {
    id: BiomeId.ShallowWater,
    name: 'Eau peu profonde',
    rgb: [46, 114, 148],
    hex: '#2e7294',
  },
  [BiomeId.Beach]: {
    id: BiomeId.Beach,
    name: 'Plage & Sable',
    rgb: [214, 198, 152],
    hex: '#d6c698',
  },
  [BiomeId.Desert]: {
    id: BiomeId.Desert,
    name: 'Désert',
    rgb: [212, 175, 114],
    hex: '#d4af72',
  },
  [BiomeId.Plains]: {
    id: BiomeId.Plains,
    name: 'Plaine',
    rgb: [134, 174, 102],
    hex: '#86ae66',
  },
  [BiomeId.Forest]: {
    id: BiomeId.Forest,
    name: 'Forêt',
    rgb: [78, 134, 78],
    hex: '#4e864e',
  },
  [BiomeId.DenseForest]: {
    id: BiomeId.DenseForest,
    name: 'Forêt dense',
    rgb: [45, 98, 62],
    hex: '#2d623e',
  },
  [BiomeId.Mountain]: {
    id: BiomeId.Mountain,
    name: 'Montagne',
    rgb: [122, 118, 112],
    hex: '#7a7670',
  },
  [BiomeId.Snow]: {
    id: BiomeId.Snow,
    name: 'Neige & Sommet',
    rgb: [232, 238, 244],
    hex: '#e8eef4',
  },
};

export interface TerrainData {
  cols: number;
  rows: number;
  cellSize: number;
  seaLevel: number;
  /** Altitude normalisée [0 .. 1] */
  elevation: Float32Array;
  /** Température locale en °C (ex. -20 .. +45) */
  temperature: Float32Array;
  /** Humidité locale [0 .. 1] */
  humidity: Float32Array;
  /** Identifiant de biome (BiomeId) */
  biomes: Uint8Array;
}

export interface HoveredCellInfo {
  col: number;
  row: number;
  biome: BiomeId;
  elevation: number;
  temperature: number;
  humidity: number;
}

export interface SimulationSnapshot {
  tick: number;
  config: SimulationConfig;
  worldWidth: number;
  worldHeight: number;
  running: boolean;
  speed: SimulationSpeed;
  ticksPerSecond: number;
  heartbeatPhase: number;
}

export function resolveConfigDimensions(
  partial: Partial<SimulationConfig>,
  fallback: SimulationConfig = DEFAULT_SIMULATION_CONFIG,
): SimulationConfig {
  const merged: SimulationConfig = {
    ...fallback,
    ...partial,
  };
  const dims = MAP_SIZE_DIMENSIONS[merged.mapSize];
  merged.worldWidth = dims.cols * dims.cellSize;
  merged.worldHeight = dims.rows * dims.cellSize;
  return merged;
}

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  seed: 'bioforge-alpha',
  mapSize: 'medium',
  seaLevel: 0.42,
  mountainStrength: 1.0,
  baseTemperature: 16,
  baseHumidity: 0.55,
  worldWidth: MAP_SIZE_DIMENSIONS.medium.cols * MAP_SIZE_DIMENSIONS.medium.cellSize,
  worldHeight: MAP_SIZE_DIMENSIONS.medium.rows * MAP_SIZE_DIMENSIONS.medium.cellSize,
};

export const BASE_TICKS_PER_SECOND = 60;
