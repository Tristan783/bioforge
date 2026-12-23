import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudLightning,
  Crosshair,
  Keyboard,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { CanvasRenderer } from './renderer/canvasRenderer';
import {
  DEFAULT_SIMULATION_CONFIG,
  TICKS_PER_YEAR,
  resolveConfigDimensions,
  type ActiveClimateEvent,
  type HoveredCellInfo,
  type InspectedCreatureDetail,
  type ObservationOverlays,
  type RandomEventsMode,
  type SavedWorldMeta,
  type SerializedWorldState,
  type SimulationConfig,
  type SimulationSnapshot,
  type SimulationSpeed,
  type TerrainViewMode,
  type TriggerableEventType,
} from './shared/types';
import { downloadWorldFile, readFileAsText } from './storage/fileIO';
import { buildShareUrl, decodeConfigFromSearch } from './storage/shareUrl';
import { buildSaveFilename, parseBioForgeJson, validateSerializedWorld } from './storage/validation';
import {
  AUTOSAVE_ID,
  buildWorldMeta,
  createWorldSlotId,
  deleteWorldFromDb,
  duplicateWorldInDb,
  isIndexedDbAvailable,
  listSavedWorlds,
  loadWorldFromDb,
  renameWorldInDb,
  saveWorldToDb,
} from './storage/worldDb';
import { CreatureInspector } from './ui/CreatureInspector';
import { EventsMenu } from './ui/EventsMenu';
import { HudBar } from './ui/HudBar';
import { ObservatoryModal } from './ui/ObservatoryModal';
import { OverlayMenu } from './ui/OverlayMenu';
import { WorldCreatorPanel } from './ui/WorldCreatorPanel';
import { WorldsModal } from './ui/WorldsModal';
import { SimulationWorkerClient } from './worker/workerClient';

const DEFAULT_OVERLAYS: ObservationOverlays = {
  vision: 'selected',
  trails: false,
  energyBars: false,
  pheromones: false,
  socialLinks: false,
};

const AUTOSAVE_INTERVAL_MS = 30_000;

