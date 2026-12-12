import {
  DEFAULT_SIMULATION_CONFIG,
  resolveConfigDimensions,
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
 * Step 3 : intègre les créatures mobiles, leur physique terrain, l'alimentation et les carcasses.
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

  /** Fait avancer la simulation d'un pas de temps fixe (1 tick). */
  step(): void {
    this.tickCount += 1;
    this.seasonState = getSeasonState(this.tickCount, this.config.seasonIntensity);

    if (this.tickCount % PLANT_UPDATE_INTERVAL === 0) {
      this.plants.update(this.terrainData, this.rng, this.seasonState, PLANT_UPDATE_INTERVAL);
    }

    this.creatures.update(this.terrainData, this.plants, this.rng, this.seasonState);

    this.heartbeatPhase = (this.heartbeatPhase + 0.04 + this.rng.next() * 0.005) % (Math.PI * 2);
  }

  /** Réinitialise la simulation et régénère terrain, plantes et créatures. */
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
    };
  }
}
