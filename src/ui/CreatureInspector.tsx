import { Brain, Crosshair, X } from 'lucide-react';
import { getHabitatProfile } from '../engine/biomes';
import {
  BRAIN_HIDDEN,
  BRAIN_INPUTS,
  BRAIN_INPUT_LABELS,
  BRAIN_OUTPUTS,
  BRAIN_OUTPUT_LABELS,
  MEMORY_LABELS,
} from '../engine/brain';
import { TICKS_PER_YEAR, type InspectedCreatureDetail } from '../shared/types';

interface CreatureInspectorProps {
  creature: InspectedCreatureDetail;
  isDead: boolean;
  followSelected: boolean;
  onToggleFollow: () => void;
  onClose: () => void;
}

function getDietBadge(diet: number): { label: string; className: string } {
  if (diet < 0.35) {
    return { label: 'Herbivore', className: 'bg-emerald-500/20 text-emerald-300 ring-emerald-500/40' };
  }
  if (diet <= 0.65) {
    return { label: 'Omnivore', className: 'bg-amber-500/20 text-amber-300 ring-amber-500/40' };
  }
  return { label: 'Carnivore', className: 'bg-rose-500/20 text-rose-300 ring-rose-500/40' };
}

function getHabitatBadge(aquatic: number): { label: string; className: string } {
  if (aquatic >= 0.65) {
    return { label: 'Aquatique', className: 'bg-cyan-500/20 text-cyan-300 ring-cyan-500/40' };
  }
  if (aquatic >= 0.35) {
    return { label: 'Amphibien', className: 'bg-teal-500/20 text-teal-300 ring-teal-500/40' };
  }
  return { label: 'Terrestre', className: 'bg-slate-700/50 text-slate-300 ring-slate-600/60' };
}

function activationColor(value: number): string {
  const clamped = Math.max(-1, Math.min(1, value));
  if (clamped >= 0) {
    const intensity = Math.round(clamped * 100);
    return `color-mix(in srgb, #34d399 ${intensity}%, #334155)`;
  }
  const intensity = Math.round(-clamped * 100);
  return `color-mix(in srgb, #38bdf8 ${intensity}%, #334155)`;
}

