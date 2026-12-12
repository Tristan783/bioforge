import type { HistoryPoint } from '../shared/types';

/**
 * Suivi temporel pur des populations et de la dérive génétique.
 * Sous-échantillonne automatiquement quand l'expérience dure très longtemps
 * afin de conserver un historique complet (du tick 0 au présent) en <= 320 points.
 */
export class HistoryTracker {
  private points: HistoryPoint[] = [];
  private sampleInterval = 120;
  private readonly maxPoints: number;

  constructor(maxPoints = 320, initialInterval = 120) {
    this.maxPoints = maxPoints;
    this.sampleInterval = initialInterval;
  }

  get length(): number {
    return this.points.length;
  }

  get interval(): number {
    return this.sampleInterval;
  }

  reset(initialInterval = 120): void {
    this.points.length = 0;
    this.sampleInterval = initialInterval;
  }

  recordIfDue(tick: number, point: HistoryPoint, force = false): void {
    if (!force && tick % this.sampleInterval !== 0) {
      return;
    }

    // Éviter les doublons sur le même tick
    if (this.points.length > 0 && this.points[this.points.length - 1].tick === tick) {
      this.points[this.points.length - 1] = point;
      return;
    }

    this.points.push(point);

    if (this.points.length > this.maxPoints) {
      let writeIdx = 0;
      for (let i = 0; i < this.points.length; i += 2) {
        this.points[writeIdx++] = this.points[i];
      }
      this.points.length = writeIdx;
      this.sampleInterval *= 2;
    }
  }

  getPoints(): HistoryPoint[] {
    return this.points.slice();
  }

  serialize(): { sampleInterval: number; points: HistoryPoint[] } {
    return {
      sampleInterval: this.sampleInterval,
      points: this.points.map((p) => ({ ...p })),
    };
  }

  restore(data: { sampleInterval: number; points: HistoryPoint[] }): void {
    this.sampleInterval = Math.max(1, data.sampleInterval);
    this.points = data.points.map((p) => ({ ...p }));
  }
}
