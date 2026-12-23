import {
  BarChart3,
  BatteryCharging,
  CloudLightning,
  Eye,
  FolderArchive,
  HelpCircle,
  Sparkles,
  Users,
} from 'lucide-react';
import type { ObservationOverlays, VisionOverlayMode } from '../shared/types';

interface OverlayMenuProps {
  overlays: ObservationOverlays;
  observatoryOpen: boolean;
  worldsOpen: boolean;
  eventsOpen: boolean;
  shortcutsOpen: boolean;
  activeEventCount: number;
  meteorTargetMode: boolean;
  hasAutosave: boolean;
  onChangeOverlays: (next: ObservationOverlays) => void;
  onToggleObservatory: () => void;
  onToggleWorlds: () => void;
  onToggleEvents: () => void;
  onToggleShortcuts: () => void;
}

const VISION_ORDER: VisionOverlayMode[] = ['off', 'selected', 'all'];
const VISION_LABEL: Record<VisionOverlayMode, string> = {
  off: 'Vision : Off',
  selected: 'Vision : Sélection',
  all: 'Vision : Toutes',
};

export function OverlayMenu({
  overlays,
  observatoryOpen,
  worldsOpen,
  eventsOpen,
  shortcutsOpen,
  activeEventCount,
  meteorTargetMode,
  hasAutosave,
  onChangeOverlays,
  onToggleObservatory,
  onToggleWorlds,
  onToggleEvents,
  onToggleShortcuts,
}: OverlayMenuProps) {
  const cycleVision = () => {
    const idx = VISION_ORDER.indexOf(overlays.vision);
    const next = VISION_ORDER[(idx + 1) % VISION_ORDER.length];
    onChangeOverlays({ ...overlays, vision: next });
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-20 flex justify-center px-4">
      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-700/70 bg-slate-900/85 px-2.5 py-1.5 shadow-xl backdrop-blur-md">
        <button
          type="button"
          onClick={onToggleObservatory}
          className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
            observatoryOpen
              ? 'bg-emerald-500 text-slate-950'
              : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/25'
          }`}
          title="Ouvrir le tableau de bord scientifique (courbes & arbre des espèces)"
        >
          <BarChart3 className="h-3.5 w-3.5" />
          <span>Observatoire</span>
        </button>

        <button
          type="button"
          onClick={onToggleWorlds}
          className={`relative flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
            worldsOpen
              ? 'bg-sky-400 text-slate-950'
              : 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/40 hover:bg-sky-500/25'
          }`}
          title="Sauvegarder, charger, exporter (.bioforge.json) ou partager un monde"
        >
          <FolderArchive className="h-3.5 w-3.5" />
          <span>Mondes</span>
          {hasAutosave && !worldsOpen && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-emerald-400"
              title="Sauvegarde automatique active"
            />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleEvents}
          className={`relative flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
            eventsOpen || meteorTargetMode
              ? 'bg-amber-400 text-slate-950'
              : activeEventCount > 0
                ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/60 hover:bg-amber-500/30'
                : 'bg-amber-500/12 text-amber-300 ring-1 ring-amber-500/35 hover:bg-amber-500/22'
          }`}
          title="Déclencher des crises climatiques, tsunamis ou météores"
        >
          <CloudLightning className="h-3.5 w-3.5" />
          <span>Événements</span>
          {activeEventCount > 0 && (
            <span
              className={`rounded-full px-1.5 text-[10px] font-bold ${
                eventsOpen || meteorTargetMode
                  ? 'bg-slate-950/25 text-slate-950'
                  : 'bg-amber-400 text-slate-950'
              }`}
            >
              {activeEventCount}
            </span>
          )}
        </button>

        <div className="h-5 w-px bg-slate-700/80" />

        <button
          type="button"
          onClick={cycleVision}
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
            overlays.vision !== 'off'
              ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
          title="Basculer le calque des cônes de vision"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>{VISION_LABEL[overlays.vision]}</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeOverlays({ ...overlays, energyBars: !overlays.energyBars })}
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
            overlays.energyBars
              ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
          title="Afficher les jauges d'énergie au-dessus des créatures"
        >
          <BatteryCharging className="h-3.5 w-3.5" />
          <span>Énergie</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeOverlays({ ...overlays, pheromones: !overlays.pheromones })}
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
            overlays.pheromones
              ? 'bg-fuchsia-500/20 text-fuchsia-300 ring-1 ring-fuchsia-500/40'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
          title="Afficher les traces chimiques de phéromones (vert = piste, rouge = alarme)"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Phéromones</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeOverlays({ ...overlays, socialLinks: !overlays.socialLinks })}
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
            overlays.socialLinks
              ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
          title="Afficher les liens entre congénères proches (troupeaux, bancs, meutes)"
        >
          <Users className="h-3.5 w-3.5" />
          <span>Social</span>
        </button>

        <div className="h-5 w-px bg-slate-700/80" />

        <button
          type="button"
          onClick={onToggleShortcuts}
          className={`flex items-center justify-center rounded-xl p-1.5 text-xs font-medium transition ${
            shortcutsOpen
              ? 'bg-slate-700 text-white'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
          title="Raccourcis clavier (?)"
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
