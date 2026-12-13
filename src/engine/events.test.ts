import { describe, expect, it } from 'vitest';
import { BiomeId, DEFAULT_SIMULATION_CONFIG, TICKS_PER_YEAR } from '../shared/types';
import { parseBioForgeJson, stringifyBioForgeJson } from '../storage/validation';
import { EventSystem, computeNaturalTideDelta } from './events';
import { SeededRng } from './rng';
import { Simulation } from './simulation';
import { generateTerrain } from './terrain';

describe('Step 10 — Événements climatiques & Catastrophes', () => {
  it('applique une marée naturelle nulle au tick 0 puis douce et cyclique', () => {
    expect(computeNaturalTideDelta(0)).toBe(0);
    const quarter = computeNaturalTideDelta(450);
    const threeQuarter = computeNaturalTideDelta(1350);
    expect(quarter).toBeGreaterThan(0.01);
    expect(threeQuarter).toBeLessThan(-0.01);
    expect(Math.abs(quarter + threeQuarter)).toBeLessThan(1e-6);
  });

  it("simule une Ère glaciaire progressive (rampe, plateau, neige) puis retour à la normale", () => {
    const terrain = generateTerrain({ ...DEFAULT_SIMULATION_CONFIG, mapSize: 'small' });
    const evSys = new EventSystem();
    evSys.setRandomEventsMode('off');
    const rng = new SeededRng('ice-envelope');
    evSys.triggerEvent('ice_age', 0, rng, terrain);

    // Plateau à mi-crise
    evSys.update(TICKS_PER_YEAR, rng, terrain);
    const plateau = evSys.getModifiers(TICKS_PER_YEAR, terrain.seaLevel, 0);
    expect(plateau.tempDelta).toBeCloseTo(-10, 1);

    // Fin de crise après 3 ans
    evSys.update(TICKS_PER_YEAR * 3, rng, terrain);
    const ended = evSys.getModifiers(TICKS_PER_YEAR * 3, terrain.seaLevel, 0);
    expect(ended.activeEvents).toHaveLength(0);
    expect(ended.tempDelta).toBe(0);

    // Intégration moteur réelle : refroidissement et expansion de la neige
    const sim = new Simulation({ seed: 'ice-age-test', mapSize: 'small', initialCreatures: 18 });
    sim.setRandomEventsMode('off');
    sim.triggerEvent('ice_age');

    for (let i = 0; i < 3200; i += 1) {
      sim.step();
    }
    expect(sim.climateModifiers.tempDelta).toBeLessThan(-8.5);

    let snowCount = 0;
    for (let i = 0; i < sim.terrain.biomes.length; i += 1) {
      if (sim.terrain.biomes[i] === BiomeId.Snow) snowCount += 1;
    }
    expect(snowCount).toBeGreaterThan(0);

    sim.clearEvents();
    expect(sim.climateModifiers.activeEvents).toHaveLength(0);
    expect(sim.climateModifiers.tempDelta).toBe(0);
  });

  it('simule une Sécheresse / Canicule réduisant l’humidité et augmentant la température', () => {
    const sim = new Simulation({ seed: 'drought-test', mapSize: 'small', initialCreatures: 18 });
    sim.setRandomEventsMode('off');
    sim.triggerEvent('drought');

    for (let i = 0; i < 3200; i += 1) {
      sim.step();
    }
    const mods = sim.climateModifiers;
    expect(mods.tempDelta).toBeGreaterThan(5.5);
    expect(mods.humidityDelta).toBeLessThan(-0.18);
    expect(mods.plantGrowthMult).toBeLessThan(0.84);
  });

  it('cumule plusieurs crises en parallèle (ex. Canicule + Montée des eaux)', () => {
    const sim = new Simulation({ seed: 'stack-test', mapSize: 'small', initialCreatures: 18 });
    sim.setRandomEventsMode('off');
    const baseSea = sim.terrain.seaLevel;

    sim.triggerEvent('drought');
    sim.triggerEvent('sea_rise');

    for (let i = 0; i < 3200; i += 1) {
      sim.step();
    }
    const mods = sim.climateModifiers;
    expect(mods.activeEvents).toHaveLength(2);
    expect(mods.tempDelta).toBeGreaterThan(6.5);
    expect(mods.seaLevelDelta).toBeGreaterThan(0.03);
    expect(mods.effectiveSeaLevel).toBeGreaterThan(baseSea + 0.025);
  });

  it("creuse un cratère de météore, détruit la vie locale avec carcasses, déclenche un hiver d'impact et un tsunami si impact marin", () => {
    const sim = new Simulation({ seed: 'meteor-test', mapSize: 'small', initialCreatures: 45 });
    sim.setRandomEventsMode('off');

    const terrain = sim.terrain;
    let landCellIdx = -1;
    let waterCellIdx = -1;
    for (let r = 15; r < terrain.rows - 15; r += 1) {
      for (let c = 15; c < terrain.cols - 15; c += 1) {
        const idx = r * terrain.cols + c;
        const b = terrain.biomes[idx] as BiomeId;
        if (landCellIdx < 0 && (b === BiomeId.Plains || b === BiomeId.Forest)) {
          landCellIdx = idx;
        }
        if (waterCellIdx < 0 && b === BiomeId.DeepWater) {
          waterCellIdx = idx;
        }
      }
    }

    expect(landCellIdx).toBeGreaterThanOrEqual(0);
    expect(waterCellIdx).toBeGreaterThanOrEqual(0);

    const landX = ((landCellIdx % terrain.cols) + 0.5) * terrain.cellSize;
    const landY = (Math.floor(landCellIdx / terrain.cols) + 0.5) * terrain.cellSize;
    const elevBefore = terrain.elevation[landCellIdx];
    const revBefore = sim.terrainRevision;

    sim.triggerEvent('meteor', landX, landY);
    expect(sim.terrain.elevation[landCellIdx]).toBeLessThan(elevBefore - 0.15);
    expect(sim.terrainRevision).toBeGreaterThan(revBefore);

    const mods = sim.climateModifiers;
    expect(mods.activeEvents.some((e) => e.type === 'impact_winter')).toBe(true);
    expect(mods.shockwaves.length).toBeGreaterThanOrEqual(1);

    sim.setObservatoryOpen(true);
    const snap = sim.getSnapshot(false, 1, 0);
    expect(snap.observatoryData?.eventMarkers.some((m) => m.type === 'meteor')).toBe(true);

    // Impact marin -> déclenche un tsunami radial automatique
    const waterX = ((waterCellIdx % terrain.cols) + 0.5) * terrain.cellSize;
    const waterY = (Math.floor(waterCellIdx / terrain.cols) + 0.5) * terrain.cellSize;
    sim.triggerEvent('meteor', waterX, waterY);
    expect(sim.climateModifiers.activeEvents.some((e) => e.type === 'tsunami')).toBe(true);
  });

  it('gère le mode d’événements aléatoires de façon déterministe et silencieuse en An 1', () => {
    const terrain = generateTerrain({ ...DEFAULT_SIMULATION_CONFIG, mapSize: 'small' });
    const evA = new EventSystem();
    const evB = new EventSystem();
    evA.setRandomEventsMode('frequent');
    evB.setRandomEventsMode('frequent');
    const rngA = new SeededRng('random-det-77');
    const rngB = new SeededRng('random-det-77');

    // Silencieux durant toute l'An 1
    for (let t = 1; t < TICKS_PER_YEAR; t += 1) {
      evA.update(t, rngA, terrain);
      evB.update(t, rngB, terrain);
    }
    expect(evA.markerList).toHaveLength(0);

    // Sur 20 ans, produit des crises de manière 100 % déterministe
    for (let t = TICKS_PER_YEAR; t <= TICKS_PER_YEAR * 20; t += 600) {
      evA.update(t, rngA, terrain);
      evB.update(t, rngB, terrain);
    }
    expect(evA.markerList.length).toBeGreaterThan(0);
    expect(evB.markerList).toEqual(evA.markerList);

    // Mode 'off' ne déclenche rien
    const evOff = new EventSystem();
    evOff.setRandomEventsMode('off');
    const rngOff = new SeededRng('random-off');
    for (let t = TICKS_PER_YEAR; t <= TICKS_PER_YEAR * 20; t += 600) {
      evOff.update(t, rngOff, terrain);
    }
    expect(evOff.markerList).toHaveLength(0);
  });

  it('déclenche un tsunami actif et met à jour sa vague jusqu’à dissipation', () => {
    const sim = new Simulation({ seed: 'tsunami-test', mapSize: 'small', initialCreatures: 25 });
    sim.setRandomEventsMode('off');
    sim.triggerEvent('tsunami');

    expect(sim.climateModifiers.activeEvents.some((e) => e.type === 'tsunami')).toBe(true);
    for (let i = 0; i < 200; i += 1) {
      sim.step();
    }
    const mid = sim.climateModifiers.activeEvents.find((e) => e.type === 'tsunami');
    expect(mid).toBeDefined();
    expect(mid!.progress).toBeGreaterThan(0.4);

    for (let i = 0; i < 300; i += 1) {
      sim.step();
    }
    expect(sim.climateModifiers.activeEvents.some((e) => e.type === 'tsunami')).toBe(false);
  });

  it('sérialise et restaure exactement les crises actives, cratères et marqueurs', () => {
    const simA = new Simulation({ seed: 'save-events-99', mapSize: 'small', initialCreatures: 25 });
    simA.setRandomEventsMode('off');
    simA.triggerEvent('sea_rise');
    simA.triggerEvent('meteor', 320, 220);

    for (let i = 0; i < 120; i += 1) {
      simA.step();
    }

    const json = stringifyBioForgeJson(simA.serialize('Crise sauvegardée'));
    const parsed = parseBioForgeJson(json);

    const simB = new Simulation();
    simB.loadState(parsed);

    for (let i = 0; i < 180; i += 1) {
      simA.step();
      simB.step();
    }

    simA.setObservatoryOpen(true);
    simB.setObservatoryOpen(true);
    const snapA = simA.getSnapshot(false, 1, 0);
    const snapB = simB.getSnapshot(false, 1, 0);

    expect(snapB.tick).toBe(snapA.tick);
    expect(snapB.climate.effectiveSeaLevel).toBeCloseTo(snapA.climate.effectiveSeaLevel, 10);
    expect(snapB.climate.tempDelta).toBeCloseTo(snapA.climate.tempDelta, 10);
    expect(Array.from(simB.terrain.elevation)).toEqual(Array.from(simA.terrain.elevation));
    expect(Array.from(snapB.creatureBuffer)).toEqual(Array.from(snapA.creatureBuffer));
    expect(snapB.observatoryData?.eventMarkers).toEqual(snapA.observatoryData?.eventMarkers);
  });

  it('affecte réellement la flore marine et les poissons lors de crises cumulées en mode Océan', () => {
    const calmSim = new Simulation({
      seed: 'marine-crisis-1',
      mapSize: 'small',
      lifeOrigin: 'ocean',
      initialCreatures: 40,
      autoReseed: false,
    });
    calmSim.setRandomEventsMode('off');

    const crisisSim = new Simulation({
      seed: 'marine-crisis-1',
      mapSize: 'small',
      lifeOrigin: 'ocean',
      initialCreatures: 40,
      autoReseed: false,
    });
    crisisSim.setRandomEventsMode('off');

    // Crises cumulées : glaciation + baisse des eaux + tsunami
    crisisSim.triggerEvent('ice_age');
    crisisSim.triggerEvent('ice_age');
    crisisSim.triggerEvent('sea_drop');
    crisisSim.triggerEvent('tsunami');

    for (let i = 0; i < 3600; i += 1) {
      calmSim.step();
      crisisSim.step();
    }

    expect(crisisSim.plantCount).toBeLessThan(calmSim.plantCount * 0.82);
    expect(crisisSim.creatureCount).toBeLessThan(calmSim.creatureCount);
  }, 25000);
});
