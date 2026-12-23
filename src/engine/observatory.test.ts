import { describe, expect, it } from 'vitest';
import { CREATURE_STRIDE } from '../shared/types';
import { HistoryTracker } from './history';
import { Simulation } from './simulation';

describe('HistoryTracker (Step 5)', () => {
  it('enregistre et sous-échantillonne les points en restant borné sous maxPoints', () => {
    const tracker = new HistoryTracker(16, 10);

    for (let tick = 0; tick <= 600; tick += 10) {
      tracker.recordIfDue(tick, {
        tick,
        plants: 100,
        herbivores: 40,
        omnivores: 10,
        carnivores: 5,
        activeSpecies: 3,
        avgSize: 5,
        avgSpeed: 1,
        avgVision: 70,
        avgDiet: 0.2,
        avgAquatic: 0.25,
      });
    }

    const pts = tracker.getPoints();
    expect(pts.length).toBeLessThanOrEqual(16);
    expect(pts[0].tick).toBe(0);
    expect(pts[pts.length - 1].tick).toBeGreaterThan(400);
  });
});

describe('Observatoire & Inspection (Step 5)', () => {
  it('fournit les détails neuronaux complets pour une créature sélectionnée et null si inconnue', () => {
    const sim = new Simulation({ seed: 'inspect-seed', mapSize: 'small', initialCreatures: 20 });
    for (let i = 0; i < 10; i += 1) {
      sim.step();
    }

    const snap0 = sim.getSnapshot(false, 1, 0);
    expect(snap0.creatureCount).toBeGreaterThan(0);

    const firstId = snap0.creatureBuffer[8]; // index 8 = id dans CREATURE_STRIDE=13
    expect(snap0.creatureBuffer.length).toBe(snap0.creatureCount * CREATURE_STRIDE);

    sim.setSelectedCreature(firstId);
    const snapSelected = sim.getSnapshot(false, 1, 0);
    expect(snapSelected.selectedCreature).not.toBeNull();
    expect(snapSelected.selectedCreature?.id).toBe(firstId);
    expect(snapSelected.selectedCreature?.inputs).toHaveLength(28);
    expect(snapSelected.selectedCreature?.hidden).toHaveLength(14);
    expect(snapSelected.selectedCreature?.outputs).toHaveLength(9);
    expect(snapSelected.selectedCreature?.wIH).toHaveLength(392);
    expect(snapSelected.selectedCreature?.wHO).toHaveLength(126);

    sim.setSelectedCreature(999999);
    const snapUnknown = sim.getSnapshot(false, 1, 0);
    expect(snapUnknown.selectedCreature).toBeNull();
  });

  it('fournit l’historique et l’arbre des espèces quand l’Observatoire est ouvert, et omet les buffers en mode headless', () => {
    const sim = new Simulation({
      seed: 'obs-seed',
      mapSize: 'small',
      initialCreatures: 35,
      mutationRate: 0.4,
      mutationStrength: 0.45,
    });

    for (let i = 0; i < 360; i += 1) {
      sim.step();
    }

    sim.setObservatoryOpen(true);
    const headlessSnap = sim.getSnapshot(true, 'turbo', 1500, true, 0);

    expect(headlessSnap.headlessActive).toBe(true);
    expect(headlessSnap.creatureBuffer.length).toBe(0);
    expect(headlessSnap.plantBuffer.length).toBe(0);
    expect(headlessSnap.observatoryData).not.toBeNull();
    expect(headlessSnap.observatoryData!.history.length).toBeGreaterThanOrEqual(3);
    expect(headlessSnap.observatoryData!.species.length).toBeGreaterThanOrEqual(3);

    const ids = new Set(headlessSnap.observatoryData!.species.map((s) => s.id));
    for (const sp of headlessSnap.observatoryData!.species) {
      if (sp.parentId !== null) {
        expect(ids.has(sp.parentId)).toBe(true);
      }
    }
  });
});
