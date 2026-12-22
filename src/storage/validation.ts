import { BRAIN_HIDDEN, BRAIN_INPUTS, BRAIN_OUTPUTS } from '../engine/brain';
import {
  DEFAULT_SIMULATION_CONFIG,
  MAP_SIZE_DIMENSIONS,
  SAVE_FORMAT_VERSION,
  resolveConfigDimensions,
  type InitialFaunaMode,
  type LifeOrigin,
  type MapSizePreset,
  type SerializedWorldState,
  type SimulationConfig,
} from '../shared/types';

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

function isNumberArray(val: unknown): val is number[] {
  return Array.isArray(val) && val.every((item) => isFiniteNumber(item));
}

function isMapSize(val: unknown): val is MapSizePreset {
  return typeof val === 'string' && val in MAP_SIZE_DIMENSIONS;
}

function isLifeOrigin(val: unknown): val is LifeOrigin {
  return val === 'mixed' || val === 'land' || val === 'ocean';
}

function validateConfig(raw: unknown): SimulationConfig {
  if (!isRecord(raw)) {
    throw new Error('Configuration du monde manquante ou invalide.');
  }
  if (typeof raw.seed !== 'string' || raw.seed.length === 0) {
    throw new Error('La graine (seed) du monde est manquante ou invalide.');
  }
  if (!isMapSize(raw.mapSize)) {
    throw new Error('Taille de carte invalide dans le fichier.');
  }
  if (!isLifeOrigin(raw.lifeOrigin)) {
    throw new Error('Origine de la vie invalide dans le fichier.');
  }

  const numericKeys: (keyof SimulationConfig)[] = [
    'seaLevel',
    'mountainStrength',
    'baseTemperature',
    'baseHumidity',
    'seasonIntensity',
    'initialCreatures',
    'mutationRate',
    'mutationStrength',
  ];

  for (const key of numericKeys) {
    if (!isFiniteNumber(raw[key])) {
      throw new Error(`Paramètre numérique "${key}" invalide.`);
    }
  }

  if (typeof raw.autoReseed !== 'boolean') {
    throw new Error('Paramètre "autoReseed" invalide.');
  }

  const initialFauna: InitialFaunaMode =
    raw.initialFauna === 'herbivores' ? 'herbivores' : 'complete';

  return resolveConfigDimensions(
    {
      seed: raw.seed,
      mapSize: raw.mapSize,
      lifeOrigin: raw.lifeOrigin,
      initialFauna,
      seaLevel: raw.seaLevel as number,
      mountainStrength: raw.mountainStrength as number,
      baseTemperature: raw.baseTemperature as number,
      baseHumidity: raw.baseHumidity as number,
      seasonIntensity: raw.seasonIntensity as number,
      initialCreatures: raw.initialCreatures as number,
      mutationRate: raw.mutationRate as number,
      mutationStrength: raw.mutationStrength as number,
      autoReseed: raw.autoReseed,
    },
    DEFAULT_SIMULATION_CONFIG,
  );
}

/**
 * Valide structurellement un état sérialisé BioForge avant chargement dans le moteur.
 * Lève une erreur explicite en français si le format est inconnu ou corrompu.
 */
