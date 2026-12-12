import {
  DEFAULT_SIMULATION_CONFIG,
  resolveConfigDimensions,
  type DietCounts,
  type SeasonState,
  type SimulationConfig,
  type SimulationSnapshot,
  type SimulationSpeed,
  type TerrainData,
} from '../shared/types';
import { CreatureSystem } from './creatures';
import { PlantSystem } from './plants';
import { SeededRng } from './rng';
import { getSeasonState } from './seasons';
import { generateTerrain } from './terrain';

const PLANT_UPDATE_INTERVAL = 4;

/**
 * Moteur de simulation BioForge (100 % pur, sans aucune dépendance au DOM ou à React).
 *
 * Step 4 : intègre les génomes continus, cerveaux neuronaux, chaîne alimentaire complète
 * et détection automatique d'espèces.
 */
export class Simulation {
  private config: SimulationConfig;
  private rng: SeededRng;
  private terrainData: TerrainData;
  private seasonState: SeasonState;
  private plants: PlantSystem;
  private creatures: CreatureSystem;
  private tickCount = 0;
  private heartbeatPhase = 0;

  constructor(config: Partial<SimulationConfig> = {}) {
    this.config = resolveConfigDimensions(config, DEFAULT_SIMULATION_CONFIG);
    this.rng = new SeededRng(this.config.seed);
    this.terrainData = generateTerrain(this.config);
    this.seasonState = getSeasonState(0, this.config.seasonIntensity);
    this.plants = new PlantSystem(
      this.terrainData,
      this.config.mapSize,
      this.rng,
      this.seasonState,
    );
    this.creatures = new CreatureSystem(this.terrainData, this.config, this.rng);
    this.heartbeatPhase = this.rng.next() * Math.PI * 2;
  }

  get tick(): number {
    return this.tickCount;
  }

  get seed(): string {
    return this.config.seed;
  }

  get terrain(): TerrainData {
    return this.terrainData;
  }

  get season(): SeasonState {
    return this.seasonState;
  }

  get plantCount(): number {
    return this.plants.count;
  }

  get creatureCount(): number {
    return this.creatures.count;
  }

  get carcassCount(): number {
    return this.creatures.carcassCount;
  }

  get activeSpeciesCount(): number {
    return this.creatures.activeSpecies;
  }

  get totalSpeciesCount(): number {
    return this.creatures.totalSpecies;
  }

  get maxGeneration(): number {
    return this.creatures.highestGeneration;
  }

  get dietCounts(): DietCounts {
    return this.creatures.currentDietCounts;
  }

  /** Fait avancer la simulation d'un pas de temps fixe (1 tick). */
  step(): void {
    this.tickCount += 1;
    this.seasonState = getSeasonState(this.tickCount, this.config.seasonIntensity);

    if (this.tickCount % PLANT_UPDATE_INTERVAL === 0) {
      this.plants.update(this.terrainData, this.rng, this.seasonState, PLANT_UPDATE_INTERVAL);
    }

    this.creatures.update(
      this.terrainData,
      this.plants,
      this.rng,
      this.seasonState,
      this.config,
      this.tickCount,
    );

    this.heartbeatPhase = (this.heartbeatPhase + 0.04 + this.rng.next() * 0.005) % (Math.PI * 2);
  }

  /**
   * Applique une mise à jour de configuration.
   * Retourne `true` si le terrain / la population doivent être régénérés (reset),
   * ou `false` si seuls des paramètres évolutifs/climatiques à chaud ont changé.
   */
  applyConfig(partial: Partial<SimulationConfig>): boolean {
    const next = resolveConfigDimensions(partial, this.config);
    const needsReset =
      next.seed !== this.config.seed ||
      next.mapSize !== this.config.mapSize ||
      next.seaLevel !== this.config.seaLevel ||
      next.mountainStrength !== this.config.mountainStrength ||
      next.baseTemperature !== this.config.baseTemperature ||
      next.baseHumidity !== this.config.baseHumidity ||
      next.initialCreatures !== this.config.initialCreatures;

    if (needsReset) {
      this.reset(next);
      return true;
    }

    this.config = next;
    this.seasonState = getSeasonState(this.tickCount, this.config.seasonIntensity);
    return false;
  }

  /** Réinitialise la simulation et régénère terrain, plantes, créatures et lignées. */
  reset(nextConfig?: Partial<SimulationConfig>): void {
    this.config = resolveConfigDimensions(nextConfig ?? {}, this.config);
    this.rng = new SeededRng(this.config.seed);
    this.terrainData = generateTerrain(this.config);
    this.tickCount = 0;
    this.seasonState = getSeasonState(0, this.config.seasonIntensity);
    this.plants = new PlantSystem(
      this.terrainData,
      this.config.mapSize,
      this.rng,
      this.seasonState,
    );
    this.creatures = new CreatureSystem(this.terrainData, this.config, this.rng);
    this.heartbeatPhase = this.rng.next() * Math.PI * 2;
  }

  /** Construit un snapshot léger prêt à être envoyé au thread principal. */
  getSnapshot(running: boolean, speed: SimulationSpeed, ticksPerSecond: number): SimulationSnapshot {
    return {
      tick: this.tickCount,
      config: { ...this.config },
      worldWidth: this.config.worldWidth,
      worldHeight: this.config.worldHeight,
      running,
      speed,
      ticksPerSecond,
      heartbeatPhase: this.heartbeatPhase,
      season: { ...this.seasonState },
      plantCount: this.plants.count,
      plantBuffer: this.plants.packBuffer(),
      creatureCount: this.creatures.count,
      creatureBuffer: this.creatures.packCreatureBuffer(),
      carcassCount: this.creatures.carcassCount,
      carcassBuffer: this.creatures.packCarcassBuffer(),
      activeSpeciesCount: this.creatures.activeSpecies,
      totalSpeciesCount: this.creatures.totalSpecies,
      maxGeneration: this.creatures.highestGeneration,
      dietCounts: { ...this.creatures.currentDietCounts },
    };
  }
}
