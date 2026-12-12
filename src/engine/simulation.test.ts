import { describe, expect, it } from 'vitest';
import { SeededRng } from './rng';
import { Simulation } from './simulation';

describe('SeededRng', () => {
  it('produit exactement la même séquence pour une même graine', () => {
    const rngA = new SeededRng('terran-42');
    const rngB = new SeededRng('terran-42');

    const seqA = Array.from({ length: 10 }, () => rngA.next());
    const seqB = Array.from({ length: 10 }, () => rngB.next());

    expect(seqA).toEqual(seqB);
  });

  it('produit des séquences différentes pour des graines différentes', () => {
    const rngA = new SeededRng('seed-a');
    const rngB = new SeededRng('seed-b');

    expect(rngA.next()).not.toEqual(rngB.next());
  });
});

describe('Simulation (Step 0)', () => {
  it('avance de manière déterministe et se réinitialise proprement', () => {
    const simA = new Simulation({ seed: 'alpha-1' });
    const simB = new Simulation({ seed: 'alpha-1' });

    for (let i = 0; i < 25; i += 1) {
      simA.step();
      simB.step();
    }

    const snapA = simA.getSnapshot(false, 1, 0);
    const snapB = simB.getSnapshot(false, 1, 0);

    expect(snapA.tick).toBe(25);
    expect(snapA).toEqual(snapB);

    simA.reset();
    expect(simA.tick).toBe(0);
  });
});