export function validateSerializedWorld(raw: unknown): SerializedWorldState {
  if (!isRecord(raw)) {
    throw new Error('Le fichier ne contient pas un objet JSON valide.');
  }
  if (raw.format !== 'bioforge-world') {
    throw new Error('Format de fichier non reconnu (attendu : bioforge-world).');
  }
  if (raw.formatVersion !== SAVE_FORMAT_VERSION) {
    throw new Error(
      `Version de sauvegarde non supportée (${String(raw.formatVersion)}).`,
    );
  }
  if (typeof raw.savedAt !== 'string') {
    throw new Error('Horodatage de sauvegarde manquant.');
  }
  if (!isFiniteNumber(raw.tick) || raw.tick < 0) {
    throw new Error('Compteur de ticks invalide.');
  }
  if (!isFiniteNumber(raw.rngState)) {
    throw new Error('État interne RNG manquant ou invalide.');
  }
  if (!isFiniteNumber(raw.heartbeatPhase)) {
    throw new Error('Phase de simulation manquante ou invalide.');
  }

  const config = validateConfig(raw.config);

  if (!isRecord(raw.plants) || !isFiniteNumber(raw.plants.nextId) || !Array.isArray(raw.plants.items)) {
    throw new Error('Données des plantes manquantes ou corrompues.');
  }
  if (
    !isRecord(raw.creatures) ||
    !isFiniteNumber(raw.creatures.nextId) ||
    !Array.isArray(raw.creatures.items) ||
    !Array.isArray(raw.creatures.carcasses)
  ) {
    throw new Error('Données des créatures manquantes ou corrompues.');
  }
  if (!isRecord(raw.species) || !isFiniteNumber(raw.species.nextId) || !Array.isArray(raw.species.items)) {
    throw new Error('Données phylogénétiques des espèces manquantes ou corrompues.');
  }
  if (
    !isRecord(raw.history) ||
    !isFiniteNumber(raw.history.sampleInterval) ||
    !Array.isArray(raw.history.points)
  ) {
    throw new Error('Historique des courbes manquant ou corrompu.');
  }
  if (
    !isRecord(raw.pheromones) ||
    !isFiniteNumber(raw.pheromones.cols) ||
    !isFiniteNumber(raw.pheromones.rows) ||
    !isFiniteNumber(raw.pheromones.cellSize) ||
    !isNumberArray(raw.pheromones.green) ||
    !isNumberArray(raw.pheromones.red)
  ) {
    throw new Error('Données des phéromones manquantes ou corrompues.');
  }

  // Vérification légère d'intégrité sur un échantillon d'éléments
  for (let i = 0; i < raw.creatures.items.length; i += 1) {
    const c = raw.creatures.items[i];
    if (
      !isRecord(c) ||
      !isFiniteNumber(c.id) ||
      !isFiniteNumber(c.x) ||
      !isFiniteNumber(c.y) ||
      !isRecord(c.genome) ||
      !isFiniteNumber(c.genome.aquatic) ||
      !isRecord(c.brain) ||
      !isNumberArray(c.brain.wIH) ||
      c.brain.wIH.length !== BRAIN_INPUTS * BRAIN_HIDDEN ||
      !isNumberArray(c.brain.wHO) ||
      c.brain.wHO.length !== BRAIN_HIDDEN * BRAIN_OUTPUTS
    ) {
      throw new Error(`Créature #${i + 1} corrompue dans la sauvegarde.`);
    }
  }

  if (raw.events !== undefined) {
    const ev = raw.events;
    if (
      !isRecord(ev) ||
      !isFiniteNumber(ev.nextEventId) ||
      !isFiniteNumber(ev.lastRandomEventTick) ||
      (ev.randomEventsMode !== 'off' &&
        ev.randomEventsMode !== 'rare' &&
        ev.randomEventsMode !== 'frequent') ||
      !Array.isArray(ev.activeEvents) ||
      !Array.isArray(ev.craters) ||
      !Array.isArray(ev.markers) ||
      !Array.isArray(ev.shockwaves)
    ) {
      throw new Error("Données d'événements climatiques corrompues dans la sauvegarde.");
    }
  }

  return {
    ...(raw as unknown as SerializedWorldState),
    config,
  };
}

export function parseBioForgeJson(text: string): SerializedWorldState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Impossible de lire le JSON (syntaxe invalide).');
  }
  return validateSerializedWorld(parsed);
}

export function stringifyBioForgeJson(state: SerializedWorldState): string {
  return JSON.stringify(state);
}

export function buildSaveFilename(name: string, seed: string, tick: number): string {
  const base = (name.trim() || seed.trim() || 'monde')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const slug = base || 'monde';
  return `bioforge-${slug}-t${Math.max(0, Math.floor(tick))}.bioforge.json`;
}
