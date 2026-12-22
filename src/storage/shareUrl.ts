import {
  DEFAULT_SIMULATION_CONFIG,
  MAP_SIZE_DIMENSIONS,
  type InitialFaunaMode,
  type LifeOrigin,
  type MapSizePreset,
  type SimulationConfig,
} from '../shared/types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function roundTo(v: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(v * factor) / factor;
}

/**
 * Encode la graine et les paramètres de monde modifiés dans une query string compacte.
 * Inclut toujours `seed` ; les autres paramètres ne sont ajoutés que s'ils diffèrent des défauts.
 */
export function encodeConfigToQuery(config: SimulationConfig): string {
  const params = new URLSearchParams();
  params.set('seed', config.seed);

  if (config.mapSize !== DEFAULT_SIMULATION_CONFIG.mapSize) {
    params.set('size', config.mapSize);
  }
  if (config.lifeOrigin !== DEFAULT_SIMULATION_CONFIG.lifeOrigin) {
    params.set('origin', config.lifeOrigin);
  }
  if (config.initialFauna !== DEFAULT_SIMULATION_CONFIG.initialFauna) {
    params.set('fauna', config.initialFauna);
  }
  if (Math.abs(config.seaLevel - DEFAULT_SIMULATION_CONFIG.seaLevel) >= 0.005) {
    params.set('sea', String(roundTo(config.seaLevel, 2)));
  }
  if (Math.abs(config.mountainStrength - DEFAULT_SIMULATION_CONFIG.mountainStrength) >= 0.01) {
    params.set('mtn', String(roundTo(config.mountainStrength, 2)));
  }
  if (Math.round(config.baseTemperature) !== Math.round(DEFAULT_SIMULATION_CONFIG.baseTemperature)) {
    params.set('temp', String(Math.round(config.baseTemperature)));
  }
  if (Math.abs(config.baseHumidity - DEFAULT_SIMULATION_CONFIG.baseHumidity) >= 0.01) {
    params.set('hum', String(roundTo(config.baseHumidity, 2)));
  }
  if (Math.abs(config.seasonIntensity - DEFAULT_SIMULATION_CONFIG.seasonIntensity) >= 0.01) {
    params.set('seas', String(roundTo(config.seasonIntensity, 2)));
  }
  if (Math.round(config.initialCreatures) !== Math.round(DEFAULT_SIMULATION_CONFIG.initialCreatures)) {
    params.set('pop', String(Math.round(config.initialCreatures)));
  }
  if (Math.abs(config.mutationRate - DEFAULT_SIMULATION_CONFIG.mutationRate) >= 0.005) {
    params.set('mr', String(roundTo(config.mutationRate, 2)));
  }
  if (Math.abs(config.mutationStrength - DEFAULT_SIMULATION_CONFIG.mutationStrength) >= 0.005) {
    params.set('ms', String(roundTo(config.mutationStrength, 2)));
  }
  if (config.autoReseed !== DEFAULT_SIMULATION_CONFIG.autoReseed) {
    params.set('reseed', config.autoReseed ? '1' : '0');
  }

  return params.toString();
}

export function buildShareUrl(config: SimulationConfig, currentHref: string): string {
  const url = new URL(currentHref);
  url.search = encodeConfigToQuery(config);
  return url.toString();
}

const SHARE_KEYS = [
  'seed',
  'size',
  'origin',
  'fauna',
  'sea',
  'mtn',
  'temp',
  'hum',
  'seas',
  'pop',
  'mr',
  'ms',
  'reseed',
];

const VALID_ORIGINS: readonly LifeOrigin[] = ['mixed', 'land', 'ocean'];
const VALID_FAUNA_MODES: readonly InitialFaunaMode[] = ['complete', 'herbivores'];

/**
 * Décode les paramètres de monde partagés depuis `window.location.search`.
 * Retourne `null` si aucun paramètre BioForge n'est présent dans l'URL.
 */
export function decodeConfigFromSearch(search: string): Partial<SimulationConfig> | null {
  const params = new URLSearchParams(search);
  const hasAnyParam = SHARE_KEYS.some((k) => params.has(k));
  if (!hasAnyParam) {
    return null;
  }

  const partial: Partial<SimulationConfig> = {};

  const seed = params.get('seed');
  if (seed !== null && seed.trim().length > 0) {
    partial.seed = seed.trim();
  }

  const size = params.get('size');
  if (size !== null && size in MAP_SIZE_DIMENSIONS) {
    partial.mapSize = size as MapSizePreset;
  }

  const origin = params.get('origin');
  if (origin !== null && VALID_ORIGINS.includes(origin as LifeOrigin)) {
    partial.lifeOrigin = origin as LifeOrigin;
  }

  const fauna = params.get('fauna');
  if (fauna !== null && VALID_FAUNA_MODES.includes(fauna as InitialFaunaMode)) {
    partial.initialFauna = fauna as InitialFaunaMode;
  }

  const parseClamped = (key: string, min: number, max: number): number | null => {
    const raw = params.get(key);
    if (raw === null) return null;
    const num = Number(raw);
    if (!Number.isFinite(num)) return null;
    return clamp(num, min, max);
  };

  const sea = parseClamped('sea', 0.25, 0.62);
  if (sea !== null) partial.seaLevel = sea;

  const mtn = parseClamped('mtn', 0.5, 1.7);
  if (mtn !== null) partial.mountainStrength = mtn;

  const temp = parseClamped('temp', -4, 34);
  if (temp !== null) partial.baseTemperature = Math.round(temp);

  const hum = parseClamped('hum', 0.1, 0.95);
  if (hum !== null) partial.baseHumidity = hum;

  const seas = parseClamped('seas', 0, 1);
  if (seas !== null) partial.seasonIntensity = seas;

  const pop = parseClamped('pop', 10, 200);
  if (pop !== null) partial.initialCreatures = Math.round(pop);

  const mr = parseClamped('mr', 0.01, 0.5);
  if (mr !== null) partial.mutationRate = mr;

  const ms = parseClamped('ms', 0.05, 0.6);
  if (ms !== null) partial.mutationStrength = ms;

  const reseed = params.get('reseed');
  if (reseed === '1' || reseed === 'true') {
    partial.autoReseed = true;
  } else if (reseed === '0' || reseed === 'false') {
    partial.autoReseed = false;
  }

  return partial;
}
