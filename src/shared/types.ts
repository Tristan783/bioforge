export type SimulationSpeed = 1 | 2 | 5 | 15 | 50 | 'turbo';

export type VisionOverlayMode = 'off' | 'selected' | 'all';

export interface ObservationOverlays {
  vision: VisionOverlayMode;
  trails: boolean;
  energyBars: boolean;
  pheromones: boolean;
  socialLinks: boolean;
}

export interface InspectedCreatureDetail {
  id: number;
  x: number;
  y: number;
  speciesId: number;
  speciesName: string;
  speciesHue: number;
  generation: number;
  age: number;
  maxAge: number;
  energy: number;
  maxEnergy: number;
  speed: number;
  offspringCount: number;
  size: number;
  maxSpeed: number;
  visionRange: number;
  visionFov: number;
  diet: number;
  optimalTemp: number;
  aquatic: number;
  nearbyKinCount: number;
  memory: number[];
  inputs: number[];
  hidden: number[];
  outputs: number[];
  wIH: number[];
  wHO: number[];
}

export interface HistoryPoint {
  tick: number;
  plants: number;
  herbivores: number;
  omnivores: number;
  carnivores: number;
  activeSpecies: number;
  avgSize: number;
  avgSpeed: number;
  avgVision: number;
  avgDiet: number;
  avgAquatic: number;
}

export interface SpeciesSummary {
  id: number;
  name: string;
  parentId: number | null;
  hue: number;
  createdTick: number;
  extinctTick: number | null;
  livingCount: number;
  totalBorn: number;
  founderDiet: number;
}

export type MapSizePreset = 'small' | 'medium' | 'large';

export type LifeOrigin = 'mixed' | 'land' | 'ocean';

export type InitialFaunaMode = 'complete' | 'herbivores';

export interface BiteEffect {
  x: number;
  y: number;
  tick: number;
  killed: boolean;
}

export type TerrainViewMode = 'biome' | 'elevation' | 'temperature' | 'humidity';

export type ClimateEventType =
  | 'ice_age'
  | 'drought'
  | 'sea_rise'
  | 'sea_drop'
  | 'impact_winter'
  | 'tsunami';

export type TriggerableEventType =
  | 'ice_age'
  | 'drought'
  | 'sea_rise'
  | 'sea_drop'
  | 'tsunami'
  | 'meteor';

export type RandomEventsMode = 'off' | 'rare' | 'frequent';

export type TsunamiOriginEdge = 'north' | 'south' | 'east' | 'west' | 'point';

export interface ActiveClimateEvent {
  id: number;
  type: ClimateEventType;
  label: string;
  startTick: number;
  durationTicks: number;
  peakTempDelta: number;
  peakHumidityDelta: number;
  peakSeaLevelDelta: number;
  /** Progression normalisée dans [0..1] */
  progress: number;
  /** Intensité instantanée de la courbe dans [0..1] */
  intensity: number;
  /** Paramètres optionnels pour un tsunami */
  tsunamiEdge?: TsunamiOriginEdge;
  tsunamiOriginX?: number;
  tsunamiOriginY?: number;
}

export interface MeteorCrater {
  x: number;
  y: number;
  radius: number;
  depth: number;
  tick: number;
}

export interface EventHistoryMarker {
  id: number;
  type: ClimateEventType | 'meteor';
  label: string;
  startTick: number;
  endTick: number;
  color: string;
}

export interface ShockwaveEffect {
  x: number;
  y: number;
  maxRadius: number;
  startTick: number;
  durationTicks: number;
}

export interface ClimateModifiers {
  tempDelta: number;
  humidityDelta: number;
  seaLevelDelta: number;
  tideDelta: number;
  effectiveSeaLevel: number;
  plantGrowthMult: number;
  terrainRevision: number;
  activeEvents: ActiveClimateEvent[];
  shockwaves: ShockwaveEffect[];
}

