import { useState } from 'react';
import { Dna, GitBranch, TrendingUp, X } from 'lucide-react';
import { GENOME_BOUNDS } from '../engine/genome';
import {
  TICKS_PER_YEAR,
  type EventHistoryMarker,
  type HistoryPoint,
  type SpeciesSummary,
} from '../shared/types';

type ObservatoryTab = 'populations' | 'genetics' | 'phylogeny';

interface ObservatoryModalProps {
  open: boolean;
  currentTick: number;
  history: HistoryPoint[];
  species: SpeciesSummary[];
  eventMarkers: EventHistoryMarker[];
  sexualBirthCount: number;
  asexualBirthCount: number;
  onClose: () => void;
}

interface LineSeries {
  label: string;
  tooltip?: string;
  color: string;
  dashed?: boolean;
  values: number[];
  displayValue: string;
}

type TimeWindow = 'all' | '20y' | '5y' | '2y';
type PhylogenyFilter = 'living' | 'major' | 'all';

const TIME_WINDOWS: { id: TimeWindow; label: string; years: number | null }[] = [
  { id: 'all', label: 'Tout', years: null },
  { id: '20y', label: '20 ans', years: 20 },
  { id: '5y', label: '5 ans', years: 5 },
  { id: '2y', label: '2 ans', years: 2 },
];

