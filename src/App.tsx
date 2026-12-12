import { useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { CanvasRenderer } from './renderer/canvasRenderer';
import {
  DEFAULT_SIMULATION_CONFIG,
  TICKS_PER_YEAR,
  resolveConfigDimensions,
  type HoveredCellInfo,
  type InspectedCreatureDetail,
  type ObservationOverlays,
  type SimulationConfig,
  type SimulationSnapshot,
  type SimulationSpeed,
  type TerrainViewMode,
} from './shared/types';
import { CreatureInspector } from './ui/CreatureInspector';
import { HudBar } from './ui/HudBar';
import { ObservatoryModal } from './ui/ObservatoryModal';
import { OverlayMenu } from './ui/OverlayMenu';
import { TerrainProbeBadge } from './ui/TerrainProbeBadge';
import { WorldCreatorPanel } from './ui/WorldCreatorPanel';
import { SimulationWorkerClient } from './worker/workerClient';

const DEFAULT_OVERLAYS: ObservationOverlays = {
  vision: 'selected',
  trails: false,
  energyBars: false,
};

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

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [lastInspected, setLastInspected] = useState<InspectedCreatureDetail | null>(null);
  const [followSelected, setFollowSelected] = useState(false);
  const [overlays, setOverlays] = useState<ObservationOverlays>(DEFAULT_OVERLAYS);
  const [observatoryOpen, setObservatoryOpen] = useState(false);

  const selectedIdRef = useRef<number | null>(null);
  selectedIdRef.current = selectedId;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new CanvasRenderer(canvas, {
      onZoomChange: (nextZoom) => setZoom(nextZoom),
      onHoverCell: (cell) => setHoveredCell(cell),
      onSelectCreature: (creatureId) => {
        setSelectedId(creatureId);
        if (creatureId === null) {
          setLastInspected(null);
          setFollowSelected(false);
          renderer.setSelection(null, false);
        } else {
          setFollowSelected(true);
          renderer.setSelection(creatureId, true);
        }
        workerRef.current?.selectCreature(creatureId);
      },
      onBreakFollow: () => {
        setFollowSelected(false);
      },
    });
    rendererRef.current = renderer;
    renderer.setOverlays(DEFAULT_OVERLAYS);
    renderer.start();

    let lastUiUpdate = 0;
    let trailingTimer: ReturnType<typeof setTimeout> | null = null;
    let latestSnapshot: SimulationSnapshot | null = null;
    let lastRunning: boolean | null = null;
    let lastSpeed: SimulationSpeed | null = null;

    const applyUiSnapshot = (snap: SimulationSnapshot) => {
      setSnapshot(snap);
      if (snap.tick === 0) {
        setSelectedId(null);
        setLastInspected(null);
        setFollowSelected(false);
        renderer.setSelection(null, false);
      } else if (snap.selectedCreature) {
        setLastInspected(snap.selectedCreature);
      }
    };

    const workerClient = new SimulationWorkerClient({
      onSnapshot: (nextSnapshot) => {
        renderer.setSnapshot(nextSnapshot);
        latestSnapshot = nextSnapshot;

        const stateChanged =
          nextSnapshot.running !== lastRunning ||
          nextSnapshot.speed !== lastSpeed ||
          nextSnapshot.tick === 0 ||
          nextSnapshot.headlessActive === false;
        const now = performance.now();

        if (!nextSnapshot.running || stateChanged || now - lastUiUpdate >= 66) {
          if (trailingTimer !== null) {
            clearTimeout(trailingTimer);
            trailingTimer = null;
          }
          lastUiUpdate = now;
          lastRunning = nextSnapshot.running;
          lastSpeed = nextSnapshot.speed;
          applyUiSnapshot(nextSnapshot);
        } else if (trailingTimer === null) {
          trailingTimer = setTimeout(() => {
            trailingTimer = null;
            if (latestSnapshot) {
              lastUiUpdate = performance.now();
              lastRunning = latestSnapshot.running;
              lastSpeed = latestSnapshot.speed;
              applyUiSnapshot(latestSnapshot);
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

  const handleChangeOverlays = (next: ObservationOverlays) => {
    setOverlays(next);
    rendererRef.current?.setOverlays(next);
  };

  const handleToggleObservatory = () => {
    setObservatoryOpen((prev) => {
      const next = !prev;
      workerRef.current?.setObservatoryOpen(next);
      return next;
    });
  };

  const handleToggleFollow = () => {
    setFollowSelected((prev) => {
      const next = !prev;
      rendererRef.current?.setSelection(selectedId, next);
      return next;
    });
  };

  const handleCloseInspector = () => {
    setSelectedId(null);
    setLastInspected(null);
    setFollowSelected(false);
    rendererRef.current?.setSelection(null, false);
    workerRef.current?.selectCreature(null);
  };

  const handleTogglePlay = () => {
    if (!workerRef.current) return;
    if (snapshot?.running || snapshot?.headlessActive) {
      workerRef.current.pause();
    } else {
      workerRef.current.play();
    }
  };

  const handleStep = () => {
    workerRef.current?.step(1);
  };

  const handleAdvanceYear = () => {
    workerRef.current?.advanceTicks(TICKS_PER_YEAR);
  };

  const handleSpeedChange = (speed: SimulationSpeed) => {
    workerRef.current?.setSpeed(speed);
  };

  const handleResumeNormalSpeed = () => {
    if (snapshot?.advanceRemainingTicks) {
      workerRef.current?.pause();
    } else {
      workerRef.current?.setSpeed(1);
    }
  };

  const handleReset = () => {
    setSelectedId(null);
    setLastInspected(null);
    setFollowSelected(false);
    rendererRef.current?.setSelection(null, false);
    workerRef.current?.reset();
  };

  const handleRecenter = () => {
    rendererRef.current?.recenter();
  };

  const inspectedCreature = snapshot?.selectedCreature ?? lastInspected;
  const isSelectedDead =
    selectedId !== null &&
    snapshot !== null &&
    !snapshot.headlessActive &&
    snapshot.selectedCreature === null &&
    lastInspected !== null;

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#090d14]">
      {/* En-tête discret de l'observatoire */}
      <header className="pointer-events-none fixed left-5 top-4 z-10 flex items-center gap-2.5">
        <div className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]" />
        <h1 className="text-sm font-semibold tracking-wide text-slate-100">BioForge</h1>
        <span className="rounded-md border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 font-mono text-[11px] text-slate-400">
          Step 5 · Observatoire
        </span>
      </header>

      {/* Barre centrale Observatoire + Calques d'observation */}
      <OverlayMenu
        overlays={overlays}
        observatoryOpen={observatoryOpen}
        onChangeOverlays={handleChangeOverlays}
        onToggleObservatory={handleToggleObservatory}
      />

      {/* Bandeau discret pendant le mode Turbo / saut +1 An */}
      {snapshot?.headlessActive && (
        <div className="fixed left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-500/40 bg-slate-900/90 px-4 py-2 text-xs text-amber-200 shadow-xl backdrop-blur-md">
          <Zap className="h-4 w-4 animate-pulse text-amber-400" />
          <span>
            {snapshot.advanceRemainingTicks > 0
              ? `Saut +1 An en cours · reste ${snapshot.advanceRemainingTicks.toLocaleString('fr-FR')} ticks`
              : `Mode Turbo actif (sans rendu carte) · ${snapshot.ticksPerSecond.toLocaleString('fr-FR')} TPS`}
          </span>
          <button
            type="button"
            onClick={handleResumeNormalSpeed}
            className="rounded-lg bg-amber-500/20 px-2.5 py-1 font-semibold text-amber-200 ring-1 ring-amber-400/40 transition hover:bg-amber-500/35"
          >
            Afficher la carte (×1)
          </button>
        </div>
      )}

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

      {/* Inspecteur de créature à droite (au clic sur une créature) */}
      {selectedId !== null && inspectedCreature && (
        <CreatureInspector
          creature={inspectedCreature}
          isDead={isSelectedDead}
          followSelected={followSelected}
          onToggleFollow={handleToggleFollow}
          onClose={handleCloseInspector}
        />
      )}

      {/* Tableau de bord scientifique (courbes + arbre phylogénétique) */}
      <ObservatoryModal
        open={observatoryOpen}
        currentTick={snapshot?.tick ?? 0}
        history={snapshot?.observatoryData?.history ?? []}
        species={snapshot?.observatoryData?.species ?? []}
        onClose={handleToggleObservatory}
      />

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
        onAdvanceYear={handleAdvanceYear}
        onSpeedChange={handleSpeedChange}
        onReset={handleReset}
        onRecenter={handleRecenter}
      />
    </main>
  );
}

export default App;