function NeuralNetworkSvg({ creature }: { creature: InspectedCreatureDetail }) {
  const width = 304;
  const height = 492;
  const xIn = 104;
  const xHid = 184;
  const xOut = 248;

  const inPos = Array.from({ length: BRAIN_INPUTS }, (_, i) => ({
    x: xIn,
    y: 12 + i * 17.2,
  }));
  const hidPos = Array.from({ length: BRAIN_HIDDEN }, (_, h) => ({
    x: xHid,
    y: 24 + h * 34.2,
  }));
  const outPos = Array.from({ length: BRAIN_OUTPUTS }, (_, o) => ({
    x: xOut,
    y: 38 + o * 51.5,
  }));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
      {/* Connexions Entrées -> Cachée */}
      {hidPos.map((hp, h) =>
        inPos.map((ip, i) => {
          const w = creature.wIH[h * BRAIN_INPUTS + i] ?? 0;
          if (Math.abs(w) < 0.28) return null;
          const srcAct = Math.abs(creature.inputs[i] ?? 0);
          const alpha = Math.min(0.92, 0.1 + srcAct * 0.55 + Math.min(0.3, Math.abs(w) * 0.12));
          return (
            <line
              key={`ih-${i}-${h}`}
              x1={ip.x}
              y1={ip.y}
              x2={hp.x}
              y2={hp.y}
              stroke={w >= 0 ? '#34d399' : '#fb7185'}
              strokeOpacity={alpha}
              strokeWidth={0.6 + Math.min(1.6, Math.abs(w) * 0.5)}
            />
          );
        }),
      )}

      {/* Connexions Cachée -> Sorties */}
      {outPos.map((op, o) =>
        hidPos.map((hp, h) => {
          const w = creature.wHO[o * BRAIN_HIDDEN + h] ?? 0;
          if (Math.abs(w) < 0.25) return null;
          const srcAct = Math.abs(creature.hidden[h] ?? 0);
          const alpha = Math.min(0.95, 0.14 + srcAct * 0.6 + Math.min(0.28, Math.abs(w) * 0.12));
          return (
            <line
              key={`ho-${h}-${o}`}
              x1={hp.x}
              y1={hp.y}
              x2={op.x}
              y2={op.y}
              stroke={w >= 0 ? '#34d399' : '#fb7185'}
              strokeOpacity={alpha}
              strokeWidth={0.7 + Math.min(1.8, Math.abs(w) * 0.55)}
            />
          );
        }),
      )}

      {/* Nœuds d'entrée + labels */}
      {inPos.map((p, i) => {
        const val = creature.inputs[i] ?? 0;
        const isMemory = i >= 25;
        const isSocial = i >= 22 && i <= 24;
        return (
          <g key={`in-${i}`}>
            <text
              x={p.x - 9}
              y={p.y + 3}
              textAnchor="end"
              className={`text-[8.5px] ${
                isMemory ? 'fill-violet-300' : isSocial ? 'fill-cyan-300' : 'fill-slate-400'
              }`}
            >
              {BRAIN_INPUT_LABELS[i]}
            </text>
            <circle
              cx={p.x}
              cy={p.y}
              r={4.5}
              fill={activationColor(val)}
              stroke={isMemory ? '#a78bfa' : isSocial ? '#22d3ee' : '#0f172a'}
              strokeWidth={isMemory || isSocial ? 1.4 : 1.2}
            >
              <title>{`${BRAIN_INPUT_LABELS[i]} : ${val.toFixed(2)}`}</title>
            </circle>
          </g>
        );
      })}

      {/* Nœuds cachés */}
      {hidPos.map((p, h) => {
        const val = creature.hidden[h] ?? 0;
        return (
          <circle
            key={`hid-${h}`}
            cx={p.x}
            cy={p.y}
            r={5.2}
            fill={activationColor(val)}
            stroke="#1e293b"
            strokeWidth={1.2}
          >
            <title>{`Caché #${h + 1} : ${val.toFixed(2)}`}</title>
          </circle>
        );
      })}

      {/* Nœuds de sortie + labels + valeur */}
      {outPos.map((p, o) => {
        const val = creature.outputs[o] ?? 0;
        const isMemoryOut = o >= 6;
        return (
          <g key={`out-${o}`}>
            <circle
              cx={p.x}
              cy={p.y}
              r={6}
              fill={activationColor(val)}
              stroke={isMemoryOut ? '#a78bfa' : '#e2e8f0'}
              strokeOpacity={isMemoryOut ? 0.9 : 0.45}
              strokeWidth={isMemoryOut ? 1.6 : 1.2}
            >
              <title>{`${BRAIN_OUTPUT_LABELS[o]} : ${val.toFixed(2)}`}</title>
            </circle>
            <text
              x={p.x + 10}
              y={p.y - 1}
              className={`text-[9px] font-medium ${isMemoryOut ? 'fill-violet-200' : 'fill-slate-200'}`}
            >
              {BRAIN_OUTPUT_LABELS[o]}
            </text>
            <text x={p.x + 10} y={p.y + 9} className="fill-slate-400 font-mono text-[8px]">
              {val >= 0 ? `+${val.toFixed(2)}` : val.toFixed(2)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function CreatureInspector({
  creature,
  isDead,
  followSelected,
  onToggleFollow,
  onClose,
}: CreatureInspectorProps) {
  const dietBadge = getDietBadge(creature.diet);
  const habitatBadge = getHabitatBadge(creature.aquatic);
  const habitatProfile = getHabitatProfile(creature.aquatic, creature.optimalTemp);
  const energyPct = Math.round(Math.max(0, Math.min(1, creature.energy / creature.maxEnergy)) * 100);
  const ageYears = (creature.age / TICKS_PER_YEAR).toFixed(2);

  return (
    <aside className="no-scrollbar fixed bottom-32 right-4 top-16 z-20 flex w-80 flex-col overflow-y-auto rounded-2xl border border-slate-700/70 bg-slate-900/90 p-3.5 text-slate-200 shadow-2xl backdrop-blur-md">
      {/* En-tête créature & espèce */}
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="h-3 w-3 shrink-0 rounded-full ring-1 ring-white/40"
              style={{ backgroundColor: `hsl(${Math.round(creature.speciesHue)}, 72%, 56%)` }}
            />
            <h2 className="truncate text-sm font-semibold italic text-white">
              {creature.speciesName}
            </h2>
          </div>
          <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-slate-400">
            <span>#{creature.id}</span>
            <span>·</span>
            <span>Gén. {creature.generation}</span>
            {isDead && (
              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                Décédée
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {!isDead && (
            <button
              type="button"
              onClick={onToggleFollow}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                followSelected
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title="Verrouiller la caméra sur cette créature"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>Suivre</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            title="Fermer l'inspecteur"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Régime, Milieu & Énergie */}
      <div className="mb-3 space-y-2 rounded-xl border border-slate-800 bg-slate-950/55 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ${dietBadge.className}`}>
              {dietBadge.label} ({Math.round(creature.diet * 100)}%)
            </span>
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ${habitatBadge.className}`}>
              {habitatBadge.label} ({Math.round(creature.aquatic * 100)}%)
            </span>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ${
                creature.nearbyKinCount > 0
                  ? 'bg-cyan-500/20 text-cyan-300 ring-cyan-500/40'
                  : 'bg-slate-800/70 text-slate-400 ring-slate-700/60'
              }`}
              title={
                creature.nearbyKinCount > 0
                  ? 'Bonus de groupe actif (défense troupeau ou attaque meute)'
                  : 'Aucun congénère proche'
              }
            >
              {creature.nearbyKinCount > 0
                ? `En groupe (${creature.nearbyKinCount + 1})`
                : 'Isolée'}
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-300">
            Énergie {energyPct}%
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full transition-all ${
              energyPct > 55 ? 'bg-emerald-400' : energyPct > 28 ? 'bg-amber-400' : 'bg-rose-400'
            }`}
            style={{ width: `${energyPct}%` }}
          />
        </div>
      </div>

      {/* Fiche biologique & génome */}
      <div className="mb-3 grid grid-cols-2 gap-1.5 font-mono text-[11px]">
        <div className="rounded-lg bg-slate-950/50 px-2.5 py-1.5">
          <span className="block text-[10px] text-slate-500">ÂGE</span>
          <span className="text-slate-200">{ageYears} ans</span>
        </div>
        <div className="rounded-lg bg-slate-950/50 px-2.5 py-1.5">
          <span className="block text-[10px] text-slate-500">DESCENDANTS</span>
          <span className="text-emerald-300">{creature.offspringCount}</span>
        </div>
        <div className="rounded-lg bg-slate-950/50 px-2.5 py-1.5">
          <span className="block text-[10px] text-slate-500">TAILLE / VITESSE</span>
          <span className="text-slate-200">
            {creature.size.toFixed(1)} · {creature.maxSpeed.toFixed(2)}
          </span>
        </div>
        <div className="rounded-lg bg-slate-950/50 px-2.5 py-1.5">
          <span className="block text-[10px] text-slate-500">VISION / T° OPT.</span>
          <span className="text-slate-200">
            {Math.round(creature.visionRange)} · {creature.optimalTemp.toFixed(0)}°C
          </span>
        </div>
      </div>

      {/* Mobilité & efficacité énergétique par biome */}
      <div className="mb-3 rounded-xl border border-slate-800 bg-slate-950/45 p-2">
        <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-wider text-slate-400">
          Aisance par biome (vitesse / effic.)
        </span>
        <div className="grid grid-cols-2 gap-1 font-mono text-[10.5px]">
          {habitatProfile.map((entry) => (
            <div
              key={entry.label}
              className={`flex items-center justify-between rounded-md px-2 py-1 ${
                entry.hostile ? 'bg-rose-950/40 text-rose-300' : 'bg-slate-900/70 text-slate-200'
              }`}
            >
              <span className="text-slate-400">{entry.label}</span>
              <span>
                {entry.speedPct}% · {entry.efficiencyPct}%
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Mémoire interne récurrente (3 échelles) */}
      <div className="mb-3 rounded-xl border border-violet-500/25 bg-slate-950/50 p-2">
        <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-wider text-violet-300">
          Mémoire interne (récurrente)
        </span>
        <div className="space-y-1.5">
          {MEMORY_LABELS.map((label, idx) => {
            const val = Math.max(-1, Math.min(1, creature.memory?.[idx] ?? 0));
            const pct = Math.round(Math.abs(val) * 50);
            const isPos = val >= 0;
            return (
              <div key={label} className="flex items-center gap-2 text-[10.5px]">
                <span className="w-24 shrink-0 text-slate-400">{label}</span>
                <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                  <div className="absolute inset-y-0 left-1/2 w-px bg-slate-600/80" />
                  <div
                    className={`absolute inset-y-0 ${isPos ? 'bg-emerald-400' : 'bg-sky-400'}`}
                    style={
                      isPos
                        ? { left: '50%', width: `${pct}%` }
                        : { right: '50%', width: `${pct}%` }
                    }
                  />
                </div>
                <span className="w-10 text-right font-mono text-[10px] text-slate-300">
                  {val >= 0 ? `+${val.toFixed(2)}` : val.toFixed(2)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Réseau de neurones en direct */}
      <div className="border-t border-slate-800 pt-3">
        <div className="mb-1.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            <Brain className="h-3.5 w-3.5 text-emerald-400" />
            <span>
              Cerveau ({BRAIN_INPUTS} → {BRAIN_HIDDEN} → {BRAIN_OUTPUTS})
            </span>
          </div>
          <span className="text-[10px] text-slate-500">+ vert · − rose</span>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
          <NeuralNetworkSvg creature={creature} />
        </div>
      </div>
    </aside>
  );
}
