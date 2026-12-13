export const PHEROMONE_CELL_SIZE = 20;

export interface PheromoneSample {
  greenHere: number;
  greenGrad: number;
  redHere: number;
  redGrad: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp11(v: number): number {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

/**
 * Grille de phéromones basse résolution 100 % pure et déterministe.
 * Deux canaux indépendants :
 * - Vert : attraction / piste / ralliement / partenaire
 * - Rouge : alarme / danger / territoire
 */
export class PheromoneGrid {
  public cols: number;
  public rows: number;
  public readonly cellSize: number;
  private green: Float32Array;
  private red: Float32Array;
  private greenNext: Float32Array;
  private redNext: Float32Array;

  constructor(worldWidth: number, worldHeight: number, cellSize = PHEROMONE_CELL_SIZE) {
    this.cellSize = cellSize;
    this.cols = Math.max(4, Math.ceil(worldWidth / cellSize));
    this.rows = Math.max(4, Math.ceil(worldHeight / cellSize));
    const len = this.cols * this.rows;
    this.green = new Float32Array(len);
    this.red = new Float32Array(len);
    this.greenNext = new Float32Array(len);
    this.redNext = new Float32Array(len);
  }

  private indexAt(x: number, y: number): number {
    const col = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.cellSize)));
    const row = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.cellSize)));
    return row * this.cols + col;
  }

  /** Dépose une quantité de phéromone verte et/ou rouge à la position monde `(x, y)`. */
  deposit(x: number, y: number, greenAmount: number, redAmount: number): void {
    const idx = this.indexAt(x, y);
    if (greenAmount > 0) {
      this.green[idx] = Math.min(1, this.green[idx] + greenAmount);
    }
    if (redAmount > 0) {
      this.red[idx] = Math.min(1, this.red[idx] + redAmount);
    }
  }

  /** Lit l'intensité exacte à `(x, y)`. */
  sampleAt(x: number, y: number): { green: number; red: number } {
    const idx = this.indexAt(x, y);
    return {
      green: this.green[idx],
      red: this.red[idx],
    };
  }

  /** Échantillonne l'intensité locale et le gradient droite-gauche relatif à l'orientation `(cosA, sinA)`. */
  sampleDirection(
    x: number,
    y: number,
    cosA: number,
    sinA: number,
    probeDist: number,
  ): PheromoneSample {
    const hereIdx = this.indexAt(x, y);
    const rightX = x - sinA * probeDist;
    const rightY = y + cosA * probeDist;
    const leftX = x + sinA * probeDist;
    const leftY = y - cosA * probeDist;

    const rightIdx = this.indexAt(rightX, rightY);
    const leftIdx = this.indexAt(leftX, leftY);

    return {
      greenHere: this.green[hereIdx],
      greenGrad: clamp11((this.green[rightIdx] - this.green[leftIdx]) * 2.5),
      redHere: this.red[hereIdx],
      redGrad: clamp11((this.red[rightIdx] - this.red[leftIdx]) * 2.5),
    };
  }

  /** Diffuse légèrement vers les 4 voisins et évapore les traces (appelé périodiquement). */
  update(): void {
    const { cols, rows, green, red, greenNext, redNext } = this;
    const diffusion = 0.08;
    const decay = 0.962;

    for (let r = 0; r < rows; r += 1) {
      const rowOff = r * cols;
      const rUp = r > 0 ? r - 1 : r;
      const rDown = r < rows - 1 ? r + 1 : r;

      for (let c = 0; c < cols; c += 1) {
        const idx = rowOff + c;
        const cLeft = c > 0 ? c - 1 : c;
        const cRight = c < cols - 1 ? c + 1 : c;

        const gCenter = green[idx];
        const gNeighbors =
          (green[rUp * cols + c] +
            green[rDown * cols + c] +
            green[rowOff + cLeft] +
            green[rowOff + cRight]) *
          0.25;
        const gVal = (gCenter * (1 - diffusion) + gNeighbors * diffusion) * decay;
        greenNext[idx] = gVal < 0.002 ? 0 : clamp01(gVal);

        const rCenter = red[idx];
        const rNeighbors =
          (red[rUp * cols + c] +
            red[rDown * cols + c] +
            red[rowOff + cLeft] +
            red[rowOff + cRight]) *
          0.25;
        const rVal = (rCenter * (1 - diffusion) + rNeighbors * diffusion) * decay;
        redNext[idx] = rVal < 0.002 ? 0 : clamp01(rVal);
      }
    }

    this.green = greenNext;
    this.greenNext = green;
    this.red = redNext;
    this.redNext = red;
  }

  clear(): void {
    this.green.fill(0);
    this.red.fill(0);
    this.greenNext.fill(0);
    this.redNext.fill(0);
  }

  /** Empaquette la grille en octets [green0..255, red0..255, ...]. */
  packBuffer(): Uint8Array {
    const len = this.cols * this.rows;
    const out = new Uint8Array(len * 2);
    for (let i = 0; i < len; i += 1) {
      out[i * 2] = Math.min(255, Math.round(this.green[i] * 255));
      out[i * 2 + 1] = Math.min(255, Math.round(this.red[i] * 255));
    }
    return out;
  }

  serialize(): { cols: number; rows: number; cellSize: number; green: number[]; red: number[] } {
    return {
      cols: this.cols,
      rows: this.rows,
      cellSize: this.cellSize,
      green: Array.from(this.green),
      red: Array.from(this.red),
    };
  }

  restore(data: {
    cols: number;
    rows: number;
    cellSize: number;
    green: readonly number[];
    red: readonly number[];
  }): void {
    this.cols = Math.max(4, Math.floor(data.cols));
    this.rows = Math.max(4, Math.floor(data.rows));
    const len = this.cols * this.rows;
    this.green = new Float32Array(len);
    this.red = new Float32Array(len);
    this.greenNext = new Float32Array(len);
    this.redNext = new Float32Array(len);

    const gLen = Math.min(len, data.green.length);
    const rLen = Math.min(len, data.red.length);
    for (let i = 0; i < gLen; i += 1) {
      this.green[i] = Number.isFinite(data.green[i]) ? clamp01(data.green[i]) : 0;
    }
    for (let i = 0; i < rLen; i += 1) {
      this.red[i] = Number.isFinite(data.red[i]) ? clamp01(data.red[i]) : 0;
    }
  }
}
