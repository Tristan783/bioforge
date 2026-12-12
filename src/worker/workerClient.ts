import type { MainToWorkerMessage, WorkerToMainMessage } from '../shared/protocol';
import type { SimulationConfig, SimulationSnapshot, SimulationSpeed } from '../shared/types';

export interface WorkerClientHandlers {
  onSnapshot: (snapshot: SimulationSnapshot) => void;
  onError?: (message: string) => void;
}

/**
 * Client typé côté thread principal pour communiquer avec le Web Worker de simulation.
 */
export class SimulationWorkerClient {
  private worker: Worker;

  constructor(handlers: WorkerClientHandlers) {
    this.worker = new Worker(new URL('./sim.worker.ts', import.meta.url), {
      type: 'module',
    });

    this.worker.addEventListener('message', (event: MessageEvent<WorkerToMainMessage>) => {
      const msg = event.data;
      if (msg.type === 'SNAPSHOT') {
        handlers.onSnapshot(msg.snapshot);
      } else if (msg.type === 'ERROR') {
        handlers.onError?.(msg.message);
      }
    });

    this.worker.addEventListener('error', (event) => {
      handlers.onError?.(event.message || 'Erreur fatale du Web Worker');
    });
  }

  private send(message: MainToWorkerMessage): void {
    this.worker.postMessage(message);
  }

  init(config: SimulationConfig): void {
    this.send({ type: 'INIT', config });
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
    this.send({ type: 'RESET', config });
  }

  dispose(): void {
    this.worker.terminate();
  }
}
