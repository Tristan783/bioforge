import { describe, expect, it } from 'vitest';
import {
  BiomeId,
  CREATURE_STRIDE,
  MAP_SIZE_DIMENSIONS,
  PLANT_STRIDE,
  TICKS_PER_YEAR,
  resolveConfigDimensions,
} from '../shared/types';
import { getBiomeLocomotion, getHabitatProfile } from './biomes';
import { BRAIN_INPUTS } from './brain';
import { PlantSystem } from './plants';
import { SeededRng } from './rng';
import { getSeasonState } from './seasons';
import { Simulation } from './simulation';
import { generateTerrain } from './terrain';

describe('Écosystème aquatique & Biomes (Step 8)', () => {
  it('applique des courbes asymétriques réalistes par biome (eau, terre, neige, désert)', () => {
    const fish = getBiomeLocomotion(BiomeId.DeepWater, 0.95, 14);
    const landWalker = getBiomeLocomotion(BiomeId.Plains, 0.05, 16);
    const fishOnLand = getBiomeLocomotion(BiomeId.Plains, 0.95, 14);
    const walkerInDeep = getBiomeLocomotion(BiomeId.DeepWater, 0.05, 16);

    // Nager en eau profonde (aquatique) est plus rapide et plus économe que marcher sur terre
    expect(fish.speedMult).toBeGreaterThan(landWalker.speedMult);
    expect(fish.energyMult).toBeLessThan(landWalker.energyMult);
    expect(fish.hostile).toBe(false);

    // Un aquatique sur terre et un terrestre en eau profonde sont lourdement pénalisés
    expect(fishOnLand.speedMult).toBeLessThan(0.25);
    expect(fishOnLand.energyMult).toBeGreaterThan(4.5);
    expect(fishOnLand.hostile).toBe(true);
    expect(walkerInDeep.speedMult).toBeLessThan(0.3);
    expect(walkerInDeep.energyMult).toBeGreaterThan(4.5);
    expect(walkerInDeep.hostile).toBe(true);

    // Un amphibien intermédiaire n'est hostile ni sur terre ni en mer,
    // mais est nettement moins rapide/économe que les spécialistes purs de chaque milieu
    const amphLand = getBiomeLocomotion(BiomeId.Plains, 0.5, 16);
    const amphSea = getBiomeLocomotion(BiomeId.DeepWater, 0.5, 16);
    expect(amphLand.hostile).toBe(false);
    expect(amphSea.hostile).toBe(false);
    expect(amphLand.speedMult).toBeLessThan(landWalker.speedMult * 0.5);
    expect(amphLand.energyMult).toBeGreaterThan(landWalker.energyMult * 2.5);
    expect(amphSea.speedMult).toBeLessThan(fish.speedMult * 0.55);
    expect(amphSea.energyMult).toBeGreaterThan(fish.energyMult * 3.0);

    // Gros écart thermique dans la neige, faible écart sur plaine tempérée
    const snowColdAdapted = getBiomeLocomotion(BiomeId.Snow, 0.05, -4);
    const snowWarmAdapted = getBiomeLocomotion(BiomeId.Snow, 0.05, 24);
    expect(snowColdAdapted.speedMult).toBeGreaterThan(snowWarmAdapted.speedMult * 1.6);
    expect(snowColdAdapted.energyMult).toBeLessThan(snowWarmAdapted.energyMult * 0.65);

    const plainsCold = getBiomeLocomotion(BiomeId.Plains, 0.05, -4);
    const plainsWarm = getBiomeLocomotion(BiomeId.Plains, 0.05, 24);
    expect(Math.abs(plainsCold.speedMult - plainsWarm.speedMult)).toBeLessThan(0.06);

    expect(getHabitatProfile(0.5, 16)).toHaveLength(4);
  });

  it('fait pousser algues côtières (kind=3) et plancton profond (kind=4) stables en hiver', () => {
    const terrain = generateTerrain(
      resolveConfigDimensions({
        seed: 'ocean-flora',
        mapSize: 'small',
        seaLevel: 0.45,
        baseTemperature: 14,
      }),
    );
    const rng = new SeededRng('ocean-flora-rng');
    const plants = new PlantSystem(terrain, 'small', rng, getSeasonState(0, 0.8));

    const coastalAlgae = plants.list.filter((p) => p.kind === 3).length;
    const deepPlankton = plants.list.filter((p) => p.kind === 4).length;
    expect(coastalAlgae).toBeGreaterThan(0);
    expect(deepPlankton).toBeGreaterThan(0);

    // Simuler un hiver complet sur la flore aquatique
    const winter = getSeasonState(Math.floor(TICKS_PER_YEAR * 0.875), 0.9);
    for (let i = 0; i < 300; i += 1) {
      plants.update(terrain, rng, winter, 4);
    }

    const afterCoastal = plants.list.filter((p) => p.kind === 3).length;
    const afterDeep = plants.list.filter((p) => p.kind === 4).length;
    expect(afterCoastal).toBeGreaterThan(0);
    expect(afterDeep).toBeGreaterThan(0);
    expect(plants.count).toBeLessThanOrEqual(MAP_SIZE_DIMENSIONS.small.maxPlants);
  });

  it('supporte les 3 origines de vie (ocean, land, mixed) avec requins et herbivores marins', () => {
    const simOcean = new Simulation({
      seed: 'primordial-sea',
      mapSize: 'small',
      lifeOrigin: 'ocean',
      initialCreatures: 50,
    });

    for (let i = 0; i < 600; i += 1) {
      simOcean.step();
    }

    simOcean.setObservatoryOpen(true);
    const snapOcean = simOcean.getSnapshot(false, 1, 0);
    expect(snapOcean.creatureCount).toBeGreaterThan(0);
    expect(snapOcean.plantCount).toBeLessThanOrEqual(MAP_SIZE_DIMENSIONS.small.maxPlants);

    const firstId = snapOcean.creatureBuffer[8];
    simOcean.setSelectedCreature(firstId);
    const inspected = simOcean.getSnapshot(false, 1, 0).selectedCreature;
    expect(inspected?.inputs).toHaveLength(BRAIN_INPUTS);

    // En mode Océan, la majorité des créatures démarre et vit avec un gène aquatique élevé
    let avgAquatic = 0;
    let marinePlants = 0;
    for (let i = 0; i < snapOcean.creatureCount; i += 1) {
      avgAquatic += snapOcean.creatureBuffer[i * CREATURE_STRIDE + 11];
    }
    avgAquatic /= snapOcean.creatureCount;
    for (let i = 0; i < snapOcean.plantCount; i += 1) {
      if (snapOcean.plantBuffer[i * PLANT_STRIDE + 3] >= 3) {
        marinePlants += 1;
      }
    }

    expect(avgAquatic).toBeGreaterThan(0.65);
    expect(marinePlants).toBeGreaterThan(0);
    expect(snapOcean.dietCounts.carnivores).toBeGreaterThan(0);
    expect(snapOcean.observatoryData?.history[0].avgAquatic).toBeGreaterThan(0.65);

    // Mode Mixte : combine créatures terrestres et aquatiques
    const simMixed = new Simulation({
      seed: 'mixed-world',
      mapSize: 'small',
      lifeOrigin: 'mixed',
      initialCreatures: 60,
    });
    const snapMixed = simMixed.getSnapshot(false, 1, 0);
    let landInit = 0;
    let waterInit = 0;
    for (let i = 0; i < snapMixed.creatureCount; i += 1) {
      const aq = snapMixed.creatureBuffer[i * CREATURE_STRIDE + 11];
      if (aq < 0.35) landInit += 1;
      if (aq > 0.65) waterInit += 1;
    }
    expect(landInit).toBeGreaterThan(15);
    expect(waterInit).toBeGreaterThan(10);
  });
});