function MultiLineSvgChart({
  ticks,
  series,
  maxValue,
  yLabel,
  eventMarkers,
}: {
  ticks: number[];
  series: LineSeries[];
  maxValue: number;
  yLabel: string;
  eventMarkers: EventHistoryMarker[];
}) {
  if (ticks.length < 2) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-800 bg-slate-950/60 text-xs text-slate-400">
        Laisse tourner la simulation quelques secondes (ou clique sur +1 An) pour tracer les courbes.
      </div>
    );
  }

  const width = 760;
  const height = 270;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const minTick = ticks[0];
  const maxTick = Math.max(minTick + 1, ticks[ticks.length - 1]);
  const safeMax = Math.max(1, maxValue);

  const toX = (t: number) => padL + ((t - minTick) / (maxTick - minTick)) * plotW;
  const toY = (v: number) => padT + plotH - (Math.min(safeMax, Math.max(0, v)) / safeMax) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const xTicks = [0, 0.25, 0.5, 0.75, 1];
  const visibleMarkers = eventMarkers.filter((m) => m.endTick >= minTick && m.startTick <= maxTick);

  return (
    <div className="space-y-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full rounded-xl border border-slate-800 bg-slate-950/70"
      >
        {/* Bandes & marqueurs de crises climatiques */}
        {visibleMarkers.map((m, idx) => {
          const clampedStart = Math.max(minTick, m.startTick);
          const clampedEnd = Math.min(maxTick, Math.max(clampedStart, m.endTick));
          const x1 = toX(clampedStart);
          const x2 = toX(clampedEnd);
          const bandW = Math.max(2, x2 - x1);
          const labelY = padT + 11 + (idx % 2) * 11;
          return (
            <g key={`marker-${m.id}`}>
              <title>
                {m.label} — An {(m.startTick / TICKS_PER_YEAR + 1).toFixed(1)}
              </title>
              <rect
                x={x1}
                y={padT}
                width={bandW}
                height={plotH}
                fill={m.color}
                fillOpacity={0.08}
              />
              <line
                x1={x1}
                y1={padT}
                x2={x1}
                y2={padT + plotH}
                stroke={m.color}
                strokeOpacity={0.65}
                strokeWidth={1.2}
                strokeDasharray="3 3"
              />
              <text
                x={Math.min(width - padR - 46, x1 + 3)}
                y={labelY}
                fill={m.color}
                className="font-mono text-[8.5px] font-semibold"
              >
                {m.label}
              </text>
            </g>
          );
        })}

        {/* Grille horizontale */}
        {yTicks.map((ratio) => {
          const y = padT + plotH * (1 - ratio);
          return (
            <g key={ratio}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="rgba(148,163,184,0.12)"
                strokeWidth={1}
              />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[10px]"
              >
                {Math.round(safeMax * ratio)}
              </text>
            </g>
          );
        })}

        {/* Axe X en années */}
        {xTicks.map((ratio) => {
          const tickVal = minTick + (maxTick - minTick) * ratio;
          const x = toX(tickVal);
          return (
            <text
              key={ratio}
              x={x}
              y={height - 10}
              textAnchor="middle"
              className="fill-slate-500 font-mono text-[10px]"
            >
              An {(tickVal / TICKS_PER_YEAR + 1).toFixed(1)}
            </text>
          );
        })}

        <text x={padL} y={12} className="fill-slate-500 text-[9px] uppercase tracking-wider">
          {yLabel}
        </text>

        {/* Courbes */}
        {series.map((s) => {
          const path = s.values
            .map((v, i) => `${i === 0 ? 'M' : 'L'} ${toX(ticks[i]).toFixed(1)} ${toY(v).toFixed(1)}`)
            .join(' ');
          return (
            <path
              key={s.label}
              d={path}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? '5 4' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </svg>

      {/* Légende valeurs courantes (1 ligne sur grand écran) */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {series.map((s) => (
          <div
            key={s.label}
            title={s.tooltip ?? s.label}
            className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-xs"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="truncate text-slate-300">{s.label}</span>
            </div>
            <span className="shrink-0 font-mono font-semibold text-white">{s.displayValue}</span>
          </div>
        ))}
      </div>

      {visibleMarkers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800/80 bg-slate-950/50 px-3 py-1.5 text-[11px]">
          <span className="text-slate-400">Crises enregistrées :</span>
          {visibleMarkers.map((m) => (
            <span
              key={`legend-${m.id}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-slate-200"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: m.color }} />
              {m.label} (An {(m.startTick / TICKS_PER_YEAR + 1).toFixed(1)})
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const MAJOR_LINEAGE_MIN_BORN = 15;

function PhylogeneticTreeChart({
  species,
  currentTick,
}: {
  species: SpeciesSummary[];
  currentTick: number;
}) {
  const [filter, setFilter] = useState<PhylogenyFilter>('living');

  if (species.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-800 bg-slate-950/60 text-xs text-slate-400">
        Aucune espèce enregistrée pour l’instant.
      </div>
    );
  }

  const hasLiving = species.some((sp) => sp.livingCount > 0);
  const effectiveFilter: PhylogenyFilter = filter === 'living' && !hasLiving ? 'major' : filter;

  let visibleSpecies = species;
  if (effectiveFilter !== 'all') {
    const byId = new Map<number, SpeciesSummary>(species.map((sp) => [sp.id, sp]));
    const keepIds = new Set<number>();

    const markWithAncestors = (sp: SpeciesSummary) => {
      let cur: SpeciesSummary | undefined = sp;
      while (cur && !keepIds.has(cur.id)) {
        keepIds.add(cur.id);
        cur = cur.parentId !== null ? byId.get(cur.parentId) : undefined;
      }
    };

    for (const sp of species) {
      if (effectiveFilter === 'living') {
        if (sp.livingCount > 0) markWithAncestors(sp);
      } else if (sp.livingCount > 0 || sp.parentId === null || sp.totalBorn >= MAJOR_LINEAGE_MIN_BORN) {
        markWithAncestors(sp);
      }
    }

    visibleSpecies = species.filter((sp) => keepIds.has(sp.id));
  }

  // Ordonner l'arbre en DFS pour placer les espèces filles juste sous leur parente
  const childrenMap = new Map<number | null, SpeciesSummary[]>();
  for (const sp of visibleSpecies) {
    const key = sp.parentId;
    const list = childrenMap.get(key) ?? [];
    list.push(sp);
    childrenMap.set(key, list);
  }
  for (const list of childrenMap.values()) {
    list.sort((a, b) => a.createdTick - b.createdTick);
  }

  const ordered: { sp: SpeciesSummary; depth: number }[] = [];
  const visited = new Set<number>();
  const visit = (sp: SpeciesSummary, depth: number) => {
    if (visited.has(sp.id)) return;
    visited.add(sp.id);
    ordered.push({ sp, depth });
    const kids = childrenMap.get(sp.id) ?? [];
    for (const k of kids) {
      visit(k, depth + 1);
    }
  };
  for (const root of childrenMap.get(null) ?? []) {
    visit(root, 0);
  }
  for (const sp of visibleSpecies) {
    visit(sp, 0);
  }

  const rowIndexById = new Map<number, number>();
  ordered.forEach((item, idx) => rowIndexById.set(item.sp.id, idx));

  const rowH = 26;
  const padL = 170;
  const padR = 95;
  const padT = 22;
  const padB = 26;
  const width = 760;
  const height = Math.max(220, padT + padB + ordered.length * rowH);
  const plotW = width - padL - padR;
  const maxT = Math.max(600, currentTick);

  const toX = (t: number) => padL + (Math.min(maxT, Math.max(0, t)) / maxT) * plotW;
  const hiddenCount = species.length - visibleSpecies.length;
  const livingCount = species.filter((sp) => sp.livingCount > 0).length;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          {effectiveFilter === 'all'
            ? `Toutes les espèces enregistrées : ${species.length}`
            : effectiveFilter === 'living'
              ? `Lignées vivantes (${livingCount}) et leurs ancêtres : ${visibleSpecies.length} / ${species.length}`
              : `Lignées majeures affichées : ${visibleSpecies.length} / ${species.length}${
                  hiddenCount > 0 ? ` (${hiddenCount} éphémères masquées)` : ''
                }`}
        </span>
        <div className="flex items-center gap-1 rounded-lg bg-slate-950/80 p-0.5">
          {hasLiving && (
            <button
              type="button"
              onClick={() => setFilter('living')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                effectiveFilter === 'living'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Vivantes ({livingCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => setFilter('major')}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              effectiveFilter === 'major'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Majeures
          </button>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              effectiveFilter === 'all'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Toutes ({species.length})
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
        {/* Repères temporels verticaux */}
        {[0, 0.25, 0.5, 0.75, 1].map((r) => {
          const t = maxT * r;
          const x = toX(t);
          return (
            <g key={r}>
              <line
                x1={x}
                y1={padT - 6}
                x2={x}
                y2={height - padB}
                stroke="rgba(148,163,184,0.1)"
                strokeWidth={1}
              />
              <text
                x={x}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[9px]"
              >
                An {(t / TICKS_PER_YEAR + 1).toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Connecteurs parent -> enfant */}
        {ordered.map(({ sp }, idx) => {
          if (sp.parentId === null) return null;
          const parentIdx = rowIndexById.get(sp.parentId);
          if (parentIdx === undefined) return null;
          const xStart = toX(sp.createdTick);
          const yParent = padT + parentIdx * rowH + rowH * 0.5;
          const yChild = padT + idx * rowH + rowH * 0.5;
          return (
            <path
              key={`link-${sp.id}`}
              d={`M ${xStart} ${yParent} L ${xStart} ${yChild}`}
              stroke={`hsl(${Math.round(sp.hue)}, 70%, 58%)`}
              strokeOpacity={0.55}
              strokeWidth={1.5}
              strokeDasharray="3 2"
              fill="none"
            />
          );
        })}

        {/* Barres de lignée */}
        {ordered.map(({ sp }, idx) => {
          const y = padT + idx * rowH + rowH * 0.5;
          const x1 = toX(sp.createdTick);
          const endTick = sp.livingCount > 0 ? maxT : (sp.extinctTick ?? maxT);
          const x2 = Math.max(x1 + 5, toX(endTick));
          const color = `hsl(${Math.round(sp.hue)}, 72%, 56%)`;
          const alive = sp.livingCount > 0;
          const dietTag = sp.founderDiet < 0.35 ? 'H' : sp.founderDiet <= 0.65 ? 'O' : 'C';

          return (
            <g key={sp.id}>
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className={`text-[10.5px] italic ${alive ? 'fill-slate-100' : 'fill-slate-500'}`}
              >
                {sp.name} [{dietTag}]
              </text>

              <line
                x1={x1}
                y1={y}
                x2={x2}
                y2={y}
                stroke={color}
                strokeOpacity={alive ? 0.92 : 0.38}
                strokeWidth={alive ? 5 : 3}
                strokeLinecap="round"
              />
              <circle cx={x1} cy={y} r={3} fill={color} />

              <text
                x={x2 + 6}
                y={y + 3}
                className={`font-mono text-[9.5px] ${alive ? 'fill-emerald-300' : 'fill-slate-500'}`}
              >
                {alive ? `${sp.livingCount} viv.` : `† (${sp.totalBorn})`}
              </text>
            </g>
          );
        })}
        </svg>
      </div>
    </div>
  );
}

export function ObservatoryModal({
  open,
  currentTick,
  history,
  species,
  eventMarkers,
  sexualBirthCount,
  asexualBirthCount,
  onClose,
}: ObservatoryModalProps) {
  const [tab, setTab] = useState<ObservatoryTab>('populations');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('all');

  if (!open) return null;

  const totalBirths = sexualBirthCount + asexualBirthCount;
  const sexualPct = totalBirths > 0 ? Math.round((sexualBirthCount / totalBirths) * 100) : 0;

  const selectedWindow = TIME_WINDOWS.find((w) => w.id === timeWindow);
  let filteredHistory = history;
  if (selectedWindow?.years !== null && selectedWindow?.years !== undefined && history.length > 2) {
    const cutoff = currentTick - selectedWindow.years * TICKS_PER_YEAR;
    const sliced = history.filter((h) => h.tick >= cutoff);
    filteredHistory = sliced.length >= 2 ? sliced : history.slice(-Math.min(history.length, 6));
  }

  const ticks = filteredHistory.map((h) => h.tick);
  const latest = filteredHistory[filteredHistory.length - 1];

  const maxPop = Math.max(
    20,
    ...filteredHistory.map((h) => Math.max(h.herbivores, h.omnivores, h.carnivores, h.plants / 10)),
  );

  const populationSeries: LineSeries[] = [
    {
      label: 'Herbivores',
      color: '#34d399',
      values: filteredHistory.map((h) => h.herbivores),
      displayValue: String(latest?.herbivores ?? 0),
    },
    {
      label: 'Omnivores',
      color: '#fbbf24',
      values: filteredHistory.map((h) => h.omnivores),
      displayValue: String(latest?.omnivores ?? 0),
    },
    {
      label: 'Carnivores',
      color: '#fb7185',
      values: filteredHistory.map((h) => h.carnivores),
      displayValue: String(latest?.carnivores ?? 0),
    },
    {
      label: 'Plantes (÷10)',
      color: '#2dd4bf',
      dashed: true,
      values: filteredHistory.map((h) => h.plants / 10),
      displayValue: String(latest?.plants ?? 0),
    },
    {
      label: 'Espèces',
      tooltip: 'Espèces actives',
      color: '#a78bfa',
      values: filteredHistory.map((h) => h.activeSpecies),
      displayValue: String(latest?.activeSpecies ?? 0),
    },
  ];

  const norm = (val: number, min: number, max: number) =>
    Math.min(100, Math.max(0, ((val - min) / (max - min)) * 100));

  const geneticsSeries: LineSeries[] = [
    {
      label: 'Taille',
      tooltip: 'Taille corporelle moyenne',
      color: '#38bdf8',
      values: filteredHistory.map((h) => norm(h.avgSize, GENOME_BOUNDS.size[0], GENOME_BOUNDS.size[1])),
      displayValue: (latest?.avgSize ?? 0).toFixed(2),
    },
    {
      label: 'Vitesse',
      tooltip: 'Vitesse maximale moyenne',
      color: '#fbbf24',
      values: filteredHistory.map((h) =>
        norm(h.avgSpeed, GENOME_BOUNDS.maxSpeed[0], GENOME_BOUNDS.maxSpeed[1]),
      ),
      displayValue: (latest?.avgSpeed ?? 0).toFixed(2),
    },
    {
      label: 'Vision',
      tooltip: 'Portée de vision moyenne',
      color: '#34d399',
      values: filteredHistory.map((h) =>
        norm(h.avgVision, GENOME_BOUNDS.visionRange[0], GENOME_BOUNDS.visionRange[1]),
      ),
      displayValue: String(Math.round(latest?.avgVision ?? 0)),
    },
    {
      label: 'Régime',
      tooltip: 'Régime moyen (0% = Herbivore, 100% = Carnivore)',
      color: '#fb7185',
      values: filteredHistory.map((h) => h.avgDiet * 100),
      displayValue: `${Math.round((latest?.avgDiet ?? 0) * 100)}%`,
    },
    {
      label: 'Aquatique',
      tooltip: 'Adaptation aquatique moyenne (0% = Terre, 100% = Eau)',
      color: '#22d3ee',
      values: filteredHistory.map((h) => (h.avgAquatic ?? 0) * 100),
      displayValue: `${Math.round((latest?.avgAquatic ?? 0) * 100)}%`,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 px-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <section
        className="flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 text-slate-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête propre sur 2 lignes : Titre + Fermer, puis Onglets + Fenêtre temporelle */}
        <div className="mb-3 space-y-2.5 border-b border-slate-800 pb-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
              <h2 className="text-base font-semibold text-white">Observatoire scientifique</h2>
              <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                An {(currentTick / TICKS_PER_YEAR + 1).toFixed(1)} · {species.length} espèces
              </span>
              {totalBirths > 0 && (
                <span
                  className="rounded-md bg-pink-500/15 px-2 py-0.5 font-mono text-[11px] text-pink-300 ring-1 ring-pink-500/30"
                  title={`Cumul depuis le début — Sexuées : ${sexualBirthCount.toLocaleString('fr-FR')} · Asexuées : ${asexualBirthCount.toLocaleString('fr-FR')}`}
                >
                  Sexuée {sexualPct}% ({sexualBirthCount.toLocaleString('fr-FR')}/
                  {totalBirths.toLocaleString('fr-FR')})
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              title="Fermer l'Observatoire (Échap)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-slate-950/80 p-1 text-xs">
              <button
                type="button"
                onClick={() => setTab('populations')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                  tab === 'populations'
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" />
                <span>Populations</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('genetics')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                  tab === 'genetics'
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Dna className="h-3.5 w-3.5" />
                <span>Dérive génétique</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('phylogeny')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                  tab === 'phylogeny'
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <GitBranch className="h-3.5 w-3.5" />
                <span>Arbre phylogénétique</span>
              </button>
            </div>

            {tab !== 'phylogeny' && (
              <div className="flex items-center gap-1 rounded-xl bg-slate-950/80 p-1 text-[11px]">
                {TIME_WINDOWS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setTimeWindow(w.id)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      timeWindow === w.id
                        ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Contenu de l'onglet actif (une seule barre de scroll stylisée) */}
        <div className="overflow-y-auto pr-1">
          {tab === 'populations' && (
            <MultiLineSvgChart
              ticks={ticks}
              series={populationSeries}
              maxValue={maxPop}
              yLabel="Effectifs"
              eventMarkers={eventMarkers}
            />
          )}
          {tab === 'genetics' && (
            <MultiLineSvgChart
              ticks={ticks}
              series={geneticsSeries}
              maxValue={100}
              yLabel="Échelle normalisée (%)"
              eventMarkers={eventMarkers}
            />
          )}
          {tab === 'phylogeny' && (
            <PhylogeneticTreeChart species={species} currentTick={currentTick} />
          )}
        </div>
      </section>
    </div>
  );
}
