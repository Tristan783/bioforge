import { describe, expect, it } from 'vitest';
import { BiomeId, TICKS_PER_YEAR } from '../shared/types';
import { getSeasonState } from './seasons';
import { Simulation } from './simulation';

describe('getSeasonState (Step 2)', () => {
  it('enchaîne les 4 saisons sur 7 200 ticks et passe à l’An 2', () => {
    expect(getSeasonState(0, 0.65).season).toBe('spring');
    expect(getSeasonState(TICKS_PER_YEAR * 0.26, 0.65).season).toBe('summer');
    expect(getSeasonState(TICKS_PER_YEAR * 0.51, 0.65).season).toBe('autumn');
    expect(getSeasonState(TICKS_PER_YEAR * 0.76, 0.65).season).toBe('winter');

    const year2 = getSeasonState(TICKS_PER_YEAR, 0.65);
    expect(year2.year).toBe(2);
    expect(year2.season).toBe('spring');
  });

  it('module l’écart thermique selon seasonIntensity', () => {
    const summerMid = Math.floor(TICKS_PER_YEAR * 0.375);
    const winterMid = Math.floor(TICKS_PER_YEAR * 0.875);

    expect(getSeasonState(summerMid, 0).temperatureOffset).toBeCloseTo(0, 5);
    expect(getSeasonState(winterMid, 0).temperatureOffset).toBeCloseTo(0, 5);

    expect(getSeasonState(summerMid, 1).temperatureOffset).toBeGreaterThan(13);
    expect(getSeasonState(winterMid, 1).temperatureOffset).toBeLessThan(-13);
  });
});

describe('PlantSystem dans Simulation (Step 2)', () => {
  it('est 100 % déterministe et respecte la séparation terre/eau des types de plantes', () => {
    const simA = new Simulation({ seed: 'flore-test', mapSize: 'small' });
    const simB = new Simulation({ seed: 'flore-test', mapSize: 'small' });

    for (let i = 0; i < 40; i += 1) {
      simA.step();
      simB.step();
    }

    const snapA = simA.getSnapshot(false, 1, 0);
    const snapB = simB.getSnapshot(false, 1, 0);

    expect(snapA.plantCount).toBeGreaterThan(0);
    expect(snapA.plantCount).toBe(snapB.plantCount);
    expect(snapA.plantBuffer).toEqual(snapB.plantBuffer);

    // Vérifier que les plantes terrestres (kind <= 2) ne sont pas dans l'eau/montagne/neige
    // et que les plantes aquatiques (kind >= 3) sont exclusivement dans l'eau
    const terrain = simA.terrain;
    for (let i = 0; i < snapA.plantCount; i += 1) {
      const x = snapA.plantBuffer[i * 4];
      const y = snapA.plantBuffer[i * 4 + 1];
      const kind = snapA.plantBuffer[i * 4 + 3];
      const col = Math.floor(x / terrain.cellSize);
      const row = Math.floor(y / terrain.cellSize);
      const biome = terrain.biomes[row * terrain.cols + col] as BiomeId;
      if (kind >= 3) {
        expect(biome === BiomeId.DeepWater || biome === BiomeId.ShallowWater).toBe(true);
      } else {
        expect(biome).not.toBe(BiomeId.DeepWater);
        expect(biome).not.toBe(BiomeId.ShallowWater);
        expect(biome).not.toBe(BiomeId.Mountain);
        expect(biome).not.toBe(BiomeId.Snow);
      }
    }
  });
});
