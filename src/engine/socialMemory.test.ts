import { describe, expect, it } from 'vitest';
import { CREATURE_STRIDE, SAVE_FORMAT_VERSION } from '../shared/types';
import {
  BRAIN_HIDDEN,
  BRAIN_INPUTS,
  BRAIN_MEMORY_SIZE,
  BRAIN_OUTPUTS,
  BrainInput,
  BrainOutput,
  updateMemoryState,
} from './brain';
import { computeHerdDefenseMult, computePackAttackMult } from './creatures';
import { Simulation } from './simulation';

describe('Cerveau v2 : Mémoire récurrente & Vie sociale (Step 12)', () => {
  it('intègre la mémoire récurrente sur 3 échelles de temps (courte > moyenne > longue)', () => {
    const memory = new Float32Array(BRAIN_MEMORY_SIZE);
    const outputs = new Float32Array(BRAIN_OUTPUTS);

    // Stimulus constant +1 pendant 30 ticks (~0,5 s)
    outputs[BrainOutput.MemShortWrite] = 1;
    outputs[BrainOutput.MemMidWrite] = 1;
    outputs[BrainOutput.MemLongWrite] = 1;
    for (let t = 0; t < 30; t += 1) {
      updateMemoryState(memory, outputs);
    }

    expect(memory[2]).toBeGreaterThan(0);
    expect(memory[2]).toBeLessThan(memory[1]);
    expect(memory[1]).toBeLessThan(memory[0]);
    expect(memory[0]).toBeLessThanOrEqual(1);

    // Retour du stimulus à 0 : la mémoire courte redescend plus vite que la moyenne et la longue
    const beforeShort = memory[0];
    const beforeMid = memory[1];
    const beforeLong = memory[2];
    outputs[BrainOutput.MemShortWrite] = 0;
    outputs[BrainOutput.MemMidWrite] = 0;
    outputs[BrainOutput.MemLongWrite] = 0;
    for (let t = 0; t < 25; t += 1) {
      updateMemoryState(memory, outputs);
    }

    const dropShort = (beforeShort - memory[0]) / beforeShort;
    const dropMid = (beforeMid - memory[1]) / beforeMid;
    const dropLong = (beforeLong - memory[2]) / beforeLong;
    expect(dropShort).toBeGreaterThan(dropMid);
    expect(dropMid).toBeGreaterThan(dropLong);
  });

  it('applique les bonus doux de défense en troupeau (~−25 %) et chasse en meute (~+25 %)', () => {
    expect(computeHerdDefenseMult(0)).toBe(1);
    expect(computeHerdDefenseMult(1)).toBeCloseTo(0.92, 5);
    expect(computeHerdDefenseMult(4)).toBeCloseTo(0.75, 5); // plafonné à -25 %

    expect(computePackAttackMult(0)).toBe(1);
    expect(computePackAttackMult(1)).toBeCloseTo(1.125, 5);
    expect(computePackAttackMult(3)).toBeCloseTo(1.25, 5); // plafonné à +25 %
  });

  it('alimente les capteurs sociaux, les 3 mémoires, speciesId (stride 13) et reste déterministe en v5', () => {
    const sim = new Simulation({
      seed: 'step12-social-memory',
      mapSize: 'small',
      lifeOrigin: 'mixed',
      initialCreatures: 80,
    });
    sim.setRandomEventsMode('off');

    for (let i = 0; i < 400; i += 1) {
      sim.step();
    }

    const snapMid = sim.getSnapshot(false, 1, 0);
    expect(snapMid.creatureBuffer.length).toBe(snapMid.creatureCount * CREATURE_STRIDE);
    expect(CREATURE_STRIDE).toBe(13);

    let sawKinSensor = false;
    let sawSpeciesId = false;
    for (let i = 0; i < snapMid.creatureCount; i += 1) {
      const spId = snapMid.creatureBuffer[i * CREATURE_STRIDE + 12];
      if (spId > 0) sawSpeciesId = true;
      if (i < 12) {
        const id = snapMid.creatureBuffer[i * CREATURE_STRIDE + 8];
        sim.setSelectedCreature(id);
        const detail = sim.getSnapshot(false, 1, 0).selectedCreature;
        if (detail) {
          expect(detail.inputs).toHaveLength(BRAIN_INPUTS);
          expect(detail.hidden).toHaveLength(BRAIN_HIDDEN);
          expect(detail.outputs).toHaveLength(BRAIN_OUTPUTS);
          expect(detail.memory).toHaveLength(BRAIN_MEMORY_SIZE);
          for (const m of detail.memory) {
            expect(Number.isFinite(m)).toBe(true);
            expect(m).toBeGreaterThanOrEqual(-1);
            expect(m).toBeLessThanOrEqual(1);
          }
          if (detail.nearbyKinCount > 0 || detail.inputs[BrainInput.KinProx] > 0) {
            sawKinSensor = true;
          }
        }
      }
    }
    expect(sawSpeciesId).toBe(true);
    expect(sawKinSensor).toBe(true);

    // Déterminisme strict après sérialisation v5 -> restauration
    const saved = sim.serialize('Test Step 12');
    expect(saved.formatVersion).toBe(SAVE_FORMAT_VERSION);
    expect(saved.formatVersion).toBe(5);

    const restored = new Simulation();
    restored.loadState(saved);

    for (let i = 0; i < 200; i += 1) {
      sim.step();
      restored.step();
    }

    const snapA = sim.getSnapshot(false, 1, 0);
    const snapB = restored.getSnapshot(false, 1, 0);
    expect(snapB.tick).toBe(snapA.tick);
    expect(snapB.creatureBuffer).toEqual(snapA.creatureBuffer);
    expect(snapB.dietCounts).toEqual(snapA.dietCounts);
    expect(snapB.pheromoneBuffer).toEqual(snapA.pheromoneBuffer);
  }, 30000);
});
