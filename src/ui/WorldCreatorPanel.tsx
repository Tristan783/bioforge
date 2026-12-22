import { useEffect, useState } from 'react';
import {
  Check,
  Dices,
  Dna,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Share2,
  SlidersHorizontal,
} from 'lucide-react';
import {
  MAP_SIZE_DIMENSIONS,
  type InitialFaunaMode,
  type LifeOrigin,
  type MapSizePreset,
  type SimulationConfig,
  type TerrainViewMode,
} from '../shared/types';

interface WorldCreatorPanelProps {
  open: boolean;
  config: SimulationConfig;
  viewMode: TerrainViewMode;
  onToggleOpen: () => void;
  onChangeConfig: (partial: Partial<SimulationConfig>) => void;
  onChangeViewMode: (mode: TerrainViewMode) => void;
  onShareLink: () => Promise<boolean> | boolean | void;
}

const MAP_SIZES: MapSizePreset[] = ['small', 'medium', 'large'];

const LIFE_ORIGINS: { id: LifeOrigin; label: string; title: string }[] = [
  { id: 'mixed', label: 'Mixte', title: 'Espèces terrestres et marines dès le départ' },
  { id: 'land', label: 'Terre', title: 'Uniquement sur terre au départ' },
  { id: 'ocean', label: 'Océan', title: 'Vie marine primitive au départ (sortie des eaux)' },
];

const INITIAL_FAUNA_MODES: { id: InitialFaunaMode; label: string; title: string }[] = [
  { id: 'complete', label: 'Complète', title: 'Herbivores et prédateurs fondateurs' },
  {
    id: 'herbivores',
    label: 'Herbivores seuls',
    title: 'Aucun prédateur au départ : émergence naturelle',
  },
];

const VIEW_MODES: { id: TerrainViewMode; label: string }[] = [
  { id: 'biome', label: 'Biomes' },
  { id: 'elevation', label: 'Altitude' },
  { id: 'temperature', label: 'Temp.' },
  { id: 'humidity', label: 'Humidité' },
];

const RANDOM_SEED_WORDS = [
  'galapagos',
  'pangaea',
  'atoll',
  'vermeil',
  'boréal',
  'solstice',
  'archipel',
  'darwin',
  'toundra',
  'corail',
  'amazonia',
  'horizon',
];

