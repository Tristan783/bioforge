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
const SNAPSHOT_INTERVAL_MS = 20;

const TURBO_SLICE_MS = 38;
const TURBO_DELAY_MS = 2;
const TURBO_SNAPSHOT_MS = 220;

const simulation = new Simulation(DEFAULT_SIMULATION_CONFIG);
let running = false;
let speed: SimulationSpeed = 1;
let advanceRemaining = 0;
let loopTimer: ReturnType<typeof setTimeout> | null = null;

let lastFrameTime = performance.now();
let lastSnapshotTime = 0;
let tickAccumulator = 0;
let measuredTps = 0;
let tpsWindowStart = performance.now();
let ticksInWindow = 0;
let lastSentTerrainRevision = -1;

function post(message: WorkerToMainMessage): void {
  workerScope.postMessage(message);
}

function isHeadless(): boolean {
  return advanceRemaining > 0 || (running && speed === 'turbo');
}

function sendTerrain(): void {
  lastSentTerrainRevision = simulation.terrainRevision;
  post({
    type: 'TERRAIN',
    terrain: simulation.terrain,
  });
}

function sendSnapshot(forceFull = false): void {
  lastSnapshotTime = performance.now();
  const headless = !forceFull && isHeadless();
  if (!headless && simulation.terrainRevision !== lastSentTerrainRevision) {
    sendTerrain();
  }
  post({
    type: 'SNAPSHOT',
    snapshot: simulation.getSnapshot(running, speed, measuredTps, headless, advanceRemaining),
  });
}

function updateTps(now: number, ticksRan: number): void {
  ticksInWindow += ticksRan;
  const tpsElapsed = now - tpsWindowStart;
  if (tpsElapsed >= 450) {
    measuredTps = Math.round((ticksInWindow / tpsElapsed) * 1000);
    ticksInWindow = 0;
    tpsWindowStart = now;
  }
}

function runSlice(): void {
  loopTimer = null;
  if (!running && advanceRemaining <= 0) return;

  const sliceStart = performance.now();

  // Branche A : Saut rapide (+1 An / N ticks) en mode headless
  if (advanceRemaining > 0) {
    let ticksRan = 0;
    while (advanceRemaining > 0 && performance.now() - sliceStart < TURBO_SLICE_MS) {
      simulation.step();
      advanceRemaining -= 1;
      ticksRan += 1;
    }

    const now = performance.now();
    updateTps(now, ticksRan);

    if (advanceRemaining <= 0) {
      advanceRemaining = 0;
      stopLoop();
      sendSnapshot(true);
      return;
    }

    if (now - lastSnapshotTime >= TURBO_SNAPSHOT_MS) {
      sendSnapshot(false);
    }

    loopTimer = setTimeout(runSlice, TURBO_DELAY_MS);
    return;
  }

  // Branche B : Mode Turbo continu sans rendu carte
  if (running && speed === 'turbo') {
    let ticksRan = 0;
    while (performance.now() - sliceStart < TURBO_SLICE_MS) {
      simulation.step();
      ticksRan += 1;
    }

    const now = performance.now();
    updateTps(now, ticksRan);

    if (now - lastSnapshotTime >= TURBO_SNAPSHOT_MS) {
      sendSnapshot(false);
    }

    if (running) {
      loopTimer = setTimeout(runSlice, TURBO_DELAY_MS);
    }
    return;
  }

  // Branche C : Boucle temps réel ×1..×50 sans dette de ticks
  const dtSeconds = Math.min((sliceStart - lastFrameTime) / 1000, 0.05);
  lastFrameTime = sliceStart;

  const targetTps = BASE_TICKS_PER_SECOND * (speed as number);
  tickAccumulator += dtSeconds * targetTps;

  let ticksRan = 0;
  while (tickAccumulator >= 1 && performance.now() - sliceStart < MAX_SLICE_MS) {
    simulation.step();
    tickAccumulator -= 1;
    ticksRan += 1;
  }

  if (tickAccumulator >= 1) {
    tickAccumulator = 0;
  }

  const now = performance.now();
  updateTps(now, ticksRan);

  if (now - lastSnapshotTime >= SNAPSHOT_INTERVAL_MS) {
    sendSnapshot(false);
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
        advanceRemaining = 0;
        simulation.reset(msg.config);
        running = false;
        stopLoop();
        sendTerrain();
        sendSnapshot(true);
        break;

      case 'UPDATE_CONFIG': {
        const terrainChanged = simulation.applyConfig(msg.config);
        if (terrainChanged) {
          advanceRemaining = 0;
          tickAccumulator = 0;
          ticksInWindow = 0;
          sendTerrain();
        }
        sendSnapshot(!isHeadless());
        break;
      }

      case 'PLAY':
        advanceRemaining = 0;
        running = true;
        startLoop();
        sendSnapshot(speed !== 'turbo');
        break;

      case 'PAUSE':
        advanceRemaining = 0;
        running = false;
        stopLoop();
        sendSnapshot(true);
        break;

      case 'STEP': {
        advanceRemaining = 0;
        running = false;
        stopLoop();
        const count = msg.count ?? 1;
        for (let i = 0; i < count; i += 1) {
          simulation.step();
        }
        sendSnapshot(true);
        break;
      }

      case 'SET_SPEED': {
        const wasTurbo = speed === 'turbo';
        speed = msg.speed;
        tickAccumulator = 0;
        lastFrameTime = performance.now();
        tpsWindowStart = lastFrameTime;
        ticksInWindow = 0;
        // Si on quitte le mode Turbo, on renvoie immédiatement les buffers complets
        sendSnapshot(wasTurbo || speed !== 'turbo');
        break;
      }

      case 'ADVANCE_TICKS':
        running = false;
        advanceRemaining += Math.max(1, Math.floor(msg.count));
        startLoop();
        sendSnapshot(false);
        break;

      case 'SELECT_CREATURE':
        simulation.setSelectedCreature(msg.creatureId);
        sendSnapshot(true);
        break;

      case 'SET_OBSERVATORY_OPEN':
        simulation.setObservatoryOpen(msg.open);
        sendSnapshot(true);
        break;

      case 'TRIGGER_EVENT':
        simulation.triggerEvent(msg.eventType, msg.x, msg.y);
        sendSnapshot(true);
        break;

      case 'SET_RANDOM_EVENTS_MODE':
        simulation.setRandomEventsMode(msg.mode);
        sendSnapshot(!isHeadless());
        break;

      case 'CLEAR_EVENTS':
        simulation.clearEvents();
        sendSnapshot(true);
        break;

      case 'RESET':
        advanceRemaining = 0;
        simulation.reset(msg.config);
        tickAccumulator = 0;
        ticksInWindow = 0;
        sendTerrain();
        sendSnapshot(true);
        break;

      case 'REQUEST_SERIALIZE':
        post({
          type: 'SERIALIZED_STATE',
          requestId: msg.requestId,
          state: simulation.serialize(),
        });
        break;

      case 'LOAD_STATE':
        advanceRemaining = 0;
        running = false;
        stopLoop();
        simulation.loadState(msg.state);
        tickAccumulator = 0;
        ticksInWindow = 0;
        sendTerrain();
        sendSnapshot(true);
        post({
          type: 'STATE_LOADED',
          tick: simulation.tick,
          seed: simulation.seed,
        });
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
sendSnapshot(true);
