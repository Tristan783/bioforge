import { describe, expect, it } from 'vitest';
import {
  BRAIN_HIDDEN,
  BRAIN_INPUTS,
  BRAIN_OUTPUTS,
  BrainInput,
  BrainOutput,
  createStarterBrain,
  evaluateBrain,
  mutateBrain,
} from './brain';
import { SeededRng } from './rng';
import { Simulation } from './simulation';

describe('NeuralBrain (Step 4)', () => {
  it('utilise une topologie 22 -> 12 -> 6, produit des sorties bornées et suit les instincts initiaux', () => {
    expect(BRAIN_INPUTS).toBe(22);
    expect(BRAIN_HIDDEN).toBe(12);
    expect(BRAIN_OUTPUTS).toBe(6);

    const rng = new SeededRng('brain-instinct');
    const brain = createStarterBrain(0.1, rng);
    const inputs = new Float32Array(BRAIN_INPUTS);
    const hidden = new Float32Array(BRAIN_HIDDEN);
    const outputs = new Float32Array(BRAIN_OUTPUTS);

    // Plante proche à droite
    inputs[BrainInput.PlantProx] = 0.85;
    inputs[BrainInput.PlantAngle] = 0.5;
    inputs[BrainInput.Energy] = 0.5;

    evaluateBrain(brain, inputs, hidden, outputs);

    expect(outputs[BrainOutput.Turn]).toBeGreaterThan(0); // tourne à droite vers la plante
    expect(outputs[BrainOutput.Thrust]).toBeGreaterThanOrEqual(0);
    expect(outputs[BrainOutput.Thrust]).toBeLessThanOrEqual(1);
    expect(outputs[BrainOutput.Bite]).toBeGreaterThan(0); // prêt à manger
  });

  it('oriente une créature thermophile vers la direction la plus chaude (gradient thermique)', () => {
    const brain = createStarterBrain(0.1, new SeededRng('thermo-seed'), 1.0);
    const hidden = new Float32Array(BRAIN_HIDDEN);
    const outWarmRight = new Float32Array(BRAIN_OUTPUTS);
    const outWarmLeft = new Float32Array(BRAIN_OUTPUTS);

    const inputsRight = new Float32Array(BRAIN_INPUTS);
    inputsRight[BrainInput.TempGradRight] = 0.8;
    evaluateBrain(brain, inputsRight, hidden, outWarmRight);

    const inputsLeft = new Float32Array(BRAIN_INPUTS);
    inputsLeft[BrainInput.TempGradRight] = -0.8;
    evaluateBrain(brain, inputsLeft, hidden, outWarmLeft);

    expect(outWarmRight[BrainOutput.Turn]).toBeGreaterThan(outWarmLeft[BrainOutput.Turn]);
  });

  it('est 100 % déterministe lors de la mutation de cerveau', () => {
    const base = createStarterBrain(0.2, new SeededRng('parent-seed'));
    const mutA = mutateBrain(base, 0.3, 0.25, new SeededRng('mut-seed'));
    const mutB = mutateBrain(base, 0.3, 0.25, new SeededRng('mut-seed'));

    expect(mutA.wIH).toEqual(mutB.wIH);
    expect(mutA.wHO).toEqual(mutB.wHO);
    expect(mutA.bH).toEqual(mutB.bH);
    expect(mutA.bO).toEqual(mutB.bO);
  });
});

describe('Évolution & Spéciation dans Simulation (Step 4)', () => {
  it('produit des générations et de nouvelles espèces de manière déterministe', () => {
    const config = {
      seed: 'galapagos-evo',
      mapSize: 'small' as const,
      initialCreatures: 45,
      mutationRate: 0.42,
      mutationStrength: 0.48,
    };

    const simA = new Simulation(config);
    const simB = new Simulation(config);

    for (let i = 0; i < 1200; i += 1) {
      simA.step();
      simB.step();
    }

    const snapA = simA.getSnapshot(false, 1, 0);
    const snapB = simB.getSnapshot(false, 1, 0);

    expect(snapA.creatureBuffer).toEqual(snapB.creatureBuffer);
    expect(snapA.activeSpeciesCount).toBe(snapB.activeSpeciesCount);
    expect(snapA.totalSpeciesCount).toBe(snapB.totalSpeciesCount);
    expect(snapA.maxGeneration).toBeGreaterThanOrEqual(2);
    expect(snapA.totalSpeciesCount).toBeGreaterThan(3);
  }, 15000);

  it('fait coexister plusieurs espèces et émerger des carnivores avec des herbivores', () => {
    const sim = new Simulation({
      seed: 'bioforge-alpha',
      mapSize: 'small',
      initialCreatures: 60,
      mutationRate: 0.18,
      mutationStrength: 0.25,
    });

    for (let i = 0; i < 2500; i += 1) {
      sim.step();
    }

    const snap = sim.getSnapshot(false, 1, 0);
    expect(snap.activeSpeciesCount).toBeGreaterThanOrEqual(2);
    expect(snap.dietCounts.carnivores).toBeGreaterThan(0);
    expect(snap.dietCounts.herbivores).toBeGreaterThan(snap.dietCounts.carnivores);
  }, 15000);
});
