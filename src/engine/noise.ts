import { SeededRng } from './rng';

/**
 * Bruit de gradient 2D (Perlin amélioré) 100 % déterministe.
 * Permet de générer des formes naturelles organiques (côtes, montagnes, climats)
 * reproductibles à partir d'une graine RNG.
 */
const GRADIENTS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [Math.SQRT1_2, Math.SQRT1_2],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [Math.SQRT1_2, -Math.SQRT1_2],
  [-Math.SQRT1_2, -Math.SQRT1_2],
];

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + t * (b - a);
}

export class Noise2D {
  private perm: Uint8Array;

  constructor(rng: SeededRng) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i += 1) {
      p[i] = i;
    }
    // Mélange Fisher-Yates déterministe
    for (let i = 255; i > 0; i -= 1) {
      const j = Math.floor(rng.next() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }

    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i += 1) {
      this.perm[i] = p[i & 255];
    }
  }

  /** Retourne une valeur lisse dans approximativement [-1, 1]. */
  sample(x: number, y: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;

    const X = xi & 255;
    const Y = yi & 255;

    const u = fade(xf);
    const v = fade(yf);

    const aa = this.perm[this.perm[X] + Y] & 7;
    const ab = this.perm[this.perm[X] + Y + 1] & 7;
    const ba = this.perm[this.perm[X + 1] + Y] & 7;
    const bb = this.perm[this.perm[X + 1] + Y + 1] & 7;

    const gAA = GRADIENTS[aa];
    const gBA = GRADIENTS[ba];
    const gAB = GRADIENTS[ab];
    const gBB = GRADIENTS[bb];

    const x1 = lerp(gAA[0] * xf + gAA[1] * yf, gBA[0] * (xf - 1) + gBA[1] * yf, u);
    const x2 = lerp(gAB[0] * xf + gAB[1] * (yf - 1), gBB[0] * (xf - 1) + gBB[1] * (yf - 1), u);

    return lerp(x1, x2, v);
  }

  /**
   * Fractal Brownian Motion (fBm) : empile plusieurs couches de bruit
   * pour obtenir à la fois de grandes masses et de fins détails côtiers.
   * Retourne une valeur normalisée dans [0, 1].
   */
  fbm(x: number, y: number, octaves = 5, lacunarity = 2.0, persistence = 0.5): number {
    let value = 0;
    let amplitude = 1;
    let frequency = 1;
    let maxAmplitude = 0;

    for (let i = 0; i < octaves; i += 1) {
      value += this.sample(x * frequency, y * frequency) * amplitude;
      maxAmplitude += amplitude;
      amplitude *= persistence;
      frequency *= lacunarity;
    }

    // Ramène de [-1, 1] vers [0, 1]
    const normalized = value / maxAmplitude;
    return Math.min(1, Math.max(0, normalized * 0.5 + 0.5));
  }
}
