import {
  Crosshair,
  FastForward,
  Leaf,
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  Sprout,
  Sun,
  Zap,
} from 'lucide-react';
import { SEASON_METADATA } from '../engine/seasons';
import {
  BIOME_METADATA,
  type HoveredCellInfo,
  type SeasonId,
  type SimulationSnapshot,
  type SimulationSpeed,
} from '../shared/types';

const SPEEDS: SimulationSpeed[] = [1, 2, 5, 15, 50, 'turbo'];

interface HudBarProps {
  snapshot: SimulationSnapshot | null;
  zoom: number;
  hoveredCell: HoveredCellInfo | null;
  onTogglePlay: () => void;
  onAdvanceYear: () => void;
  onSpeedChange: (speed: SimulationSpeed) => void;
  onReset: () => void;
  onRecenter: () => void;
}

function SeasonIcon({ season }: { season: SeasonId }) {
  switch (season) {
    case 'spring':
      return <Sprout className="h-3.5 w-3.5 text-emerald-300" />;
    case 'summer':
      return <Sun className="h-3.5 w-3.5 text-amber-300" />;
    case 'autumn':
      return <Leaf className="h-3.5 w-3.5 text-orange-300" />;
    case 'winter':
      return <Snowflake className="h-3.5 w-3.5 text-sky-300" />;
  }
}

export function HudBar({
  snapshot,
  zoom,
  hoveredCell,
  onTogglePlay,
  onAdvanceYear,
  onSpeedChange,
  onReset,
  onRecenter,
}: HudBarProps) {
  const running = snapshot?.running ?? false;
  const speed = snapshot?.speed ?? 1;
  const headless = snapshot?.headlessActive ?? false;
  const tick = snapshot?.tick ?? 0;
  const tps = snapshot?.ticksPerSecond ?? 0;
  const season = snapshot?.season;
  const plantCount = snapshot?.plantCount ?? 0;
  const creatureCount = snapshot?.creatureCount ?? 0;
  const activeSpecies = snapshot?.activeSpeciesCount ?? 0;
  const maxGeneration = snapshot?.maxGeneration ?? 1;
  const sexualBirths = snapshot?.sexualBirthCount ?? 0;
  const asexualBirths = snapshot?.asexualBirthCount ?? 0;
  const totalBirths = sexualBirths + asexualBirths;
  const sexualPct = totalBirths > 0 ? Math.round((sexualBirths / totalBirths) * 100) : 0;
  const dietCounts = snapshot?.dietCounts ?? { herbivores: 0, omnivores: 0, carnivores: 0 };
  const seasonMeta = season ? SEASON_METADATA[season.season] : SEASON_METADATA.spring;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-10 flex justify-center px-4">
      <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-slate-700/70 bg-slate-900/85 px-4 py-2.5 shadow-2xl backdrop-blur-md">
        {/* Contrôles de lecture */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 active:scale-95"
            title={running || headless ? 'Mettre en pause (Espace)' : 'Lancer la simulation (Espace)'}
          >
            {running || headless ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{running || headless ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onAdvanceYear}
            className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-slate-700 hover:text-sky-200"
            title="Calculer 1 année complète (7 200 ticks) en mode accéléré"
          >
            <FastForward className="h-3.5 w-3.5" />
            <span>+1 An</span>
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
          {SPEEDS.map((s) => {
            const isTurbo = s === 'turbo';
            const active = speed === s;
            return (
              <button
                key={String(s)}
                type="button"
                onClick={() => onSpeedChange(s)}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
                  active
                    ? isTurbo
                      ? 'bg-amber-500/25 text-amber-300 ring-1 ring-amber-500/50'
                      : 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                    : isTurbo
                      ? 'text-amber-400/80 hover:text-amber-300'
                      : 'text-slate-400 hover:text-slate-200'
                }`}
                title={
                  isTurbo
                    ? 'Mode Turbo sans rendu carte (calcul CPU maximal)'
                    : `Vitesse ×${s}`
                }
              >
                {isTurbo ? (
                  <>
                    <Zap className="h-3 w-3" />
                    <span>Turbo</span>
                  </>
                ) : (
                  `×${s}`
                )}
              </button>
            );
          })}
        </div>

        <div className="h-6 w-px bg-slate-700/80" />

        {/* Saison & Année */}
        <div className="flex items-center gap-1.5 rounded-xl bg-slate-950/60 px-2.5 py-1 text-xs">
          <SeasonIcon season={season?.season ?? 'spring'} />
          <span className={`font-semibold ${seasonMeta.colorClass}`}>{seasonMeta.label}</span>
          <span className="font-mono text-slate-400">An {season?.year ?? 1}</span>
        </div>

        <div className="h-6 w-px bg-slate-700/80" />

        {/* Indicateurs écosystème & évolution */}
        <div className="flex items-center gap-3 font-mono text-xs text-slate-300">
          <div>
            <span className="text-slate-500">CRÉATURES </span>
            <span className="font-semibold text-amber-300">
              {creatureCount.toLocaleString('fr-FR')}
            </span>
          </div>
          <div
            className="hidden items-center gap-1.5 sm:flex"
            title="Herbivores / Omnivores / Carnivores"
          >
            <span className="text-emerald-400">H:{dietCounts.herbivores}</span>
            <span className="text-amber-300">O:{dietCounts.omnivores}</span>
            <span className="text-rose-400">C:{dietCounts.carnivores}</span>
          </div>
          <div>
            <span className="text-slate-500">ESPÈCES </span>
            <span className="font-semibold text-violet-300">{activeSpecies}</span>
          </div>
          <div className="hidden sm:block">
            <span className="text-slate-500">GEN </span>
            <span className="font-semibold text-sky-300">{maxGeneration}</span>
          </div>
          {totalBirths > 0 && (
            <div
              className="hidden lg:block"
              title={`Cumul depuis le début — Naissances sexuées : ${sexualBirths.toLocaleString('fr-FR')} · Asexuées : ${asexualBirths.toLocaleString('fr-FR')}`}
            >
              <span className="text-slate-500">SEX </span>
              <span className="font-semibold text-pink-300">{sexualPct}%</span>
            </div>
          )}
          <div>
            <span className="text-slate-500">PLANTES </span>
            <span className="font-semibold text-emerald-300">
              {plantCount.toLocaleString('fr-FR')}
            </span>
          </div>
          <div className="hidden md:block">
            <span className="text-slate-500">TICK </span>
            <span className="text-slate-200">{tick.toLocaleString('fr-FR')}</span>
          </div>
          <div className="hidden lg:block">
            <span className="text-slate-500">TPS </span>
            <span className="text-emerald-300">{tps}</span>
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
          title="Recentrer la caméra sur le monde (C)"
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Recentrer</span>
        </button>

        {/* Sonde de biome sous le curseur intégrée à droite de la barre */}
        <div className="hidden min-w-[185px] items-center gap-2 border-l border-slate-700/80 pl-2.5 text-xs xl:flex">
          {hoveredCell ? (
            <>
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/30"
                style={{ backgroundColor: BIOME_METADATA[hoveredCell.biome].hex }}
              />
              <span className="truncate font-medium text-slate-100">
                {BIOME_METADATA[hoveredCell.biome].name}
              </span>
              <span className="ml-auto shrink-0 font-mono text-[11px] text-slate-400">
                {hoveredCell.temperature.toFixed(0)}°C · {Math.round(hoveredCell.elevation * 100)}%
              </span>
            </>
          ) : (
            <span className="font-mono text-[11px] text-slate-500">Survolez un biome</span>
          )}
        </div>
      </div>
    </div>
  );
}
