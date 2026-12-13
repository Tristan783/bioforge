import type {
  RandomEventsMode,
  SerializedWorldState,
  SimulationConfig,
  SimulationSnapshot,
  SimulationSpeed,
  TerrainData,
  TriggerableEventType,
} from './types';

/** Messages envoyés par le thread principal (UI) vers le Web Worker */
export type MainToWorkerMessage =
  | { type: 'INIT'; config: SimulationConfig }
  | { type: 'UPDATE_CONFIG'; config: Partial<SimulationConfig> }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'STEP'; count?: number }
  | { type: 'SET_SPEED'; speed: SimulationSpeed }
  | { type: 'RESET'; config?: Partial<SimulationConfig> }
  | { type: 'SELECT_CREATURE'; creatureId: number | null }
  | { type: 'ADVANCE_TICKS'; count: number }
  | { type: 'SET_OBSERVATORY_OPEN'; open: boolean }
  | { type: 'TRIGGER_EVENT'; eventType: TriggerableEventType; x?: number; y?: number }
  | { type: 'SET_RANDOM_EVENTS_MODE'; mode: RandomEventsMode }
  | { type: 'CLEAR_EVENTS' }
  | { type: 'REQUEST_SERIALIZE'; requestId: string }
  | { type: 'LOAD_STATE'; state: SerializedWorldState };

/** Messages envoyés par le Web Worker vers le thread principal (UI + Rendu) */
export type WorkerToMainMessage =
  | { type: 'READY' }
  | { type: 'TERRAIN'; terrain: TerrainData }
  | { type: 'SNAPSHOT'; snapshot: SimulationSnapshot }
  | { type: 'SERIALIZED_STATE'; requestId: string; state: SerializedWorldState }
  | { type: 'STATE_LOADED'; tick: number; seed: string }
  | { type: 'ERROR'; message: string };