export interface SerializedEventsState {
  nextEventId: number;
  lastRandomEventTick: number;
  randomEventsMode: RandomEventsMode;
  activeEvents: ActiveClimateEvent[];
  craters: MeteorCrater[];
  markers: EventHistoryMarker[];
  shockwaves: ShockwaveEffect[];
  appliedSeaLevel?: number;
  appliedHumidityDelta?: number;
  appliedTempDelta?: number;
}

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export interface SeasonState {
  year: number;
  season: SeasonId;
  /** Progression dans l'année dans [0, 1) : 0=début printemps, 0.25=été, 0.5=automne, 0.75=hiver */
  yearProgress: number;
  /** Décalage thermique saisonnier en °C (positif en été, négatif en hiver) */
  temperatureOffset: number;
  /** Multiplicateur de croissance végétale [0.05 .. 1.25] */
  growthFactor: number;
}

export const MAP_SIZE_DIMENSIONS: Record<
  MapSizePreset,
  {
    cols: number;
    rows: number;
    cellSize: number;
    label: string;
    maxPlants: number;
    maxCreatures: number;
  }
> = {
  small: { cols: 240, rows: 150, cellSize: 4, label: 'Petite', maxPlants: 460, maxCreatures: 200 },
  medium: {
    cols: 360,
    rows: 225,
    cellSize: 4,
    label: 'Moyenne',
    maxPlants: 780,
    maxCreatures: 320,
  },
  large: {
    cols: 480,
    rows: 300,
    cellSize: 4,
    label: 'Grande',
    maxPlants: 1150,
    maxCreatures: 450,
  },
};

export interface SimulationConfig {
  seed: string;
  mapSize: MapSizePreset;
  /** Origine de la vie au démarrage : mixte (terre+mer), terre seule ou océan primitif */
  lifeOrigin: LifeOrigin;
  /** Composition de la faune initiale : complète (avec prédateurs) ou herbivores seuls */
  initialFauna: InitialFaunaMode;
  /** Niveau de la mer dans [0.25 .. 0.65] */
  seaLevel: number;
  /** Intensité du relief / montagnes dans [0.5 .. 1.8] */
  mountainStrength: number;
  /** Température moyenne globale en °C [-5 .. 35] */
  baseTemperature: number;
  /** Humidité globale dans [0.0 .. 1.0] */
  baseHumidity: number;
  /** Intensité des saisons dans [0.0 .. 1.0] */
  seasonIntensity: number;
  /** Nombre initial de créatures au démarrage du monde [10 .. 200] */
  initialCreatures: number;
  /** Probabilité de mutation par gène/poids synaptique [0.01 .. 0.50] */
  mutationRate: number;
  /** Amplitude maximale des mutations [0.05 .. 0.60] */
  mutationStrength: number;
  /** Repeuplement automatique si toute la population animale s'éteint */
  autoReseed: boolean;
  /** Dimensions monde dérivées de mapSize (calculées automatiquement) */
  worldWidth: number;
  worldHeight: number;
}

export interface DietCounts {
  herbivores: number;
  omnivores: number;
  carnivores: number;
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
  rgb: readonly [number, number, number];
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
  elevation: Float32Array;
  temperature: Float32Array;
  humidity: Float32Array;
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
  season: SeasonState;
  plantCount: number;
  /** Buffer plat : [x, y, energy, kind] × plantCount (4 floats par plante) */
  plantBuffer: Float32Array;
  creatureCount: number;
  /** Buffer plat : [x, y, angle, size, energyRatio, hue, swimPhase, diet, id, visionRange, visionFov, aquatic, speciesId] × creatureCount */
  creatureBuffer: Float32Array;
  carcassCount: number;
  /** Buffer plat : [x, y, decayRatio] × carcassCount */
  carcassBuffer: Float32Array;
  biteEffects: BiteEffect[];
  activeSpeciesCount: number;
  totalSpeciesCount: number;
  maxGeneration: number;
  dietCounts: DietCounts;
  sexualBirthCount: number;
  asexualBirthCount: number;
  pheromoneCols: number;
  pheromoneRows: number;
  /** Buffer plat : [green0..255, red0..255] × (pheromoneCols * pheromoneRows) */
  pheromoneBuffer: Uint8Array;
  climate: ClimateModifiers;
  randomEventsMode: RandomEventsMode;
  headlessActive: boolean;
  advanceRemainingTicks: number;
  selectedCreature: InspectedCreatureDetail | null;
  observatoryData: {
    history: HistoryPoint[];
    species: SpeciesSummary[];
    eventMarkers: EventHistoryMarker[];
  } | null;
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
  lifeOrigin: 'mixed',
  initialFauna: 'complete',
  seaLevel: 0.42,
  mountainStrength: 1.0,
  baseTemperature: 16,
  baseHumidity: 0.55,
  seasonIntensity: 0.65,
  initialCreatures: 60,
  mutationRate: 0.12,
  mutationStrength: 0.2,
  autoReseed: true,
  worldWidth: MAP_SIZE_DIMENSIONS.medium.cols * MAP_SIZE_DIMENSIONS.medium.cellSize,
  worldHeight: MAP_SIZE_DIMENSIONS.medium.rows * MAP_SIZE_DIMENSIONS.medium.cellSize,
};

