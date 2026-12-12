import { Simulation } from '../engine/simulation';
import type { MainToWorkerMessage, WorkerToMainMessage } from '../shared/protocol';
import {
  BASE_TICKS_PER_SECOND,
  DEFAULT_SIMULATION_CONFIG,
  type SimulationSpeed,
} from '../shared/types';

/**
 * Web Worker exécutant le moteur BioForge en arrière-plan.
 * Il exécute jusqu'à N ticks par tranche selon la vitesse (×1 à ×50)
 * tout en limitant l'envoi de snapshots à ~60 Hz pour ne pas saturer l'écran.
 */

interface WorkerGlobalScopeLike {
  postMessage: (message: WorkerToMainMessage) => void;
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<MainToWorkerMessage>) => void,
  ) => void;
}

const workerScope = self as unknown as WorkerGlobalScopeLike;

const simulation = new Simulation(DEFAULT_SIMULATION_CONFIG);
let running = false;
let speed: SimulationSpeed = 1;
let loopTimer: ReturnType<typeof setInterval> | null = null;

// Mesure réelle des ticks/seconde (TPS)
let lastFrameTime = performance.now();
let tickAccumulator = 0;
let measuredTps = 0;
let tpsWindowStart = performance.now();
let ticksInWindow = 0;

function post(message: WorkerToMainMessage): void {
  workerScope.postMessage(message);
}

function sendSnapshot(): void {
  post({
    type: 'SNAPSHOT',
    snapshot: simulation.getSnapshot(running, speed, measuredTps),
  });
}

function startLoop(): void {
  if (loopTimer !== null) return;
  lastFrameTime = performance.now();
  tpsWindowStart = lastFrameTime;
  ticksInWindow = 0;
  tickAccumulator = 0;

  loopTimer = setInterval(() => {
    if (!running) return;

    const now = performance.now();
    // On borne dt à 100ms pour éviter une explosion de ticks si l'onglet était en veille
    const dtSeconds = Math.min((now - lastFrameTime) / 1000, 0.1);
    lastFrameTime = now;

    const targetTps = BASE_TICKS_PER_SECOND * speed;
    tickAccumulator += dtSeconds * targetTps;

    // On exécute un lot de ticks dans cette tranche (~16ms)
    const ticksToRun = Math.min(Math.floor(tickAccumulator), 200);
    if (ticksToRun > 0) {
      tickAccumulator -= ticksToRun;
      for (let i = 0; i < ticksToRun; i += 1) {
        simulation.step();
      }
      ticksInWindow += ticksToRun;
    }

    const tpsElapsed = now - tpsWindowStart;
    if (tpsElapsed >= 500) {
      measuredTps = Math.round((ticksInWindow / tpsElapsed) * 1000);
      ticksInWindow = 0;
      tpsWindowStart = now;
    }

    sendSnapshot();
  }, 16);
}

function stopLoop(): void {
  if (loopTimer !== null) {
    clearInterval(loopTimer);
    loopTimer = null;
  }
  measuredTps = 0;
}

workerScope.addEventListener('message', (event) => {
  const msg = event.data;

  try {
    switch (msg.type) {
      case 'INIT':
        simulation.reset(msg.config);
        running = false;
        stopLoop();
        sendSnapshot();
        break;

      case 'PLAY':
        running = true;
        startLoop();
        sendSnapshot();
        break;

      case 'PAUSE':
        running = false;
        stopLoop();
        sendSnapshot();
        break;

      case 'STEP': {
        running = false;
        stopLoop();
        const count = msg.count ?? 1;
        for (let i = 0; i < count; i += 1) {
          simulation.step();
        }
        sendSnapshot();
        break;
      }

      case 'SET_SPEED':
        speed = msg.speed;
        sendSnapshot();
        break;

      case 'RESET':
        simulation.reset(msg.config);
        tickAccumulator = 0;
        ticksInWindow = 0;
        sendSnapshot();
        break;
    }
  } catch (err) {
    post({
      type: 'ERROR',
      message: err instanceof Error ? err.message : 'Erreur inconnue dans le Worker',
    });
  }
});

post({ type: 'READY' });
sendSnapshot();
