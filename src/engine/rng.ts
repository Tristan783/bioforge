/**
 * Générateur pseudo-aléatoire déterministe (xmur3 + Mulberry32).
 *
 * Règle d'or de BioForge : le moteur (`src/engine/`) n'utilise jamais `Math.random()`.
 * Ainsi, une même graine (`seed`) produit toujours exactement la même séquence.
 */
function hashSeed(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export class SeededRng {
  private state: number;
  public readonly seed: string;

  constructor(seed: string) {
    this.seed = seed;
    this.state = hashSeed(seed);
  }

  /** Retourne un flottant pseudo-aléatoire dans l'intervalle [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Retourne un flottant dans [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Retourne un entier dans [min, max] inclus. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  /** Expose l'état interne 32-bit pour la sérialisation déterministe. */
  getState(): number {
    return this.state >>> 0;
  }

  /** Restaure l'état interne 32-bit exact du générateur. */
  setState(state: number): void {
    this.state = state >>> 0;
  }
}
