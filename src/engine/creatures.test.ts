import { describe, expect, it } from 'vitest';
import { BiomeId, CREATURE_STRIDE } from '../shared/types';
import { Simulation } from './simulation';

describe('CreatureSystem dans Simulation (Step 3)', () => {
  it('est 100 % déterministe pour une même graine et configuration', () => {
    const simA = new Simulation({ seed: 'faune-alpha', mapSize: 'small', initialCreatures: 40 });
    const simB = new Simulation({ seed: 'faune-alpha', mapSize: 'small', initialCreatures: 40 });

    for (let i = 0; i < 120; i += 1) {
      simA.step();
      simB.step();
    }

    const snapA = simA.getSnapshot(false, 1, 0);
    const snapB = simB.getSnapshot(false, 1, 0);

    expect(snapA.creatureCount).toBe(snapB.creatureCount);
    expect(snapA.creatureBuffer).toEqual(snapB.creatureBuffer);
    expect(snapA.carcassCount).toBe(snapB.carcassCount);
    expect(snapA.carcassBuffer).toEqual(snapB.carcassBuffer);
  });

  it('maintient les espèces terrestres sur terre et les espèces marines dans l’eau via capteurs et physique', () => {
    const sim = new Simulation({
      seed: 'cotes-test',
      mapSize: 'small',
      initialCreatures: 60,
      lifeOrigin: 'land',
    });

    for (let i = 0; i < 200; i += 1) {
      sim.step();
    }

    const snap = sim.getSnapshot(false, 1, 0);
    const terrain = sim.terrain;

    expect(snap.creatureCount).toBeGreaterThan(0);

    let onLandCount = 0;
    for (let i = 0; i < snap.creatureCount; i += 1) {
      const x = snap.creatureBuffer[i * CREATURE_STRIDE];
      const y = snap.creatureBuffer[i * CREATURE_STRIDE + 1];
      const col = Math.min(terrain.cols - 1, Math.max(0, Math.floor(x / terrain.cellSize)));
      const row = Math.min(terrain.rows - 1, Math.max(0, Math.floor(y / terrain.cellSize)));
      const biome = terrain.biomes[row * terrain.cols + col] as BiomeId;
      if (biome !== BiomeId.DeepWater) {
        onLandCount += 1;
      }
    }
    expect(onLandCount / snap.creatureCount).toBeGreaterThan(0.85);
  });

  it('gère l’alimentation, la croissance/reproduction et l’apparition de carcasses en cas de famine', () => {
    // Monde très glacial pour provoquer une disparition des plantes puis famine et carcasses
    const coldSim = new Simulation({
      seed: 'famine-test',
      mapSize: 'small',
      initialCreatures: 25,
      baseTemperature: -4,
      seasonIntensity: 0,
    });

    for (let i = 0; i < 2400; i += 1) {
      coldSim.step();
      if (coldSim.carcassCount > 0) break;
    }

    expect(coldSim.carcassCount).toBeGreaterThan(0);
  });
});