interface ToastMessage {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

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
  const [eventsOpen, setEventsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [meteorTargetMode, setMeteorTargetMode] = useState(false);

  const [worldsOpen, setWorldsOpen] = useState(false);
  const [savedWorlds, setSavedWorlds] = useState<SavedWorldMeta[]>([]);
  const [storageBusy, setStorageBusy] = useState(false);
  const [lastAutosaveAt, setLastAutosaveAt] = useState<string | null>(null);
  const [globalDragOver, setGlobalDragOver] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const indexedDbReady = isIndexedDbAvailable();

  const snapshotRef = useRef<SimulationSnapshot | null>(null);
  snapshotRef.current = snapshot;

  const startupReadyRef = useRef(false);
  const lastAutosavedTickRef = useRef<number>(-1);
  const autosaveInFlightRef = useRef(false);
  const toastSeqRef = useRef(0);

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    const id = ++toastSeqRef.current;
    setToast({ id, kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      setToast((curr) => (curr?.id === toast.id ? null : curr));
    }, 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshSavedWorlds = useCallback(async () => {
    if (!indexedDbReady) return;
    try {
      const list = await listSavedWorlds();
      setSavedWorlds(list);
      const auto = list.find((w) => w.isAutosave);
      if (auto) {
        setLastAutosaveAt(auto.savedAt);
      }
    } catch {
      // Ignore les erreurs silencieuses de listing
    }
  }, [indexedDbReady]);

  const performAutosave = useCallback(async () => {
    if (!indexedDbReady || !startupReadyRef.current || autosaveInFlightRef.current) return;
    const snap = snapshotRef.current;
    const worker = workerRef.current;
    if (!snap || !worker || snap.tick <= 0 || snap.tick === lastAutosavedTickRef.current) {
      return;
    }

    autosaveInFlightRef.current = true;
    try {
      const state = await worker.requestSerialize();
      if (state.tick <= 0) return;
      const thumb = rendererRef.current?.captureThumbnail();
      const name = `Autosave · ${state.config.seed}`;
      state.name = name;
      const meta = buildWorldMeta(AUTOSAVE_ID, name, true, state, thumb);
      await saveWorldToDb({ id: AUTOSAVE_ID, meta, state });
      lastAutosavedTickRef.current = state.tick;
      setLastAutosaveAt(state.savedAt);
      await refreshSavedWorlds();
    } catch {
      // Autosave silencieux : ne bloque pas la simulation en cours
    } finally {
      autosaveInFlightRef.current = false;
    }
  }, [indexedDbReady, refreshSavedWorlds]);

  const performAutosaveRef = useRef(performAutosave);
  performAutosaveRef.current = performAutosave;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;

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
      onMeteorTargetClick: (worldX, worldY) => {
        workerRef.current?.triggerEvent('meteor', worldX, worldY);
        setMeteorTargetMode(false);
        renderer.setMeteorTargetMode(false);
        showToast('success', 'Impact de météore déclenché !');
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

        const wasRunning = lastRunning === true;
        const justPaused = wasRunning && !nextSnapshot.running && !nextSnapshot.headlessActive;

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

        if (justPaused) {
          void performAutosaveRef.current();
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

    // Séquence de démarrage : lien URL partagé > autosave IndexedDB > monde par défaut
    const bootstrapWorld = async () => {
      const sharedPartial = decodeConfigFromSearch(window.location.search);
      if (sharedPartial) {
        const sharedConfig = resolveConfigDimensions(sharedPartial, DEFAULT_SIMULATION_CONFIG);
        if (disposed) return;
        setConfig(sharedConfig);
        workerClient.init(sharedConfig);
        startupReadyRef.current = true;
        showToast('success', `Monde partagé chargé (graine : ${sharedConfig.seed})`);
        await refreshSavedWorlds();
        return;
      }

      if (isIndexedDbAvailable()) {
        try {
          const autosave = await loadWorldFromDb(AUTOSAVE_ID);
          if (disposed) return;
          if (autosave?.state) {
            const validatedState = validateSerializedWorld(autosave.state);
            const restoredConfig = resolveConfigDimensions(
              validatedState.config,
              DEFAULT_SIMULATION_CONFIG,
            );
            setConfig(restoredConfig);
            lastAutosavedTickRef.current = validatedState.tick;
            setLastAutosaveAt(autosave.meta.savedAt);
            workerClient.loadState(validatedState);
            startupReadyRef.current = true;
            showToast(
              'success',
              `Dernière session restaurée (An ${autosave.meta.year} · tick ${autosave.meta.tick.toLocaleString('fr-FR')})`,
            );
            await refreshSavedWorlds();
            return;
          }
        } catch {
          // Si l'autosave est corrompue, on démarre proprement sur la configuration par défaut
        }
      }

      if (disposed) return;
      workerClient.init(DEFAULT_SIMULATION_CONFIG);
      startupReadyRef.current = true;
      await refreshSavedWorlds();
    };

    void bootstrapWorld();

    return () => {
      disposed = true;
      if (trailingTimer !== null) {
        clearTimeout(trailingTimer);
      }
      workerClient.dispose();
      workerRef.current = null;
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [refreshSavedWorlds, showToast]);

  // Autosave périodique (30 s) + à la mise en arrière-plan de l'onglet
  useEffect(() => {
    if (!indexedDbReady) return;

    const intervalId = setInterval(() => {
      const snap = snapshotRef.current;
      if (snap && (snap.running || snap.headlessActive)) {
        void performAutosaveRef.current();
      }
    }, AUTOSAVE_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void performAutosaveRef.current();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [indexedDbReady]);

  useEffect(() => {
    if (!meteorTargetMode && !eventsOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (meteorTargetMode) {
          setMeteorTargetMode(false);
          rendererRef.current?.setMeteorTargetMode(false);
        } else if (eventsOpen) {
          setEventsOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [meteorTargetMode, eventsOpen]);

  const applyLoadedWorldState = useCallback(
    (state: SerializedWorldState, message: string) => {
      const normalizedConfig = resolveConfigDimensions(state.config, DEFAULT_SIMULATION_CONFIG);
      setSelectedId(null);
      setLastInspected(null);
      setFollowSelected(false);
      rendererRef.current?.resetVisualState();
      setConfig(normalizedConfig);
      lastAutosavedTickRef.current = state.tick;
      workerRef.current?.loadState(state);
      setWorldsOpen(false);
      showToast('success', message);
    },
    [showToast],
  );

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

  const handleToggleObservatory = useCallback(() => {
    setObservatoryOpen((prev) => {
      const next = !prev;
      if (next) {
        setEventsOpen(false);
        setShortcutsOpen(false);
      }
      workerRef.current?.setObservatoryOpen(next);
      return next;
    });
  }, []);

  const handleToggleWorlds = useCallback(() => {
    setWorldsOpen((prev) => {
      const next = !prev;
      if (next) {
        setEventsOpen(false);
        setShortcutsOpen(false);
        void refreshSavedWorlds();
      }
      return next;
    });
  }, [refreshSavedWorlds]);

  const handleToggleEvents = useCallback(() => {
    setEventsOpen((prev) => {
      const next = !prev;
      if (next) setShortcutsOpen(false);
      return next;
    });
  }, []);

  const handleToggleShortcuts = useCallback(() => {
    setShortcutsOpen((prev) => {
      const next = !prev;
      if (next) setEventsOpen(false);
      return next;
    });
  }, []);

  const handleTriggerEvent = (eventType: TriggerableEventType) => {
    workerRef.current?.triggerEvent(eventType);
    if (eventType === 'meteor') {
      showToast('success', 'Impact de météore aléatoire déclenché !');
    } else if (eventType === 'tsunami') {
      showToast('success', 'Tsunami déclenché !');
    }
  };

  const handleToggleMeteorTarget = () => {
    setMeteorTargetMode((prev) => {
      const next = !prev;
      rendererRef.current?.setMeteorTargetMode(next);
      if (next) {
        setEventsOpen(false);
      }
      return next;
    });
  };

  const handleChangeRandomEventsMode = (mode: RandomEventsMode) => {
    workerRef.current?.setRandomEventsMode(mode);
  };

  const handleClearEvents = () => {
    workerRef.current?.clearEvents();
    showToast('success', 'Crises climatiques apaisées.');
  };

  const handleToggleFollow = () => {
    setFollowSelected((prev) => {
      const next = !prev;
      rendererRef.current?.setSelection(selectedId, next);
      return next;
    });
  };

  const handleCloseInspector = useCallback(() => {
    setSelectedId(null);
    setLastInspected(null);
    setFollowSelected(false);
    rendererRef.current?.setSelection(null, false);
    workerRef.current?.selectCreature(null);
  }, []);

  const handleTogglePlay = useCallback(() => {
    const worker = workerRef.current;
    const snap = snapshotRef.current;
    if (!worker) return;
    if (snap?.running || snap?.headlessActive) {
      worker.pause();
    } else {
      worker.play();
    }
  }, []);

  const handleAdvanceYear = () => {
    workerRef.current?.advanceTicks(TICKS_PER_YEAR);
  };

  const handleSpeedChange = useCallback((speed: SimulationSpeed) => {
    workerRef.current?.setSpeed(speed);
  }, []);

  const handleRecenter = useCallback(() => {
    rendererRef.current?.recenter();
  }, []);

  useEffect(() => {
    const SPEED_KEYS: Record<string, SimulationSpeed> = {
      '1': 1,
      '2': 2,
      '3': 5,
      '4': 15,
      '5': 50,
      '6': 'turbo',
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (meteorTargetMode) {
          setMeteorTargetMode(false);
          rendererRef.current?.setMeteorTargetMode(false);
        } else if (shortcutsOpen) {
          setShortcutsOpen(false);
        } else if (observatoryOpen) {
          setObservatoryOpen(false);
          workerRef.current?.setObservatoryOpen(false);
        } else if (worldsOpen) {
          setWorldsOpen(false);
        } else if (eventsOpen) {
          setEventsOpen(false);
        } else if (selectedId !== null) {
          handleCloseInspector();
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
        return;
      }

      const nextSpeed = SPEED_KEYS[e.key];
      if (nextSpeed !== undefined) {
        handleSpeedChange(nextSpeed);
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'o') {
        handleToggleObservatory();
      } else if (lower === 'e') {
        handleToggleEvents();
      } else if (lower === 'c') {
        handleRecenter();
      } else if (e.key === '?') {
        handleToggleShortcuts();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    meteorTargetMode,
    shortcutsOpen,
    observatoryOpen,
    worldsOpen,
    eventsOpen,
    selectedId,
    handleCloseInspector,
    handleTogglePlay,
    handleSpeedChange,
    handleToggleObservatory,
    handleToggleEvents,
    handleRecenter,
    handleToggleShortcuts,
  ]);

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

  const handleShareLink = async (): Promise<boolean> => {
    try {
      const url = buildShareUrl(config, window.location.href);
      window.history.replaceState(null, '', url);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
      showToast('success', 'Lien de partage copié dans le presse-papiers.');
      return true;
    } catch {
      showToast('error', 'Impossible de copier le lien dans le presse-papiers.');
      return false;
    }
  };

  const handleSaveManual = async (name: string) => {
    if (!workerRef.current || !indexedDbReady) return;
    setStorageBusy(true);
    try {
      const state = await workerRef.current.requestSerialize();
      state.name = name;
      const id = createWorldSlotId();
      const thumb = rendererRef.current?.captureThumbnail();
      const meta = buildWorldMeta(id, name, false, state, thumb);
      await saveWorldToDb({ id, meta, state });
      await refreshSavedWorlds();
      showToast('success', `Monde « ${meta.name} » sauvegardé.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Échec de la sauvegarde.');
    } finally {
      setStorageBusy(false);
    }
  };

  const handleLoadSavedWorld = async (id: string) => {
    setStorageBusy(true);
    try {
      const record = await loadWorldFromDb(id);
      if (!record) {
        showToast('error', 'Sauvegarde introuvable dans IndexedDB.');
        return;
      }
      const validatedState = validateSerializedWorld(record.state);
      applyLoadedWorldState(
        validatedState,
        `Monde « ${record.meta.name} » chargé (en pause, tick ${record.meta.tick.toLocaleString('fr-FR')}).`,
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erreur lors du chargement.');
    } finally {
      setStorageBusy(false);
    }
  };

  const handleExportWorld = async (id?: string) => {
    setStorageBusy(true);
    try {
      if (id) {
        const record = await loadWorldFromDb(id);
        if (!record) {
          showToast('error', 'Sauvegarde introuvable pour l’export.');
          return;
        }
        const filename = buildSaveFilename(record.meta.name, record.meta.seed, record.meta.tick);
        downloadWorldFile(record.state, filename);
        showToast('success', `Fichier exporté : ${filename}`);
        return;
      }

      if (!workerRef.current) return;
      const state = await workerRef.current.requestSerialize();
      const filename = buildSaveFilename(state.name ?? '', state.config.seed, state.tick);
      downloadWorldFile(state, filename);
      showToast('success', `Fichier exporté : ${filename}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Échec de l’export JSON.');
    } finally {
      setStorageBusy(false);
    }
  };

  const handleImportFile = async (file: File) => {
    setStorageBusy(true);
    try {
      const text = await readFileAsText(file);
      const state = parseBioForgeJson(text);
      const label = state.name || state.config.seed;
      applyLoadedWorldState(
        state,
        `Fichier importé : ${label} (en pause, tick ${state.tick.toLocaleString('fr-FR')}).`,
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Fichier .bioforge.json invalide.');
    } finally {
      setStorageBusy(false);
    }
  };

  const handleRenameWorld = async (id: string, name: string) => {
    setStorageBusy(true);
    try {
      await renameWorldInDb(id, name);
      await refreshSavedWorlds();
      showToast('success', 'Sauvegarde renommée.');
    } finally {
      setStorageBusy(false);
    }
  };

  const handleDuplicateWorld = async (id: string) => {
    setStorageBusy(true);
    try {
      const copy = await duplicateWorldInDb(id);
      await refreshSavedWorlds();
      if (copy) {
        showToast('success', `Copie créée : « ${copy.name} ».`);
      }
    } finally {
      setStorageBusy(false);
    }
  };

  const handleDeleteWorld = async (id: string) => {
    setStorageBusy(true);
    try {
      await deleteWorldFromDb(id);
      await refreshSavedWorlds();
      showToast('success', 'Sauvegarde supprimée.');
    } finally {
      setStorageBusy(false);
    }
  };

  const handleMainDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setGlobalDragOver(true);
    }
  };

  const handleMainDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (e.currentTarget === e.target) {
      setGlobalDragOver(false);
    }
  };

  const handleMainDrop = (e: React.DragEvent<HTMLElement>) => {
    const file = e.dataTransfer.files?.[0];
    setGlobalDragOver(false);
    if (file) {
      e.preventDefault();
      void handleImportFile(file);
    }
  };

  const inspectedCreature = snapshot?.selectedCreature ?? lastInspected;
  const isSelectedDead =
    selectedId !== null &&
    snapshot !== null &&
    !snapshot.headlessActive &&
    snapshot.selectedCreature === null &&
    lastInspected !== null;

  const formatActiveEventSummary = (ev: ActiveClimateEvent) => {
    const remainingTicks = Math.max(0, ev.startTick + ev.durationTicks - (snapshot?.tick ?? 0));
    const remainingYears = remainingTicks / TICKS_PER_YEAR;
    const timeLabel =
      remainingYears >= 0.2
        ? `${remainingYears.toFixed(1)} an`
        : `${Math.max(1, Math.round(remainingTicks / 60))} s`;

    const effects: string[] = [];
    const curTemp = ev.peakTempDelta * ev.intensity;
    const curSea = ev.peakSeaLevelDelta * ev.intensity;
    const curHum = ev.peakHumidityDelta * ev.intensity;
    if (Math.abs(curTemp) >= 0.4) {
      effects.push(`${curTemp > 0 ? '+' : ''}${curTemp.toFixed(1)} °C`);
    }
    if (Math.abs(curHum) >= 0.03) {
      effects.push(`${curHum > 0 ? '+' : ''}${Math.round(curHum * 100)}% hum.`);
    }
    if (Math.abs(curSea) >= 0.004) {
      effects.push(`${curSea > 0 ? '+' : ''}${(curSea * 100).toFixed(1)}% mer`);
    }
    if (ev.type === 'tsunami' && effects.length === 0) {
      effects.push('Vague côtière');
    }

    return {
      timeLabel,
      effectLabel: effects.join(' · '),
    };
  };

  const activeEvents = snapshot?.climate.activeEvents ?? [];

  return (
    <main
      className="relative h-full w-full overflow-hidden bg-[#090d14]"
      onDragOver={handleMainDragOver}
      onDragLeave={handleMainDragLeave}
      onDrop={handleMainDrop}
    >
      {/* En-tête discret */}
      <header className="pointer-events-none fixed left-4 top-4 z-10 flex items-center gap-2">
        <div className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]" />
        <h1 className="text-sm font-semibold tracking-wide text-slate-100">BioForge</h1>
        <span className="font-mono text-[10px] text-slate-500">v1.0</span>
      </header>

      {/* Barre centrale Observatoire + Mondes + Événements + Calques d'observation */}
      <OverlayMenu
        overlays={overlays}
        observatoryOpen={observatoryOpen}
        worldsOpen={worldsOpen}
        eventsOpen={eventsOpen}
        shortcutsOpen={shortcutsOpen}
        activeEventCount={activeEvents.length}
        meteorTargetMode={meteorTargetMode}
        hasAutosave={lastAutosaveAt !== null}
        onChangeOverlays={handleChangeOverlays}
        onToggleObservatory={handleToggleObservatory}
        onToggleWorlds={handleToggleWorlds}
        onToggleEvents={handleToggleEvents}
        onToggleShortcuts={handleToggleShortcuts}
      />

      {/* Rappel compact des raccourcis clavier */}
      {shortcutsOpen && (
        <section className="fixed left-1/2 top-16 z-30 w-80 max-w-[92vw] -translate-x-1/2 rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 text-xs text-slate-200 shadow-2xl backdrop-blur-md">
          <div className="mb-2.5 flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2">
              <Keyboard className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">Raccourcis clavier</h2>
            </div>
            <button
              type="button"
              onClick={() => setShortcutsOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-1.5 text-[11px]">
            {[
              ['Espace', 'Lecture / Pause'],
              ['1 – 6', 'Vitesse ×1, ×2, ×5, ×15, ×50, Turbo'],
              ['O', 'Ouvrir / fermer l’Observatoire'],
              ['E', 'Ouvrir / fermer Événements'],
              ['C', 'Recentrer la caméra'],
              ['?', 'Afficher / masquer cette aide'],
              ['Échap', 'Annuler viseur / fermer panneau'],
            ].map(([key, desc]) => (
              <div key={key} className="flex items-center justify-between gap-3">
                <span className="text-slate-300">{desc}</span>
                <kbd className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                  {key}
                </kbd>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Panneau flottant Événements & Catastrophes */}
      <EventsMenu
        open={eventsOpen}
        meteorTargetMode={meteorTargetMode}
        randomEventsMode={snapshot?.randomEventsMode ?? 'rare'}
        activeCount={activeEvents.length}
        onTriggerEvent={handleTriggerEvent}
        onToggleMeteorTarget={handleToggleMeteorTarget}
        onChangeRandomMode={handleChangeRandomEventsMode}
        onClearEvents={handleClearEvents}
        onClose={() => setEventsOpen(false)}
      />

      {/* Pile centrée sous la barre : Turbo + Viseur Météore + Crises actives */}
      {(snapshot?.headlessActive || meteorTargetMode || activeEvents.length > 0) && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-20 flex -translate-x-1/2 flex-col items-center gap-2">
          {snapshot?.headlessActive && (
            <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-amber-500/40 bg-slate-900/90 px-4 py-2 text-xs text-amber-200 shadow-xl backdrop-blur-md">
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

          {meteorTargetMode && (
            <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-rose-400/55 bg-rose-950/90 px-3.5 py-1.5 text-xs text-rose-100 shadow-xl backdrop-blur-md">
              <Crosshair className="h-4 w-4 animate-pulse text-rose-300" />
              <span>Clique sur la carte pour cibler l’impact du météore</span>
              <button
                type="button"
                onClick={handleToggleMeteorTarget}
                className="rounded-md bg-rose-500/25 p-1 text-rose-200 hover:bg-rose-500/40"
                title="Annuler le viseur (Échap)"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {activeEvents.length > 0 && !eventsOpen && (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2">
              {activeEvents.map((ev) => {
                const { timeLabel, effectLabel } = formatActiveEventSummary(ev);
                return (
                  <div
                    key={ev.id}
                    className="min-w-[180px] overflow-hidden rounded-xl border border-amber-500/35 bg-slate-900/88 px-3 py-1.5 text-[11px] text-slate-200 shadow-lg backdrop-blur-md"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-semibold text-amber-200">
                        <CloudLightning className="h-3 w-3 text-amber-400" />
                        {ev.label}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        reste {timeLabel}
                      </span>
                    </div>
                    {effectLabel && (
                      <div className="mt-0.5 font-mono text-[10px] text-sky-300">
                        {effectLabel}
                      </div>
                    )}
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-amber-400/80 transition-all"
                        style={{ width: `${Math.round(ev.progress * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Notification toast discrète */}
      {toast && (
        <div
          className={`fixed right-5 top-4 z-40 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs shadow-xl backdrop-blur-md ${
            toast.kind === 'success'
              ? 'border-emerald-500/40 bg-slate-900/92 text-emerald-200'
              : 'border-rose-500/50 bg-rose-950/92 text-rose-200'
          }`}
        >
          {toast.kind === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Overlay global de drag & drop .bioforge.json */}
      {globalDragOver && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-sky-400 bg-slate-900/90 px-8 py-6 text-sky-200 shadow-2xl">
            <Upload className="h-8 w-8 text-sky-400" />
            <p className="text-sm font-semibold">Déposer le fichier .bioforge.json pour charger le monde</p>
          </div>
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
        onShareLink={handleShareLink}
      />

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
        eventMarkers={snapshot?.observatoryData?.eventMarkers ?? []}
        sexualBirthCount={snapshot?.sexualBirthCount ?? 0}
        asexualBirthCount={snapshot?.asexualBirthCount ?? 0}
        onClose={handleToggleObservatory}
      />

      {/* Bibliothèque de mondes, sauvegardes IndexedDB & import/export */}
      <WorldsModal
        open={worldsOpen}
        snapshot={snapshot}
        worlds={savedWorlds}
        busy={storageBusy}
        lastAutosaveAt={lastAutosaveAt}
        indexedDbReady={indexedDbReady}
        onClose={() => setWorldsOpen(false)}
        onSaveManual={handleSaveManual}
        onLoadWorld={handleLoadSavedWorld}
        onExportWorld={handleExportWorld}
        onImportFile={handleImportFile}
        onRenameWorld={handleRenameWorld}
        onDuplicateWorld={handleDuplicateWorld}
        onDeleteWorld={handleDeleteWorld}
        onShareLink={handleShareLink}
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
        hoveredCell={hoveredCell}
        onTogglePlay={handleTogglePlay}
        onAdvanceYear={handleAdvanceYear}
        onSpeedChange={handleSpeedChange}
        onReset={handleReset}
        onRecenter={handleRecenter}
      />
    </main>
  );
}

export default App;
