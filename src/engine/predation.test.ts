import { describe, expect, it } from 'vitest';
import { CREATURE_STRIDE, TICKS_PER_YEAR } from '../shared/types';
import { decodeConfigFromSearch, encodeConfigToQuery } from '../storage/shareUrl';
import { validateSerializedWorld } from '../storage/validation';
import { Simulation } from './simulation';

const yieldToLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('Refonte Prédation & Chaîne trophique (Step 11)', () => {
  it('maintient des herbivores et des prédateurs sur 8 ans (carte Moyenne) avec SEX % >= 80 %', async () => {
    const sim = new Simulation({
      seed: 'bioforge-alpha',
      mapSize: 'medium',
      lifeOrigin: 'mixed',
      initialFauna: 'complete',
      initialCreatures: 60,
    });
    sim.setRandomEventsMode('off');

    const totalTicks = TICKS_PER_YEAR * 8;
    let sumHerbivores = 0;
    let sumCarnivores = 0;
    for (let i = 0; i < totalTicks; i += 1) {
      sim.step();
      if (i % TICKS_PER_YEAR === TICKS_PER_YEAR - 1) {
        const sample = sim.getSnapshot(false, 1, 0);
        sumHerbivores += sample.dietCounts.herbivores;
        sumCarnivores += sample.dietCounts.carnivores;
      }
      if (i % 1800 === 0) await yieldToLoop();
    }

    const snap = sim.getSnapshot(false, 1, 0);
    const totalPredators = snap.dietCounts.omnivores + snap.dietCounts.carnivores;
    const totalBirths = snap.sexualBirthCount + snap.asexualBirthCount;
    const sexRatio = totalBirths > 0 ? snap.sexualBirthCount / totalBirths : 0;

    expect(snap.dietCounts.herbivores).toBeGreaterThan(0);
    expect(totalPredators).toBeGreaterThan(0);
    expect(snap.dietCounts.carnivores).toBeGreaterThan(0);
    expect(sumHerbivores).toBeGreaterThan(sumCarnivores);
    expect(totalBirths).toBeGreaterThan(50);
    expect(sexRatio).toBeGreaterThanOrEqual(0.8);
  }, 180000);

  it('fait émerger spontanément des omnivores/charognards et prédateurs depuis 100 % herbivores', async () => {
    const sim = new Simulation({
      seed: 'herbivores-only-emergence',
      mapSize: 'small',
      lifeOrigin: 'mixed',
      initialFauna: 'herbivores',
      initialCreatures: 70,
      mutationRate: 0.25,
      mutationStrength: 0.32,
    });
    sim.setRandomEventsMode('off');

    const initial = sim.getSnapshot(false, 1, 0);
    expect(initial.dietCounts.carnivores).toBe(0);
    expect(initial.dietCounts.omnivores).toBe(0);
    expect(initial.dietCounts.herbivores).toBe(initial.creatureCount);

    let sawOmnivore = false;
    let sawHunter = false;
    const totalTicks = TICKS_PER_YEAR * 5;
    for (let i = 0; i < totalTicks; i += 1) {
      sim.step();
      if (i % 1800 === 0) await yieldToLoop();
      if (i % 600 === 599) {
        const snap = sim.getSnapshot(false, 1, 0);
        if (snap.dietCounts.omnivores + snap.dietCounts.carnivores > 0) {
          sawOmnivore = true;
        }
        const buf = snap.creatureBuffer;
        for (let c = 0; c < snap.creatureCount; c += 1) {
          if (buf[c * CREATURE_STRIDE + 7] >= 0.36) {
            sawHunter = true;
            break;
          }
        }
        if (sawOmnivore && sawHunter && i >= TICKS_PER_YEAR) {
          break;
        }
      }
    }

    expect(sawOmnivore).toBe(true);
    expect(sawHunter).toBe(true);
  }, 90000);

  it('génère des biteEffects lors des combats et préserve le déterminisme après serialize -> loadState', () => {
    const sim = new Simulation({
      seed: 'predation-bite-det',
      mapSize: 'small',
      lifeOrigin: 'mixed',
      initialFauna: 'complete',
      initialCreatures: 80,
    });
    sim.setRandomEventsMode('off');

    let sawBiteEffect = false;
    for (let i = 0; i < 3600; i += 1) {
      sim.step();
      if (!sawBiteEffect && i % 10 === 0) {
        const snap = sim.getSnapshot(false, 1, 0);
        if (snap.biteEffects.length > 0) {
          sawBiteEffect = true;
          const ev = snap.biteEffects[0];
          expect(Number.isFinite(ev.x)).toBe(true);
          expect(Number.isFinite(ev.y)).toBe(true);
          expect(typeof ev.killed).toBe('boolean');
        }
      }
    }
    expect(sawBiteEffect).toBe(true);

    const saved = sim.serialize('Test Step 11');
    const restored = new Simulation();
    restored.loadState(saved);

    for (let i = 0; i < 200; i += 1) {
      sim.step();
      restored.step();
    }

    const snapA = sim.getSnapshot(false, 1, 0);
    const snapB = restored.getSnapshot(false, 1, 0);
    expect(snapB.tick).toBe(snapA.tick);
    expect(snapB.dietCounts).toEqual(snapA.dietCounts);
    expect(snapB.creatureBuffer).toEqual(snapA.creatureBuffer);
    expect(snapB.carcassBuffer).toEqual(snapA.carcassBuffer);
  }, 30000);

  it('encode/décode ?fauna=herbivores dans l’URL et reste rétrocompatible avec les sauvegardes v4', () => {
    const sim = new Simulation({
      seed: 'fauna-compat',
      mapSize: 'small',
      initialFauna: 'herbivores',
    });
    const snap = sim.getSnapshot(false, 1, 0);
    const query = encodeConfigToQuery(snap.config);
    expect(query).toContain('fauna=herbivores');

    const decoded = decodeConfigFromSearch(`?${query}`);
    expect(decoded?.initialFauna).toBe('herbivores');

    const saved = sim.serialize('Retro V4');
    const legacyRaw = JSON.parse(JSON.stringify(saved)) as {
      config: Record<string, unknown>;
    };
    delete legacyRaw.config.initialFauna;

    const validated = validateSerializedWorld(legacyRaw);
    expect(validated.config.initialFauna).toBe('complete');
  });
});
