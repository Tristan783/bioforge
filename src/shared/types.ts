export type SimulationSpeed = 1 | 2 | 5 | 15 | 50;

export interface SimulationConfig {
  seed: string;
  worldWidth: number;
  worldHeight: number;
}

export interface SimulationSnapshot {
  tick: number;
  seed: string;
  worldWidth: number;
  worldHeight: number;
  running: boolean;
  speed: SimulationSpeed;
  ticksPerSecond: number;
  /** Valeur déterministe de démonstration (Step 0) pour vérifier le RNG dans le Worker */
  heartbeatPhase: number;
}

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  seed: 'bioforge-alpha',
  worldWidth: 1600,
  worldHeight: 1000,
};

export const BASE_TICKS_PER_SECOND = 60;
