import { describe, expect, it } from 'vitest';
import { BRAIN_HIDDEN, BRAIN_INPUTS, BRAIN_OUTPUTS, createStarterBrain, crossoverBrain } from './brain';
import { createInitialGenome, crossoverGenome } from './genome';
import { PheromoneGrid } from './pheromones';
import { SeededRng } from './rng';
import { Simulation } from './simulation';

describe('Phéromones & Reproduction sexuée (Step 9)', () => {
  it('dépose, diffuse, évapore et sérialise proprement les phéromones vertes et rouges', () => {
    const grid = new PheromoneGrid(400, 300);
    grid.deposit(100, 100, 0.8, 0.4);

    const initial = grid.sampleAt(100, 100);
    expect(initial.green).toBeCloseTo(0.8, 5);
    expect(initial.red).toBeCloseTo(0.4, 5);

    // Gradient droite-gauche quand on regarde vers le nord (cos=0, sin=-1 -> droite = est)
    grid.deposit(140, 200, 0.9, 0);
    const dir = grid.sampleDirection(120, 200, 0, -1, 20);
    expect(dir.greenGrad).toBeGreaterThan(0.5);

    for (let i = 0; i < 6; i += 1) {
      grid.update();
    }

    const after = grid.sampleAt(100, 100);
    expect(after.green).toBeLessThan(0.8);
    expect(after.green).toBeGreaterThan(0.2);

    // Vérifier la diffusion vers la cellule voisine
    const neighbor = grid.sampleAt(100, 120);
    expect(neighbor.green).toBeGreaterThan(0);

    // Sérialisation -> restauration exacte
    const serialized = grid.serialize();
    const restored = new PheromoneGrid(400, 300);
    restored.restore(serialized);
    expect(restored.packBuffer()).toEqual(grid.packBuffer());
  });

  it('croise deux génomes et cerveaux de manière 100 % déterministe', () => {
    const rngA = new SeededRng('cross-a');
    const rngB = new SeededRng('cross-b');
    const gA = createInitialGenome(18, rngA, 40, 0);
    const gB = createInitialGenome(12, rngB, 140, 1);
    const bA = createStarterBrain(gA.diet, rngA, 0.5, 'small');
    const bB = createStarterBrain(gB.diet, rngB, -0.5, 'bush');

    const childGA = crossoverGenome(gA, gB, 0.1, 0.15, new SeededRng('child-seed'));
    const childGB = crossoverGenome(gA, gB, 0.1, 0.15, new SeededRng('child-seed'));
    expect(childGA).toEqual(childGB);

    const childBA = crossoverBrain(bA, bB, 0.1, 0.15, new SeededRng('child-brain'));
    const childBB = crossoverBrain(bA, bB, 0.1, 0.15, new SeededRng('child-brain'));
    expect(childBA.wIH).toEqual(childBB.wIH);
    expect(childBA.wHO).toEqual(childBB.wHO);
    expect(childBA.wIH).toHaveLength(BRAIN_INPUTS * BRAIN_HIDDEN);
    expect(childBA.wHO).toHaveLength(BRAIN_HIDDEN * BRAIN_OUTPUTS);
  });

  it('produit des naissances sexuées et reste 100 % déterministe après serialize -> loadState', () => {
    const sim = new Simulation({
      seed: 'step9-crossover',
      mapSize: 'small',
      lifeOrigin: 'mixed',
      initialCreatures: 80,
      mutationRate: 0.25,
      mutationStrength: 0.3,
    });

    for (let i = 0; i < 900; i += 1) {
      sim.step();
    }

    const snapMid = sim.getSnapshot(false, 1, 0);
    expect(snapMid.sexualBirthCount).toBeGreaterThan(0);
    expect(snapMid.sexualBirthCount).toBeGreaterThan(snapMid.asexualBirthCount);
    expect(snapMid.pheromoneBuffer.length).toBe(snapMid.pheromoneCols * snapMid.pheromoneRows * 2);

    const saved = sim.serialize('Test Step 9');
    const simRestored = new Simulation();
    simRestored.loadState(saved);

    for (let i = 0; i < 200; i += 1) {
      sim.step();
      simRestored.step();
    }

    const snapA = sim.getSnapshot(false, 1, 0);
    const snapB = simRestored.getSnapshot(false, 1, 0);
    expect(snapB.tick).toBe(snapA.tick);
    expect(snapB.sexualBirthCount).toBe(snapA.sexualBirthCount);
    expect(snapB.asexualBirthCount).toBe(snapA.asexualBirthCount);
    expect(snapB.creatureBuffer).toEqual(snapA.creatureBuffer);
    expect(snapB.pheromoneBuffer).toEqual(snapA.pheromoneBuffer);
  }, 15000);

  it('maintient une reproduction très majoritairement sexuée (>= 80 %) sur carte moyenne (Mixte et Océan)', () => {
    for (const origin of ['mixed', 'ocean'] as const) {
      const sim = new Simulation({
        seed: `sex-ratio-${origin}`,
        mapSize: 'medium',
        lifeOrigin: origin,
        initialCreatures: 60,
      });
      sim.setRandomEventsMode('off');

      for (let i = 0; i < 2400; i += 1) {
        sim.step();
      }

      const snap = sim.getSnapshot(false, 1, 0);
      const total = snap.sexualBirthCount + snap.asexualBirthCount;
      const ratio = total > 0 ? snap.sexualBirthCount / total : 0;
      expect(total).toBeGreaterThan(10);
      expect(ratio).toBeGreaterThanOrEqual(0.8);
    }
  }, 20000);
});
