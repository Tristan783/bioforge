import {
  DEFAULT_SIMULATION_CONFIG,
  type SimulationConfig,
  type SimulationSnapshot,
  type SimulationSpeed,
} from '../shared/types';
import { SeededRng } from './rng';

/**
 * Moteur de simulation BioForge (100 % pur, sans aucune dépendance au DOM ou à React).
 *
 * Au Step 0, il gère l'horloge (ticks), la graine déterministe et les snapshots.
 * Aux étapes suivantes, il orchestrera le terrain (Step 1), les saisons et plantes (Step 2),
 * puis les créatures, cerveaux neuronaux et espèces (Steps 3-4).
 */
export class Simulation {
  private config: SimulationConfig;
  private rng: SeededRng;
  private tickCount = 0;
  private heartbeatPhase = 0;

  constructor(config: Partial<SimulationConfig> = {}) {
    this.config = { ...DEFAULT_SIMULATION_CONFIG, ...config };
    this.rng = new SeededRng(this.config.seed);
    this.heartbeatPhase = this.rng.next() * Math.PI * 2;
  }

  get tick(): number {
    return this.tickCount;
  }

  get seed(): string {
    return this.config.seed;
  }

  /** Fait avancer la simulation d'un pas de temps fixe (1 tick). */
  step(): void {
    this.tickCount += 1;
    // Petit battement déterministe pour vérifier le pipeline Engine -> Worker -> Canvas au Step 0
    this.heartbeatPhase = (this.heartbeatPhase + 0.04 + this.rng.next() * 0.005) % (Math.PI * 2);
  }

  /** Réinitialise la simulation avec la même graine ou une nouvelle configuration. */
  reset(nextConfig?: Partial<SimulationConfig>): void {
    this.config = { ...this.config, ...nextConfig };
    this.rng = new SeededRng(this.config.seed);
    this.tickCount = 0;
    this.heartbeatPhase = this.rng.next() * Math.PI * 2;
  }

  /** Construit un snapshot léger prêt à être envoyé au thread principal. */
  getSnapshot(running: boolean, speed: SimulationSpeed, ticksPerSecond: number): SimulationSnapshot {
    return {
      tick: this.tickCount,
      seed: this.config.seed,
      worldWidth: this.config.worldWidth,
      worldHeight: this.config.worldHeight,
      running,
      speed,
      ticksPerSecond,
      heartbeatPhase: this.heartbeatPhase,
    };
  }
}
