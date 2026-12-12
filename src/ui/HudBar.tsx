import { Crosshair, Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import type { SimulationSnapshot, SimulationSpeed } from '../shared/types';

const SPEEDS: SimulationSpeed[] = [1, 2, 5, 15, 50];

interface HudBarProps {
  snapshot: SimulationSnapshot | null;
  zoom: number;
  onTogglePlay: () => void;
  onStep: () => void;
  onSpeedChange: (speed: SimulationSpeed) => void;
  onReset: () => void;
  onRecenter: () => void;
}

export function HudBar({
  snapshot,
  zoom,
  onTogglePlay,
  onStep,
  onSpeedChange,
  onReset,
  onRecenter,
}: HudBarProps) {
  const running = snapshot?.running ?? false;
  const speed = snapshot?.speed ?? 1;
  const tick = snapshot?.tick ?? 0;
  const tps = snapshot?.ticksPerSecond ?? 0;
  const seed = snapshot?.config.seed ?? '—';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-10 flex justify-center px-4">
      <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-slate-700/70 bg-slate-900/85 px-4 py-2.5 shadow-2xl backdrop-blur-md">
        {/* Contrôles de lecture */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 active:scale-95"
            title={running ? 'Mettre en pause' : 'Lancer la simulation'}
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{running ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onStep}
            className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-sm text-slate-200 transition hover:bg-slate-700"
            title="Avancer d'un tick"
          >
            <StepForward className="h-4 w-4" />
            <span>+1</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className="rounded-xl border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 transition hover:bg-slate-700 hover:text-white"
            title="Réinitialiser à tick 0"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        <div className="h-6 w-px bg-slate-700/80" />

        {/* Sélecteur de vitesse */}
        <div className="flex items-center gap-1 rounded-xl bg-slate-950/70 p-1">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onSpeedChange(s)}
              className={`rounded-lg px-2 py-1 text-xs font-medium transition ${
                speed === s
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              ×{s}
            </button>
          ))}
        </div>

        <div className="h-6 w-px bg-slate-700/80" />

        {/* Indicateurs moteur & caméra */}
        <div className="flex items-center gap-3 font-mono text-xs text-slate-300">
          <div>
            <span className="text-slate-500">TICK </span>
            <span className="font-semibold text-white">{tick.toLocaleString('fr-FR')}</span>
          </div>
          <div>
            <span className="text-slate-500">TPS </span>
            <span className="text-emerald-300">{tps}</span>
          </div>
          <div className="hidden sm:block">
            <span className="text-slate-500">SEED </span>
            <span className="text-slate-200">{seed}</span>
          </div>
          <div>
            <span className="text-slate-500">ZOOM </span>
            <span className="text-slate-200">{Math.round(zoom * 100)}%</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onRecenter}
          className="ml-1 flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-300 transition hover:bg-slate-700 hover:text-white"
          title="Recentrer la caméra sur le monde"
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Recentrer</span>
        </button>
      </div>
    </div>
  );
}
