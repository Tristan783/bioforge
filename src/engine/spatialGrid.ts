export interface SpatialPosition {
  x: number;
  y: number;
  alive?: boolean;
}

export interface NearestResult {
  index: number;
  distSq: number;
}

/**
 * Grille spatiale uniforme pour accélérer la détection de proximité (plantes, proies, prédateurs).
 * Évite les comparaisons O(N²) en ne parcourant que les cellules autour d'un agent.
 */
export class SpatialGrid {
  public readonly cols: number;
  public readonly rows: number;
  public readonly cellSize: number;
  public readonly buckets: number[][];

  constructor(worldWidth: number, worldHeight: number, cellSize = 36) {
    this.cellSize = cellSize;
    this.cols = Math.max(1, Math.ceil(worldWidth / cellSize));
    this.rows = Math.max(1, Math.ceil(worldHeight / cellSize));
    const total = this.cols * this.rows;
    this.buckets = new Array<number[]>(total);
    for (let i = 0; i < total; i += 1) {
      this.buckets[i] = [];
    }
  }

  /** Vide tous les seaux sans réallouer les tableaux (zéro pression GC à ×50). */
  clear(): void {
    for (let i = 0; i < this.buckets.length; i += 1) {
      this.buckets[i].length = 0;
    }
  }

  /** Insère un index d'entité aux coordonnées monde (x, y). */
  insert(x: number, y: number, index: number): void {
    const col = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.cellSize)));
    const row = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.cellSize)));
    this.buckets[row * this.cols + col].push(index);
  }

  /**
   * Retourne l'entité vivante la plus proche dans un rayon maximal `maxRadius`.
   */
  findNearest(
    x: number,
    y: number,
    maxRadius: number,
    getPos: (index: number) => SpatialPosition,
  ): NearestResult | null {
    const minCol = Math.max(0, Math.floor((x - maxRadius) / this.cellSize));
    const maxCol = Math.min(this.cols - 1, Math.floor((x + maxRadius) / this.cellSize));
    const minRow = Math.max(0, Math.floor((y - maxRadius) / this.cellSize));
    const maxRow = Math.min(this.rows - 1, Math.floor((y + maxRadius) / this.cellSize));

    let bestIndex = -1;
    let bestDistSq = maxRadius * maxRadius;

    for (let row = minRow; row <= maxRow; row += 1) {
      const rowOffset = row * this.cols;
      for (let col = minCol; col <= maxCol; col += 1) {
        const bucket = this.buckets[rowOffset + col];
        for (let i = 0; i < bucket.length; i += 1) {
          const idx = bucket[i];
          const pos = getPos(idx);
          if (pos.alive === false) continue;

          const dx = pos.x - x;
          const dy = pos.y - y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestIndex = idx;
          }
        }
      }
    }

    return bestIndex >= 0 ? { index: bestIndex, distSq: bestDistSq } : null;
  }

  /**
   * Visite tous les index contenus dans les cellules intersectant le rayon `maxRadius`.
   * Permet des filtres personnalisés (cône de vision, espèce, proie/danger) sans allocation.
   */
  forEachInRadius(
    x: number,
    y: number,
    maxRadius: number,
    visitor: (index: number) => void,
  ): void {
    const minCol = Math.max(0, Math.floor((x - maxRadius) / this.cellSize));
    const maxCol = Math.min(this.cols - 1, Math.floor((x + maxRadius) / this.cellSize));
    const minRow = Math.max(0, Math.floor((y - maxRadius) / this.cellSize));
    const maxRow = Math.min(this.rows - 1, Math.floor((y + maxRadius) / this.cellSize));

    for (let row = minRow; row <= maxRow; row += 1) {
      const rowOffset = row * this.cols;
      for (let col = minCol; col <= maxCol; col += 1) {
        const bucket = this.buckets[rowOffset + col];
        for (let i = 0; i < bucket.length; i += 1) {
          visitor(bucket[i]);
        }
      }
    }
  }
}
