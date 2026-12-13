import {
  ArrowDownToLine,
  CloudLightning,
  Crosshair,
  Flame,
  Snowflake,
  Sparkles,
  Sun,
  Waves,
  X,
} from 'lucide-react';
import type { RandomEventsMode, TriggerableEventType } from '../shared/types';

interface EventsMenuProps {
  open: boolean;
  meteorTargetMode: boolean;
  randomEventsMode: RandomEventsMode;
  activeCount: number;
  onTriggerEvent: (type: TriggerableEventType) => void;
  onToggleMeteorTarget: () => void;
  onChangeRandomMode: (mode: RandomEventsMode) => void;
  onClearEvents: () => void;
  onClose: () => void;
}

const RANDOM_MODE_OPTIONS: { value: RandomEventsMode; label: string; hint: string }[] = [
  { value: 'off', label: 'Désactivé', hint: 'Uniquement sur déclenchement manuel' },
  { value: 'rare', label: 'Rares', hint: '1 crise spontanée tous les 10 à 15 ans' },
  { value: 'frequent', label: 'Fréquents', hint: '1 crise spontanée tous les 5 à 7 ans' },
];

export function EventsMenu({
  open,
  meteorTargetMode,
  randomEventsMode,
  activeCount,
  onTriggerEvent,
  onToggleMeteorTarget,
  onChangeRandomMode,
  onClearEvents,
  onClose,
}: EventsMenuProps) {
  if (!open) return null;

  return (
    <section className="fixed left-1/2 top-16 z-30 w-[400px] max-w-[92vw] -translate-x-1/2 rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 text-slate-200 shadow-2xl backdrop-blur-md">
      <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <CloudLightning className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-white">Événements & Catastrophes</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          title="Fermer le panneau Événements"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Crises climatiques progressives */}
      <div className="mb-3">
        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Crises climatiques (1–3 ans, cumulables)
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onTriggerEvent('ice_age')}
            className="flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-2.5 py-2 text-left transition hover:border-sky-400/60 hover:bg-sky-500/20"
          >
            <Snowflake className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
            <div>
              <div className="text-xs font-semibold text-sky-200">Ère glaciaire</div>
              <div className="text-[10px] text-slate-400">-10 °C · avancée des neiges</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onTriggerEvent('drought')}
            className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-left transition hover:border-amber-400/60 hover:bg-amber-500/20"
          >
            <Sun className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div>
              <div className="text-xs font-semibold text-amber-200">Sécheresse</div>
              <div className="text-[10px] text-slate-400">+7 °C · désertification</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onTriggerEvent('sea_rise')}
            className="flex items-start gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-2 text-left transition hover:border-cyan-400/60 hover:bg-cyan-500/20"
          >
            <Waves className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
            <div>
              <div className="text-xs font-semibold text-cyan-200">Montée des eaux</div>
              <div className="text-[10px] text-slate-400">+7,5 % niveau marin</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onTriggerEvent('sea_drop')}
            className="flex items-start gap-2 rounded-xl border border-teal-500/30 bg-teal-500/10 px-2.5 py-2 text-left transition hover:border-teal-400/60 hover:bg-teal-500/20"
          >
            <ArrowDownToLine className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
            <div>
              <div className="text-xs font-semibold text-teal-200">Baisse des eaux</div>
              <div className="text-[10px] text-slate-400">-7,5 % · nouvelles terres</div>
            </div>
          </button>
        </div>
      </div>

      {/* Catastrophes brutales */}
      <div className="mb-3">
        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Catastrophes brutales
        </p>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onTriggerEvent('tsunami')}
            className="flex flex-col items-center gap-1 rounded-xl border border-cyan-500/35 bg-cyan-500/12 px-2 py-2 text-center transition hover:border-cyan-400/60 hover:bg-cyan-500/22"
          >
            <Waves className="h-4 w-4 text-cyan-300" />
            <span className="text-[11px] font-semibold text-cyan-200">Tsunami</span>
            <span className="text-[10px] text-slate-400">Vague côtière</span>
          </button>

          <button
            type="button"
            onClick={onToggleMeteorTarget}
            className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center transition ${
              meteorTargetMode
                ? 'border-rose-400 bg-rose-500/30 text-rose-100 ring-1 ring-rose-400/60'
                : 'border-rose-500/35 bg-rose-500/12 text-rose-200 hover:border-rose-400/60 hover:bg-rose-500/22'
            }`}
          >
            <Crosshair className="h-4 w-4 text-rose-300" />
            <span className="text-[11px] font-semibold">Météore (clic)</span>
            <span className="text-[10px] text-slate-300/80">
              {meteorTargetMode ? 'Viseur actif' : 'Cibler la carte'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTriggerEvent('meteor')}
            className="flex flex-col items-center gap-1 rounded-xl border border-orange-500/35 bg-orange-500/12 px-2 py-2 text-center transition hover:border-orange-400/60 hover:bg-orange-500/22"
          >
            <Flame className="h-4 w-4 text-orange-300" />
            <span className="text-[11px] font-semibold text-orange-200">Météore</span>
            <span className="text-[10px] text-slate-400">Impact aléatoire</span>
          </button>
        </div>
      </div>

      {/* Événements aléatoires */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-medium text-slate-300">Événements aléatoires</span>
          <span className="text-[10px] text-slate-500">Marée naturelle ±1,4 % active</span>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900/90 p-1">
          {RANDOM_MODE_OPTIONS.map((opt) => {
            const active = randomEventsMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeRandomMode(opt.value)}
                title={opt.hint}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {activeCount > 0 && (
        <button
          type="button"
          onClick={onClearEvents}
          className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Apaiser les {activeCount} crise{activeCount > 1 ? 's' : ''} active{activeCount > 1 ? 's' : ''}</span>
        </button>
      )}
    </section>
  );
}