function generateRandomSeed(): string {
  const word = RANDOM_SEED_WORDS[Math.floor(Math.random() * RANDOM_SEED_WORDS.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${word}-${num}`;
}

export function WorldCreatorPanel({
  open,
  config,
  viewMode,
  onToggleOpen,
  onChangeConfig,
  onChangeViewMode,
  onShareLink,
}: WorldCreatorPanelProps) {
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    if (!linkCopied) return;
    const timer = setTimeout(() => setLinkCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [linkCopied]);

  const handleShareClick = async () => {
    const ok = await onShareLink();
    if (ok !== false) {
      setLinkCopied(true);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggleOpen}
        className="fixed left-4 top-16 z-20 flex items-center gap-2 rounded-xl border border-slate-700/70 bg-slate-900/85 px-3 py-2 text-xs font-medium text-slate-200 shadow-lg backdrop-blur-md transition hover:border-emerald-500/50 hover:text-white"
        title="Ouvrir le panneau de création du monde"
      >
        <PanelLeftOpen className="h-4 w-4 text-emerald-400" />
        <span>Monde & Calques</span>
      </button>
    );
  }

  return (
    <aside className="no-scrollbar fixed bottom-32 left-4 top-16 z-20 flex w-72 flex-col overflow-y-auto rounded-2xl border border-slate-700/70 bg-slate-900/88 p-3.5 text-slate-200 shadow-2xl backdrop-blur-md">
      {/* En-tête du panneau */}
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold tracking-wide text-white">Création du monde</h2>
        </div>
        <button
          type="button"
          onClick={onToggleOpen}
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          title="Replier le panneau"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      {/* Graine aléatoire (Seed RNG) */}
      <div className="mb-3">
        <label
          htmlFor="seed-input"
          className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
        >
          Graine (Seed RNG)
        </label>
        <div className="flex gap-1.5">
          <input
            id="seed-input"
            type="text"
            value={config.seed}
            onChange={(e) => onChangeConfig({ seed: e.target.value })}
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-1.5 font-mono text-xs text-slate-100 outline-none transition focus:border-emerald-500"
            placeholder="ex. galapagos-42"
          />
          <button
            type="button"
            onClick={() => onChangeConfig({ seed: generateRandomSeed() })}
            className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-slate-700 active:scale-95"
            title="Générer une nouvelle graine aléatoire"
          >
            <Dices className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleShareClick}
            className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition active:scale-95 ${
              linkCopied
                ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                : 'border-slate-700 bg-slate-800 text-sky-300 hover:bg-slate-700'
            }`}
            title="Copier le lien de partage (graine + paramètres)"
          >
            {linkCopied ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
          </button>
        </div>
        {linkCopied && (
          <p className="mt-1 text-[11px] text-emerald-300">Lien copié dans le presse-papiers !</p>
        )}
      </div>

      {/* Taille de la carte */}
      <div className="mb-3">
        <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Taille de la carte
        </span>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-950/70 p-1">
          {MAP_SIZES.map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => onChangeConfig({ mapSize: size })}
              className={`rounded-lg py-1 text-xs font-medium transition ${
                config.mapSize === size
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {MAP_SIZE_DIMENSIONS[size].label}
            </button>
          ))}
        </div>
      </div>

      {/* Origine de la vie */}
      <div className="mb-3">
        <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Origine de la vie
        </span>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-950/70 p-1">
          {LIFE_ORIGINS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeConfig({ lifeOrigin: opt.id })}
              title={opt.title}
              className={`rounded-lg py-1 text-xs font-medium transition ${
                config.lifeOrigin === opt.id
                  ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Faune initiale */}
      <div className="mb-3">
        <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Faune initiale
        </span>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950/70 p-1">
          {INITIAL_FAUNA_MODES.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeConfig({ initialFauna: opt.id })}
              title={opt.title}
              className={`rounded-lg py-1 text-xs font-medium transition ${
                config.initialFauna === opt.id
                  ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Curseurs de terrain & climat */}
      <div className="space-y-2.5 border-t border-slate-800 pt-3">
        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-slate-300">Niveau de la mer</span>
            <span className="font-mono text-emerald-300">{Math.round(config.seaLevel * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.25}
            max={0.62}
            step={0.01}
            value={config.seaLevel}
            onChange={(e) => onChangeConfig({ seaLevel: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-emerald-400"
          />
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-slate-300">Relief & Montagnes</span>
            <span className="font-mono text-emerald-300">
              ×{config.mountainStrength.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={1.7}
            step={0.05}
            value={config.mountainStrength}
            onChange={(e) => onChangeConfig({ mountainStrength: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-emerald-400"
          />
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-slate-300">Température globale</span>
            <span className="font-mono text-emerald-300">{Math.round(config.baseTemperature)}°C</span>
          </div>
          <input
            type="range"
            min={-4}
            max={34}
            step={1}
            value={config.baseTemperature}
            onChange={(e) => onChangeConfig({ baseTemperature: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-emerald-400"
          />
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-slate-300">Humidité globale</span>
            <span className="font-mono text-emerald-300">
              {Math.round(config.baseHumidity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={0.95}
            step={0.02}
            value={config.baseHumidity}
            onChange={(e) => onChangeConfig({ baseHumidity: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-emerald-400"
          />
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-slate-300">Intensité des saisons</span>
            <span className="font-mono text-emerald-300">
              {Math.round(config.seasonIntensity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={config.seasonIntensity}
            onChange={(e) => onChangeConfig({ seasonIntensity: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-emerald-400"
          />
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-slate-300">Population initiale</span>
            <span className="font-mono text-emerald-300">{config.initialCreatures}</span>
          </div>
          <input
            type="range"
            min={10}
            max={200}
            step={5}
            value={config.initialCreatures}
            onChange={(e) => onChangeConfig({ initialCreatures: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-emerald-400"
          />
        </div>
      </div>

      {/* Section Évolution */}
      <div className="mt-3 space-y-2.5 border-t border-slate-800 pt-3">
        <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          <Dna className="h-3.5 w-3.5 text-emerald-400" />
          <span>Évolution</span>
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-slate-300">Taux de mutation</span>
            <span className="font-mono text-emerald-300">
              {Math.round(config.mutationRate * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.01}
            max={0.5}
            step={0.01}
            value={config.mutationRate}
            onChange={(e) => onChangeConfig({ mutationRate: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-emerald-400"
          />
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-slate-300">Amplitude de mutation</span>
            <span className="font-mono text-emerald-300">
              {Math.round(config.mutationStrength * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.05}
            max={0.6}
            step={0.01}
            value={config.mutationStrength}
            onChange={(e) => onChangeConfig({ mutationStrength: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-emerald-400"
          />
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-slate-300">
          <span>Repeuplement auto si extinction</span>
          <input
            type="checkbox"
            checked={config.autoReseed}
            onChange={(e) => onChangeConfig({ autoReseed: e.target.checked })}
            className="h-4 w-4 cursor-pointer rounded accent-emerald-400"
          />
        </label>
      </div>

      {/* Sélecteur de calque / vue */}
      <div className="mt-4 border-t border-slate-800 pt-3.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          <Layers className="h-3.5 w-3.5 text-emerald-400" />
          <span>Calque d'affichage</span>
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950/70 p-1">
          {VIEW_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeViewMode(m.id)}
              className={`rounded-lg py-1 text-xs font-medium transition ${
                viewMode === m.id
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onToggleOpen}
        className="mt-4 w-full rounded-xl bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/25"
      >
        Observer en plein écran
      </button>
    </aside>
  );
}
