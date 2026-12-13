import { describe, expect, it } from 'vitest';
import { BiomeId, resolveConfigDimensions, TICKS_PER_YEAR } from '../shared/types';
import { BrainInput } from './brain';
import { computeMaxEnergy, computePlantGainFactor } from './creatures';
import { PlantSystem } from './plants';
import { SeededRng } from './rng';
import { getSeasonState } from './seasons';
import { Simulation } from './simulation';
import { generateTerrain } from './terrain';

describe('Équilibrage écologique terrestre (Step 7)', () => {
  it('maintient les buissons vivaces (kind=1) en dormance hivernale tandis que les herbes gèlent', () => {
    const terrain = generateTerrain(
      resolveConfigDimensions({
        seed: 'bioforge-alpha',
        mapSize: 'small',
        seaLevel: 0.42,
        mountainStrength: 1.0,
        baseTemperature: 16,
        baseHumidity: 0.55,
      }),
    );

    // S'assurer qu'il y a bien des cellules de forêt et de plaine sur un terrain froid en hiver
    const rng = new SeededRng('plant-winter');
    const spring = getSeasonState(0, 0.8);
    const plants = new PlantSystem(terrain, 'small', rng, spring);

    const initialBushes = plants.list.filter((p) => p.kind === 1).length;
    const initialGrass = plants.list.filter((p) => p.kind === 0).length;
    expect(initialBushes).toBeGreaterThan(0);
    expect(initialGrass).toBeGreaterThan(0);

    // Simuler un hiver rude constant (-5 °C de décalage)
    const harshWinter = getSeasonState(Math.floor(TICKS_PER_YEAR * 0.875), 1.0);
    for (let i = 0; i < 450; i += 1) {
      plants.update(terrain, rng, harshWinter, 4);
    }

    const remainingBushes = plants.list.filter((p) => p.kind === 1);
    const remainingGrass = plants.list.filter((p) => p.kind === 0);

    // Les buissons survivent en dormance (>= 0.35) sans mourir de froid alors que les herbes gèlent
    expect(remainingBushes.length).toBeGreaterThanOrEqual(initialBushes);
    for (const bush of remainingBushes) {
      const cellTemp = terrain.temperature[bush.cellIdx] + harshWinter.temperatureOffset;
      if (cellTemp < 1.5) {
        expect(bush.energy).toBeGreaterThanOrEqual(0.35);
      }
    }
    expect(remainingGrass.length).toBeLessThan(initialGrass);

    // Vérifier aussi que consommer un buisson laisse la souche enracinée (>= 0.1)
    const idx = plants.list.findIndex((p) => p.kind === 1 && p.energy >= 0.35);
    if (idx >= 0) {
      const harvested = plants.consumePlant(idx);
      expect(harvested).toBeGreaterThan(0.2);
      plants.compactConsumed();
      expect(plants.list.some((p) => p.kind === 1 && p.energy >= 0.08)).toBe(true);
    }
  });

  it('avantage les grandes créatures sur les buissons vivaces et réserves, et bloque le vol aux extrêmes', () => {
    const smallSize = 3.9;
    const midSize = 5.3;
    const largeSize = 6.5;

    expect(computeMaxEnergy(largeSize)).toBeGreaterThan(computeMaxEnergy(smallSize) * 2.0);

    // Petits : herbes OK, grands buissons inaccessibles (0)
    expect(computePlantGainFactor(smallSize, 0)).toBeGreaterThan(0.45);
    expect(computePlantGainFactor(smallSize, 1)).toBe(0);

    // Moyens : zone de chevauchement (peuvent manger les deux)
    expect(computePlantGainFactor(midSize, 0)).toBeGreaterThan(0.15);
    expect(computePlantGainFactor(midSize, 1)).toBeGreaterThan(0.45);

    // Grands : buissons très nutritifs, herbes basses inaccessibles (0)
    expect(computePlantGainFactor(largeSize, 1)).toBeGreaterThan(0.95);
    expect(computePlantGainFactor(largeSize, 0)).toBe(0);

    // Plantes arides communes à toutes les tailles
    expect(computePlantGainFactor(smallSize, 2)).toBeGreaterThan(0);
    expect(computePlantGainFactor(largeSize, 2)).toBeGreaterThan(0);
  });

  it('alimente les entrées saisonnières du cerveau et reste stable sans explosion d’espèces', () => {
    const sim = new Simulation({
      seed: 'step7-ecology',
      mapSize: 'small',
      initialCreatures: 50,
      mutationRate: 0.15,
      mutationStrength: 0.22,
    });

    // Avancer jusqu'au printemps / été puis vérifier les entrées saisonnières
    for (let i = 0; i < 900; i += 1) {
      sim.step();
    }

    sim.setObservatoryOpen(true);
    const snap = sim.getSnapshot(false, 1, 0);
    expect(snap.creatureCount).toBeGreaterThan(0);

    const firstId = snap.creatureBuffer[8];
    sim.setSelectedCreature(firstId);
    const inspected = sim.getSnapshot(false, 1, 0).selectedCreature;
    expect(inspected).not.toBeNull();

    const seasonRad = snap.season.yearProgress * Math.PI * 2;
    expect(inspected!.inputs[BrainInput.SeasonSin]).toBeCloseTo(Math.sin(seasonRad), 4);
    expect(inspected!.inputs[BrainInput.SeasonCos]).toBeCloseTo(Math.cos(seasonRad), 4);

    // La spéciation reste lisible (pas d'explosion à des centaines d'espèces en 900 ticks)
    expect(snap.totalSpeciesCount).toBeLessThan(40);
    expect(BiomeId.Forest).toBeDefined();
  });
});