export const BASE_TICKS_PER_SECOND = 60;
export const TICKS_PER_YEAR = 7200; // 2 minutes par année à ×1 (30 s par saison)
export const PLANT_STRIDE = 4; // [x, y, energy, kind]
export const CREATURE_STRIDE = 13; // [x, y, angle, size, energyRatio, hue, swimPhase, diet, id, visionRange, visionFov, aquatic, speciesId]
export const CARCASS_STRIDE = 3; // [x, y, decayRatio]

export const SAVE_FORMAT_VERSION = 5 as const;

export interface SerializedBrain {
  wIH: number[];
  bH: number[];
  wHO: number[];
  bO: number[];
}

export interface SerializedGenome {
  size: number;
  maxSpeed: number;
  visionRange: number;
  visionFov: number;
  diet: number;
  optimalTemp: number;
  aquatic: number;
  hue: number;
}

export interface SerializedPlant {
  id: number;
  x: number;
  y: number;
  cellIdx: number;
  energy: number;
  age: number;
  maxAge: number;
  kind: 0 | 1 | 2 | 3 | 4;
  seedCooldown: number;
}

export interface SerializedCreature {
  id: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  energy: number;
  maxEnergy: number;
  age: number;
  maxAge: number;
  swimPhase: number;
  reproCooldown: number;
  attackCooldown: number;
  genome: SerializedGenome;
  brain: SerializedBrain;
  speciesId: number;
  generation: number;
  offspringCount: number;
  nearbyKinCount?: number;
  memory?: number[];
  lastInputs?: number[];
  lastHidden?: number[];
  lastOutputs?: number[];
}

export interface SerializedCarcass {
  x: number;
  y: number;
  energy: number;
  maxEnergy: number;
}

export interface SerializedSpeciesRecord {
  id: number;
  name: string;
  parentId: number | null;
  hue: number;
  createdTick: number;
  extinctTick: number | null;
  founderGenome: SerializedGenome;
  founderBrain: SerializedBrain;
  livingCount: number;
  totalBorn: number;
}

export interface SerializedWorldState {
  format: 'bioforge-world';
  formatVersion: typeof SAVE_FORMAT_VERSION;
  savedAt: string;
  name?: string;
  config: SimulationConfig;
  tick: number;
  rngState: number;
  heartbeatPhase: number;
  plants: {
    nextId: number;
    items: SerializedPlant[];
  };
  creatures: {
    nextId: number;
    items: SerializedCreature[];
    carcasses: SerializedCarcass[];
  };
  species: {
    nextId: number;
    items: SerializedSpeciesRecord[];
  };
  history: {
    sampleInterval: number;
    points: HistoryPoint[];
  };
  pheromones: {
    cols: number;
    rows: number;
    cellSize: number;
    green: number[];
    red: number[];
  };
  birthStats?: {
    sexual: number;
    asexual: number;
  };
  events?: SerializedEventsState;
}

export interface SavedWorldMeta {
  id: string;
  name: string;
  isAutosave: boolean;
  savedAt: string;
  seed: string;
  mapSize: MapSizePreset;
  tick: number;
  year: number;
  season: SeasonId;
  creatureCount: number;
  plantCount: number;
  activeSpeciesCount: number;
  maxGeneration: number;
  thumbnail?: string;
}

export interface SavedWorldRecord {
  id: string;
  meta: SavedWorldMeta;
  state: SerializedWorldState;
}
