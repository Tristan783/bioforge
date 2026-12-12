import type { SimulationConfig, SimulationSnapshot, SimulationSpeed } from './types';

/** Messages envoyés par le thread principal (UI) vers le Web Worker */
export type MainToWorkerMessage =
  | { type: 'INIT'; config: SimulationConfig }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'STEP'; count?: number }
  | { type: 'SET_SPEED'; speed: SimulationSpeed }
  | { type: 'RESET'; config?: Partial<SimulationConfig> };

/** Messages envoyés par le Web Worker vers le thread principal (UI + Rendu) */
export type WorkerToMainMessage =
  | { type: 'READY' }
  | { type: 'SNAPSHOT'; snapshot: SimulationSnapshot }
  | { type: 'ERROR'; message: string };
