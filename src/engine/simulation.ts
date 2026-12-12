import {
  DEFAULT_SIMULATION_CONFIG,
  resolveConfigDimensions,
  type SimulationConfig,
  type SimulationSnapshot,
  type SimulationSpeed,
  type TerrainData,
} from '../shared/types';
import { SeededRng } from './rng';
import { generateTerrain } from './terrain';

/**
 * Moteur de simulation BioForge (100 % pur, sans aucune dépendance au DOM ou à React).
 *
 * Step 1 : intègre la génération procédurale déterministe du terrain.
 */
export class Simulation {
  private config: SimulationConfig;
  private rng: SeededRng;
  private terrainData: TerrainData;
  private tickCount = 0;
  private heartbeatPhase = 0;

  constructor(config: Partial<SimulationConfig> = {}) {
    this.config = resolveConfigDimensions(config, DEFAULT_SIMULATION_CONFIG);
    this.rng = new SeededRng(this.config.seed);
    this.terrainData = generateTerrain(this.config);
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

  /** Fait avancer la simulation d'un pas de temps fixe (1 tick). */
  step(): void {
    this.tickCount += 1;
    this.heartbeatPhase = (this.heartbeatPhase + 0.04 + this.rng.next() * 0.005) % (Math.PI * 2);
  }

  /** Réinitialise la simulation et régénère le terrain avec la nouvelle configuration. */
  reset(nextConfig?: Partial<SimulationConfig>): void {
    this.config = resolveConfigDimensions(nextConfig ?? {}, this.config);
    this.rng = new SeededRng(this.config.seed);
    this.terrainData = generateTerrain(this.config);
    this.tickCount = 0;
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
    };
  }
}
