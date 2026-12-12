import { BIOME_METADATA, type HoveredCellInfo } from '../shared/types';

interface TerrainProbeBadgeProps {
  cell: HoveredCellInfo | null;
}

/**
 * Badge discret d'observatoire affichant les propriétés physiques de la cellule sous le curseur.
 */
export function TerrainProbeBadge({ cell }: TerrainProbeBadgeProps) {
  if (!cell) return null;

  const meta = BIOME_METADATA[cell.biome];

  return (
    <div className="pointer-events-none fixed right-5 top-4 z-20 flex items-center gap-3 rounded-xl border border-slate-700/70 bg-slate-900/85 px-3.5 py-2 text-xs text-slate-200 shadow-xl backdrop-blur-md">
      <div className="flex items-center gap-2">
        <span
          className="h-3 w-3 rounded-full ring-1 ring-white/30"
          style={{ backgroundColor: meta.hex }}
        />
        <span className="font-semibold text-white">{meta.name}</span>
      </div>

      <div className="h-3.5 w-px bg-slate-700" />

      <div className="flex items-center gap-2.5 font-mono text-[11px] text-slate-300">
        <span>
          <span className="text-slate-500">ALT </span>
          {Math.round(cell.elevation * 100)}%
        </span>
        <span>
          <span className="text-slate-500">TEMP </span>
          {cell.temperature.toFixed(1)}°C
        </span>
        <span>
          <span className="text-slate-500">HUM </span>
          {Math.round(cell.humidity * 100)}%
        </span>
      </div>
    </div>
  );
}
