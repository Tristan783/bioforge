import { useEffect, useRef, useState } from 'react';
import { CanvasRenderer } from './renderer/canvasRenderer';
import {
  DEFAULT_SIMULATION_CONFIG,
  resolveConfigDimensions,
  type HoveredCellInfo,
  type SimulationConfig,
  type SimulationSnapshot,
  type SimulationSpeed,
  type TerrainViewMode,
} from './shared/types';
import { HudBar } from './ui/HudBar';
import { TerrainProbeBadge } from './ui/TerrainProbeBadge';
import { WorldCreatorPanel } from './ui/WorldCreatorPanel';
import { SimulationWorkerClient } from './worker/workerClient';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const workerRef = useRef<SimulationWorkerClient | null>(null);

  const [config, setConfig] = useState<SimulationConfig>(DEFAULT_SIMULATION_CONFIG);
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null);
  const [zoom, setZoom] = useState(1);
  const [viewMode, setViewMode] = useState<TerrainViewMode>('biome');
  const [panelOpen, setPanelOpen] = useState(true);
  const [hoveredCell, setHoveredCell] = useState<HoveredCellInfo | null>(null);
  const [workerError, setWorkerError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new CanvasRenderer(canvas, {
      onZoomChange: (nextZoom) => setZoom(nextZoom),
      onHoverCell: (cell) => setHoveredCell(cell),
    });
    rendererRef.current = renderer;
    renderer.start();

    let lastUiUpdate = 0;
    let trailingTimer: ReturnType<typeof setTimeout> | null = null;
    let latestSnapshot: SimulationSnapshot | null = null;
    let lastRunning: boolean | null = null;
    let lastSpeed: SimulationSpeed | null = null;

    const workerClient = new SimulationWorkerClient({
      onSnapshot: (nextSnapshot) => {
        // Toujours alimenter le Canvas 2D à plein régime (60 FPS fluides)
        renderer.setSnapshot(nextSnapshot);
        latestSnapshot = nextSnapshot;

        const stateChanged =
          nextSnapshot.running !== lastRunning ||
          nextSnapshot.speed !== lastSpeed ||
          nextSnapshot.tick === 0;
        const now = performance.now();

        if (!nextSnapshot.running || stateChanged || now - lastUiUpdate >= 66) {
          if (trailingTimer !== null) {
            clearTimeout(trailingTimer);
            trailingTimer = null;
          }
          lastUiUpdate = now;
          lastRunning = nextSnapshot.running;
          lastSpeed = nextSnapshot.speed;
          setSnapshot(nextSnapshot);
        } else if (trailingTimer === null) {
          trailingTimer = setTimeout(() => {
            trailingTimer = null;
            if (latestSnapshot) {
              lastUiUpdate = performance.now();
              lastRunning = latestSnapshot.running;
              lastSpeed = latestSnapshot.speed;
              setSnapshot(latestSnapshot);
            }
          }, 66);
        }
      },
      onTerrain: (nextTerrain) => {
        renderer.setTerrain(nextTerrain);
      },
      onError: (message) => {
        setWorkerError(message);
      },
    });
    workerRef.current = workerClient;
    workerClient.init(DEFAULT_SIMULATION_CONFIG);

    return () => {
      if (trailingTimer !== null) {
        clearTimeout(trailingTimer);
      }
      workerClient.dispose();
      workerRef.current = null;
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  const handleChangeConfig = (partial: Partial<SimulationConfig>) => {
    setConfig((prev) => {
      const next = resolveConfigDimensions(partial, prev);
      workerRef.current?.updateConfig(next);
      return next;
    });
  };

  const handleChangeViewMode = (mode: TerrainViewMode) => {
    setViewMode(mode);
    rendererRef.current?.setViewMode(mode);
  };

  const handleTogglePlay = () => {
    if (!workerRef.current) return;
    if (snapshot?.running) {
      workerRef.current.pause();
    } else {
      workerRef.current.play();
    }
  };

  const handleStep = () => {
    workerRef.current?.step(1);
  };

  const handleSpeedChange = (speed: SimulationSpeed) => {
    workerRef.current?.setSpeed(speed);
  };

  const handleReset = () => {
    workerRef.current?.reset();
  };

  const handleRecenter = () => {
    rendererRef.current?.recenter();
  };

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#090d14]">
      {/* En-tête discret de l'observatoire */}
      <header className="pointer-events-none fixed left-5 top-4 z-10 flex items-center gap-2.5">
        <div className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]" />
        <h1 className="text-sm font-semibold tracking-wide text-slate-100">BioForge</h1>
        <span className="rounded-md border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 font-mono text-[11px] text-slate-400">
          Step 4 · Cerveaux & Évolution
        </span>
      </header>

      {/* Panneau latéral rétractable de création du monde */}
      <WorldCreatorPanel
        open={panelOpen}
        config={config}
        viewMode={viewMode}
        onToggleOpen={() => setPanelOpen((o) => !o)}
        onChangeConfig={handleChangeConfig}
        onChangeViewMode={handleChangeViewMode}
      />

      {/* Badge discret au survol d'une cellule */}
      <TerrainProbeBadge cell={hoveredCell} />

      {workerError && (
        <div className="fixed right-5 top-16 z-20 rounded-xl border border-rose-500/50 bg-rose-950/90 px-4 py-2 text-xs text-rose-200">
          Erreur Worker : {workerError}
        </div>
      )}

      {/* Canvas plein écran */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Barre de contrôle flottante */}
      <HudBar
        snapshot={snapshot}
        zoom={zoom}
        onTogglePlay={handleTogglePlay}
        onStep={handleStep}
        onSpeedChange={handleSpeedChange}
        onReset={handleReset}
        onRecenter={handleRecenter}
      />
    </main>
  );
}

export default App;
