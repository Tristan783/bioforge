import { TICKS_PER_YEAR, type SeasonId, type SeasonState } from '../shared/types';

export interface SeasonMeta {
  id: SeasonId;
  label: string;
  colorClass: string;
}

export const SEASON_METADATA: Record<SeasonId, SeasonMeta> = {
  spring: { id: 'spring', label: 'Printemps', colorClass: 'text-emerald-300' },
  summer: { id: 'summer', label: 'Été', colorClass: 'text-amber-300' },
  autumn: { id: 'autumn', label: 'Automne', colorClass: 'text-orange-300' },
  winter: { id: 'winter', label: 'Hiver', colorClass: 'text-sky-300' },
};

/** Amplitude thermique maximale (en °C) entre la moyenne annuelle et le pic été/hiver */
const MAX_SEASON_TEMP_SWING = 14;

/**
 * Calcule l'état climatique saisonnier pour un tick donné.
 * - yearProgress ∈ [0, 1) : 0=Printemps, 0.25=Été, 0.5=Automne, 0.75=Hiver
 * - temperatureOffset : sin(2π * (yearProgress - 0.125)) * 14 * seasonIntensity
 *   → pic chaud au milieu de l'été (0.375), creux froid au milieu de l'hiver (0.875)
 */
export function getSeasonState(tick: number, seasonIntensity: number): SeasonState {
  const safeTick = Math.max(0, tick);
  const year = Math.floor(safeTick / TICKS_PER_YEAR) + 1;
  const yearProgress = (safeTick % TICKS_PER_YEAR) / TICKS_PER_YEAR;

  let season: SeasonId;
  if (yearProgress < 0.25) {
    season = 'spring';
  } else if (yearProgress < 0.5) {
    season = 'summer';
  } else if (yearProgress < 0.75) {
    season = 'autumn';
  } else {
    season = 'winter';
  }

  const phase = (yearProgress - 0.125) * Math.PI * 2;
  const wave = Math.sin(phase); // +1 au milieu de l'été, -1 au milieu de l'hiver
  const intensity = Math.min(1, Math.max(0, seasonIntensity));

  const temperatureOffset = wave * MAX_SEASON_TEMP_SWING * intensity;

  // Facteur de pousse : vigoureux au printemps/été, ralenti en automne, quasi nul en hiver intense
  const springBoost = season === 'spring' ? 0.18 : 0;
  const rawGrowth = 0.72 + wave * 0.45 * (0.25 + 0.75 * intensity) + springBoost;
  const growthFactor = Math.min(1.25, Math.max(0.05, rawGrowth));

  return {
    year,
    season,
    yearProgress,
    temperatureOffset,
    growthFactor,
  };
}
