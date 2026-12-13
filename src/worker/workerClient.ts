import type { MainToWorkerMessage, WorkerToMainMessage } from '../shared/protocol';
import type {
  RandomEventsMode,
  SerializedWorldState,
  SimulationConfig,
  SimulationSnapshot,
  SimulationSpeed,
  TerrainData,
  TriggerableEventType,
} from '../shared/types';

export interface WorkerClientHandlers {
  onSnapshot: (snapshot: SimulationSnapshot) => void;
  onTerrain: (terrain: TerrainData) => void;
  onStateLoaded?: (tick: number, seed: string) => void;
  onError?: (message: string) => void;
}

function configMatches(partial: Partial<SimulationConfig>, full: SimulationConfig): boolean {
  for (const key of Object.keys(partial) as (keyof SimulationConfig)[]) {
    if (partial[key] !== undefined && partial[key] !== full[key]) {
      return false;
    }
  }
  return true;
}

/**
 * Client typé côté thread principal pour communiquer avec le Web Worker de simulation.
 */
export class SimulationWorkerClient {
  private worker: Worker;
  private configBusy = false;
  private inflightConfig: Partial<SimulationConfig> | null = null;
  private pendingConfig: Partial<SimulationConfig> | null = null;
  private serializeRequests = new Map<
    string,
    { resolve: (state: SerializedWorldState) => void; reject: (err: Error) => void }
  >();
  private serializeSeq = 0;

  constructor(handlers: WorkerClientHandlers) {
    this.worker = new Worker(new URL('./sim.worker.ts', import.meta.url), {
      type: 'module',
    });

    this.worker.addEventListener('message', (event: MessageEvent<WorkerToMainMessage>) => {
      const msg = event.data;
      if (msg.type === 'SNAPSHOT') {
        handlers.onSnapshot(msg.snapshot);
        if (
          this.configBusy &&
          this.inflightConfig &&
          configMatches(this.inflightConfig, msg.snapshot.config)
        ) {
          this.ackConfig();
        }
      } else if (msg.type === 'TERRAIN') {
        handlers.onTerrain(msg.terrain);
        this.ackConfig();
      } else if (msg.type === 'SERIALIZED_STATE') {
        const pending = this.serializeRequests.get(msg.requestId);
        if (pending) {
          this.serializeRequests.delete(msg.requestId);
          pending.resolve(msg.state);
        }
      } else if (msg.type === 'STATE_LOADED') {
        handlers.onStateLoaded?.(msg.tick, msg.seed);
      } else if (msg.type === 'ERROR') {
        this.configBusy = false;
        this.inflightConfig = null;
        this.pendingConfig = null;
        this.rejectPendingSerializations(msg.message);
        handlers.onError?.(msg.message);
      }
    });

    this.worker.addEventListener('error', (event) => {
      const message = event.message || 'Erreur fatale du Web Worker';
      this.configBusy = false;
      this.inflightConfig = null;
      this.pendingConfig = null;
      this.rejectPendingSerializations(message);
      handlers.onError?.(message);
    });
  }

  private rejectPendingSerializations(message: string): void {
    for (const pending of this.serializeRequests.values()) {
      pending.reject(new Error(message));
    }
    this.serializeRequests.clear();
  }

  private ackConfig(): void {
    if (this.pendingConfig !== null) {
      const next = this.pendingConfig;
      this.pendingConfig = null;
      this.inflightConfig = next;
      this.send({ type: 'UPDATE_CONFIG', config: next });
    } else {
      this.configBusy = false;
      this.inflightConfig = null;
    }
  }

  private send(message: MainToWorkerMessage): void {
    this.worker.postMessage(message);
  }

  init(config: SimulationConfig): void {
    this.configBusy = true;
    this.inflightConfig = config;
    this.pendingConfig = null;
    this.send({ type: 'INIT', config });
  }

  updateConfig(config: Partial<SimulationConfig>): void {
    if (this.configBusy) {
      this.pendingConfig = config;
      return;
    }
    this.configBusy = true;
    this.inflightConfig = config;
    this.send({ type: 'UPDATE_CONFIG', config });
  }

  play(): void {
    this.send({ type: 'PLAY' });
  }

  pause(): void {
    this.send({ type: 'PAUSE' });
  }

  step(count = 1): void {
    this.send({ type: 'STEP', count });
  }

  setSpeed(speed: SimulationSpeed): void {
    this.send({ type: 'SET_SPEED', speed });
  }

  advanceTicks(count: number): void {
    this.send({ type: 'ADVANCE_TICKS', count });
  }

  selectCreature(creatureId: number | null): void {
    this.send({ type: 'SELECT_CREATURE', creatureId });
  }

  setObservatoryOpen(open: boolean): void {
    this.send({ type: 'SET_OBSERVATORY_OPEN', open });
  }

  triggerEvent(eventType: TriggerableEventType, x?: number, y?: number): void {
    this.send({ type: 'TRIGGER_EVENT', eventType, x, y });
  }

  setRandomEventsMode(mode: RandomEventsMode): void {
    this.send({ type: 'SET_RANDOM_EVENTS_MODE', mode });
  }

  clearEvents(): void {
    this.send({ type: 'CLEAR_EVENTS' });
  }

  reset(config?: Partial<SimulationConfig>): void {
    this.configBusy = true;
    this.inflightConfig = config ?? null;
    this.pendingConfig = null;
    this.send({ type: 'RESET', config });
  }

  requestSerialize(): Promise<SerializedWorldState> {
    const requestId = `ser-${++this.serializeSeq}`;
    return new Promise<SerializedWorldState>((resolve, reject) => {
      this.serializeRequests.set(requestId, { resolve, reject });
      this.send({ type: 'REQUEST_SERIALIZE', requestId });
    });
  }

  loadState(state: SerializedWorldState): void {
    this.configBusy = false;
    this.inflightConfig = null;
    this.pendingConfig = null;
    this.send({ type: 'LOAD_STATE', state });
  }

  dispose(): void {
    this.rejectPendingSerializations('Worker arrêté');
    this.worker.terminate();
  }
}
