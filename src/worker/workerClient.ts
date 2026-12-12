import type { MainToWorkerMessage, WorkerToMainMessage } from '../shared/protocol';
import type {
  SimulationConfig,
  SimulationSnapshot,
  SimulationSpeed,
  TerrainData,
} from '../shared/types';

export interface WorkerClientHandlers {
  onSnapshot: (snapshot: SimulationSnapshot) => void;
  onTerrain: (terrain: TerrainData) => void;
  onError?: (message: string) => void;
}

/**
 * Client typé côté thread principal pour communiquer avec le Web Worker de simulation.
 *
 * Intègre un mécanisme de coalescing pour `updateConfig` : si le Worker est déjà en train
 * de générer un terrain, on ne garde que la toute dernière configuration demandée afin
 * d'éviter toute file d'attente ou retard quand l'utilisateur glisse vite un curseur.
 */
export class SimulationWorkerClient {
  private worker: Worker;
  private terrainBusy = false;
  private pendingConfig: Partial<SimulationConfig> | null = null;

  constructor(handlers: WorkerClientHandlers) {
    this.worker = new Worker(new URL('./sim.worker.ts', import.meta.url), {
      type: 'module',
    });

    this.worker.addEventListener('message', (event: MessageEvent<WorkerToMainMessage>) => {
      const msg = event.data;
      if (msg.type === 'SNAPSHOT') {
        handlers.onSnapshot(msg.snapshot);
      } else if (msg.type === 'TERRAIN') {
        handlers.onTerrain(msg.terrain);
        if (this.pendingConfig !== null) {
          const next = this.pendingConfig;
          this.pendingConfig = null;
          this.send({ type: 'UPDATE_CONFIG', config: next });
        } else {
          this.terrainBusy = false;
        }
      } else if (msg.type === 'ERROR') {
        this.terrainBusy = false;
        this.pendingConfig = null;
        handlers.onError?.(msg.message);
      }
    });

    this.worker.addEventListener('error', (event) => {
      this.terrainBusy = false;
      this.pendingConfig = null;
      handlers.onError?.(event.message || 'Erreur fatale du Web Worker');
    });
  }

  private send(message: MainToWorkerMessage): void {
    this.worker.postMessage(message);
  }

  init(config: SimulationConfig): void {
    this.terrainBusy = true;
    this.pendingConfig = null;
    this.send({ type: 'INIT', config });
  }

  updateConfig(config: Partial<SimulationConfig>): void {
    if (this.terrainBusy) {
      this.pendingConfig = config;
      return;
    }
    this.terrainBusy = true;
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

  reset(config?: Partial<SimulationConfig>): void {
    this.terrainBusy = true;
    this.pendingConfig = null;
    this.send({ type: 'RESET', config });
  }

  dispose(): void {
    this.worker.terminate();
  }
}
