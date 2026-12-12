import { describe, expect, it } from 'vitest';
import {
  BiomeId,
  DEFAULT_SIMULATION_CONFIG,
  resolveConfigDimensions,
} from '../shared/types';
import { generateTerrain } from './terrain';

describe('generateTerrain (Step 1)', () => {
  it('est 100 % déterministe pour une même graine et configuration', () => {
    const config = resolveConfigDimensions({ seed: 'ile-mystere-7', mapSize: 'small' });
    const terrainA = generateTerrain(config);
    const terrainB = generateTerrain(config);

    expect(terrainA.elevation).toEqual(terrainB.elevation);
    expect(terrainA.temperature).toEqual(terrainB.temperature);
    expect(terrainA.humidity).toEqual(terrainB.humidity);
    expect(terrainA.biomes).toEqual(terrainB.biomes);
  });

  it('garantit des bords océaniques autour de la carte (île / archipel)', () => {
    const config = resolveConfigDimensions({ seed: 'archipel-test', mapSize: 'small' });
    const terrain = generateTerrain(config);

    const isWater = (b: number) => b === BiomeId.DeepWater || b === BiomeId.ShallowWater;

    // Vérifie les 4 bords de la carte
    for (let col = 0; col < terrain.cols; col += 1) {
      expect(isWater(terrain.biomes[col])).toBe(true);
      expect(isWater(terrain.biomes[(terrain.rows - 1) * terrain.cols + col])).toBe(true);
    }
    for (let row = 0; row < terrain.rows; row += 1) {
      expect(isWater(terrain.biomes[row * terrain.cols])).toBe(true);
      expect(isWater(terrain.biomes[row * terrain.cols + (terrain.cols - 1)])).toBe(true);
    }
  });

  it('augmente la proportion d’eau quand le niveau de la mer monte', () => {
    const lowSea = generateTerrain(
      resolveConfigDimensions({ ...DEFAULT_SIMULATION_CONFIG, mapSize: 'small', seaLevel: 0.3 }),
    );
    const highSea = generateTerrain(
      resolveConfigDimensions({ ...DEFAULT_SIMULATION_CONFIG, mapSize: 'small', seaLevel: 0.6 }),
    );

    const countWater = (biomes: Uint8Array) =>
      biomes.reduce(
        (acc, b) => acc + (b === BiomeId.DeepWater || b === BiomeId.ShallowWater ? 1 : 0),
        0,
      );

    expect(countWater(highSea.biomes)).toBeGreaterThan(countWater(lowSea.biomes));
  });

  it('augmente la température moyenne quand baseTemperature augmente', () => {
    const cold = generateTerrain(
      resolveConfigDimensions({ ...DEFAULT_SIMULATION_CONFIG, mapSize: 'small', baseTemperature: 2 }),
    );
    const warm = generateTerrain(
      resolveConfigDimensions({ ...DEFAULT_SIMULATION_CONFIG, mapSize: 'small', baseTemperature: 28 }),
    );

    const avg = (arr: Float32Array) => arr.reduce((s, v) => s + v, 0) / arr.length;
    expect(avg(warm.temperature)).toBeGreaterThan(avg(cold.temperature) + 20);
  });
});
