import { Simulation } from '../engine/simulation';
import type { MainToWorkerMessage, WorkerToMainMessage } from '../shared/protocol';
import {
  BASE_TICKS_PER_SECOND,
  DEFAULT_SIMULATION_CONFIG,
  type SimulationSpeed,
} from '../shared/types';

interface WorkerGlobalScopeLike {
  postMessage: (message: WorkerToMainMessage) => void;
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<MainToWorkerMessage>) => void,
  ) => void;
}

const workerScope = self as unknown as WorkerGlobalScopeLike;

const MAX_SLICE_MS = 10;
const SLICE_DELAY_MS = 4;
const SNAPSHOT_INTERVAL_MS = 20; // ~50 Hz max

const simulation = new Simulation(DEFAULT_SIMULATION_CONFIG);
let running = false;
let speed: SimulationSpeed = 1;
let loopTimer: ReturnType<typeof setTimeout> | null = null;

let lastFrameTime = performance.now();
let lastSnapshotTime = 0;
let tickAccumulator = 0;
let measuredTps = 0;
let tpsWindowStart = performance.now();
let ticksInWindow = 0;

function post(message: WorkerToMainMessage): void {
  workerScope.postMessage(message);
}

function sendTerrain(): void {
  post({
    type: 'TERRAIN',
    terrain: simulation.terrain,
  });
}

function sendSnapshot(): void {
  lastSnapshotTime = performance.now();
  post({
    type: 'SNAPSHOT',
    snapshot: simulation.getSnapshot(running, speed, measuredTps),
  });
}

function runSlice(): void {
  loopTimer = null;
  if (!running) return;

  const sliceStart = performance.now();
  const dtSeconds = Math.min((sliceStart - lastFrameTime) / 1000, 0.05);
  lastFrameTime = sliceStart;

  const targetTps = BASE_TICKS_PER_SECOND * speed;
  tickAccumulator += dtSeconds * targetTps;

  let ticksRan = 0;
  while (tickAccumulator >= 1 && performance.now() - sliceStart < MAX_SLICE_MS) {
    simulation.step();
    tickAccumulator -= 1;
    ticksRan += 1;
  }

  // Si la limite CPU de la tranche est atteinte, on efface le reliquat pour éviter
  // toute dette accumulée lors du retour de ×50 vers ×1.
  if (tickAccumulator >= 1) {
    tickAccumulator = 0;
  }

  ticksInWindow += ticksRan;

  const now = performance.now();
  const tpsElapsed = now - tpsWindowStart;
  if (tpsElapsed >= 500) {
    measuredTps = Math.round((ticksInWindow / tpsElapsed) * 1000);
    ticksInWindow = 0;
    tpsWindowStart = now;
  }

  if (now - lastSnapshotTime >= SNAPSHOT_INTERVAL_MS) {
    sendSnapshot();
  }

  if (running) {
    loopTimer = setTimeout(runSlice, SLICE_DELAY_MS);
  }
}

function startLoop(): void {
  if (loopTimer !== null) return;
  lastFrameTime = performance.now();
  tpsWindowStart = lastFrameTime;
  ticksInWindow = 0;
  tickAccumulator = 0;
  loopTimer = setTimeout(runSlice, 0);
}

function stopLoop(): void {
  if (loopTimer !== null) {
    clearTimeout(loopTimer);
    loopTimer = null;
  }
  tickAccumulator = 0;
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
        sendTerrain();
        sendSnapshot();
        break;

      case 'UPDATE_CONFIG': {
        const terrainChanged = simulation.applyConfig(msg.config);
        if (terrainChanged) {
          tickAccumulator = 0;
          ticksInWindow = 0;
          sendTerrain();
        }
        sendSnapshot();
        break;
      }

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
        tickAccumulator = 0;
        lastFrameTime = performance.now();
        tpsWindowStart = lastFrameTime;
        ticksInWindow = 0;
        sendSnapshot();
        break;

      case 'RESET':
        simulation.reset(msg.config);
        tickAccumulator = 0;
        ticksInWindow = 0;
        sendTerrain();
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
sendTerrain();
sendSnapshot();
