import {
  BiomeId,
  TICKS_PER_YEAR,
  type ActiveClimateEvent,
  type ClimateEventType,
  type ClimateModifiers,
  type EventHistoryMarker,
  type MeteorCrater,
  type RandomEventsMode,
  type SerializedEventsState,
  type ShockwaveEffect,
  type TerrainData,
  type TriggerableEventType,
  type TsunamiOriginEdge,
} from '../shared/types';
import type { SeededRng } from './rng';

export const TIDE_PERIOD_TICKS = 1800;
export const TIDE_AMPLITUDE = 0.014;
export const TSUNAMI_DURATION_TICKS = 420;
export const IMPACT_WINTER_DURATION_TICKS = 4200; // ~0.58 an
export const METEOR_SHOCKWAVE_DURATION_TICKS = 120;

interface EventPreset {
  label: string;
  defaultDuration: number;
  peakTempDelta: number;
  peakHumidityDelta: number;
  peakSeaLevelDelta: number;
  color: string;
}

export const CLIMATE_EVENT_PRESETS: Record<ClimateEventType, EventPreset> = {
  ice_age: {
    label: 'Ère glaciaire',
    defaultDuration: TICKS_PER_YEAR * 2,
    peakTempDelta: -10,
    peakHumidityDelta: 0,
    peakSeaLevelDelta: -0.025,
    color: '#38bdf8',
  },
  drought: {
    label: 'Sécheresse',
    defaultDuration: TICKS_PER_YEAR * 2,
    peakTempDelta: 7,
    peakHumidityDelta: -0.24,
    peakSeaLevelDelta: -0.015,
    color: '#f59e0b',
  },
  sea_rise: {
    label: 'Montée des eaux',
    defaultDuration: TICKS_PER_YEAR * 2,
    peakTempDelta: 2,
    peakHumidityDelta: 0.12,
    peakSeaLevelDelta: 0.075,
    color: '#0ea5e9',
  },
  sea_drop: {
    label: 'Baisse des eaux',
    defaultDuration: TICKS_PER_YEAR * 2,
    peakTempDelta: -1,
    peakHumidityDelta: -0.08,
    peakSeaLevelDelta: -0.075,
    color: '#14b8a6',
  },
  impact_winter: {
    label: "Hiver d'impact",
    defaultDuration: IMPACT_WINTER_DURATION_TICKS,
    peakTempDelta: -6.5,
    peakHumidityDelta: -0.04,
    peakSeaLevelDelta: 0,
    color: '#94a3b8',
  },
  tsunami: {
    label: 'Tsunami',
    defaultDuration: TSUNAMI_DURATION_TICKS,
    peakTempDelta: 0,
    peakHumidityDelta: 0.04,
    peakSeaLevelDelta: 0.018,
    color: '#06b6d4',
  },
};

export interface MeteorTriggerOutcome {
  x: number;
  y: number;
  radius: number;
  depth: number;
  hitWater: boolean;
}

export interface TsunamiSample {
  strength: number;
  pushX: number;
  pushY: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Enveloppe douce d'intensité d'une crise sur `progress` ∈ [0, 1] :
 * - Crises standard : montée 0→0.20, plateau 0.20→0.75, retour 0.75→1.0
 * - Hiver d'impact : montée rapide 0→0.05, plateau 0.05→0.45, dissipation 0.45→1.0
 * - Tsunami : pic sur le passage de la vague (0→1)
 */
export function computeEventEnvelope(type: ClimateEventType, progress: number): number {
  const p = clamp(progress, 0, 1);
  if (type === 'impact_winter') {
    if (p < 0.05) return smoothstep01(p / 0.05);
    if (p < 0.45) return 1;
    return 1 - smoothstep01((p - 0.45) / 0.55);
  }
  if (type === 'tsunami') {
    return Math.sin(p * Math.PI);
  }
  if (p < 0.2) return smoothstep01(p / 0.2);
  if (p < 0.75) return 1;
  return 1 - smoothstep01((p - 0.75) / 0.25);
}

/** Calcule l'oscillation naturelle de marée (0 à tick 0 pour garder le démarrage déterministe). */
export function computeNaturalTideDelta(tick: number): number {
  if (tick <= 0) return 0;
  return Math.sin((tick / TIDE_PERIOD_TICKS) * Math.PI * 2) * TIDE_AMPLITUDE;
}

/** Évalue l'intensité et la direction d'un tsunami au point (x, y). */
export function sampleTsunamiAt(
  event: ActiveClimateEvent,
  x: number,
  y: number,
  worldWidth: number,
  worldHeight: number,
): TsunamiSample {
  if (event.type !== 'tsunami') {
    return { strength: 0, pushX: 0, pushY: 0 };
  }
  const p = clamp(event.progress, 0, 1);
  const edge = event.tsunamiEdge ?? 'west';

  if (edge === 'point') {
    const ox = event.tsunamiOriginX ?? worldWidth * 0.5;
    const oy = event.tsunamiOriginY ?? worldHeight * 0.5;
    const maxDist = Math.hypot(worldWidth, worldHeight) * 0.65;
    const frontRadius = p * maxDist;
    const bandHalf = Math.min(worldWidth, worldHeight) * 0.085;
    const dx = x - ox;
    const dy = y - oy;
    const dist = Math.hypot(dx, dy);
    const diff = Math.abs(dist - frontRadius);
    if (diff >= bandHalf || dist < 1e-4) {
      return { strength: 0, pushX: 0, pushY: 0 };
    }
    const localBand = 1 - diff / bandHalf;
    const fade = 1 - p * 0.55;
    return {
      strength: localBand * localBand * fade,
      pushX: dx / dist,
      pushY: dy / dist,
    };
  }

  let axisPos = 0;
  let axisSpan = 1;
  let pushX = 0;
  let pushY = 0;

  if (edge === 'west') {
    axisPos = x;
    axisSpan = worldWidth;
    pushX = 1;
  } else if (edge === 'east') {
    axisPos = worldWidth - x;
    axisSpan = worldWidth;
    pushX = -1;
  } else if (edge === 'north') {
    axisPos = y;
    axisSpan = worldHeight;
    pushY = 1;
  } else {
    axisPos = worldHeight - y;
    axisSpan = worldHeight;
    pushY = -1;
  }

  const frontPos = p * axisSpan * 1.05;
  const bandHalf = axisSpan * 0.08;
  const diff = Math.abs(axisPos - frontPos);
  if (diff >= bandHalf) {
    return { strength: 0, pushX: 0, pushY: 0 };
  }

  const localBand = 1 - diff / bandHalf;
  const fade = Math.sin(clamp(p, 0.05, 0.98) * Math.PI);
  return {
    strength: localBand * localBand * (0.35 + 0.65 * fade),
    pushX,
    pushY,
  };
}

/**
 * Système pur et déterministe gérant :
 * - les crises climatiques temporaires et cumulables (Ère glaciaire, Sécheresse, Montée/Baisse des eaux)
 * - la marée douce continue
 * - les catastrophes régionales (Météores + cratères + hiver d'impact, Tsunamis)
 * - le planificateur d'événements aléatoires (Désactivé / Rares / Fréquents)
 * - les marqueurs temporels pour l'Observatoire.
 */
export class EventSystem {
  private activeEvents: ActiveClimateEvent[] = [];
  private craters: MeteorCrater[] = [];
  private markers: EventHistoryMarker[] = [];
  private shockwaves: ShockwaveEffect[] = [];
  private randomEventsMode: RandomEventsMode = 'rare';
  private nextEventId = 1;
  private lastRandomEventTick = -TICKS_PER_YEAR * 10;

  get mode(): RandomEventsMode {
    return this.randomEventsMode;
  }

  get activeList(): readonly ActiveClimateEvent[] {
    return this.activeEvents;
  }

  get craterList(): readonly MeteorCrater[] {
    return this.craters;
  }

  get markerList(): readonly EventHistoryMarker[] {
    return this.markers;
  }

  get shockwaveList(): readonly ShockwaveEffect[] {
    return this.shockwaves;
  }

  setRandomEventsMode(mode: RandomEventsMode): void {
    this.randomEventsMode = mode;
  }

  reset(): void {
    this.activeEvents = [];
    this.craters = [];
    this.markers = [];
    this.shockwaves = [];
    this.nextEventId = 1;
    this.lastRandomEventTick = -TICKS_PER_YEAR * 10;
  }

  /** Termine proprement toutes les crises climatiques en cours (les cratères restent gravés). */
  clearActiveEvents(tick: number): void {
    for (let i = 0; i < this.activeEvents.length; i += 1) {
      const ev = this.activeEvents[i];
      const marker = this.markers.find((m) => m.id === ev.id);
      if (marker && marker.endTick > tick) {
        marker.endTick = tick;
      }
    }
    this.activeEvents = [];
    this.shockwaves = [];
  }

  triggerClimateEvent(
    type: ClimateEventType,
    tick: number,
    rng: SeededRng,
    options?: {
      durationTicks?: number;
      tsunamiEdge?: TsunamiOriginEdge;
      tsunamiOriginX?: number;
      tsunamiOriginY?: number;
    },
  ): ActiveClimateEvent {
    const preset = CLIMATE_EVENT_PRESETS[type];
    const durationTicks =
      options?.durationTicks ??
      (type === 'tsunami' || type === 'impact_winter'
        ? preset.defaultDuration
        : Math.round(TICKS_PER_YEAR * (1.8 + rng.next() * 1.0)));

    let tsunamiEdge = options?.tsunamiEdge;
    if (type === 'tsunami' && !tsunamiEdge) {
      const edges: TsunamiOriginEdge[] = ['west', 'east', 'north', 'south'];
      tsunamiEdge = edges[Math.floor(rng.next() * edges.length)];
    }

    const id = this.nextEventId++;
    const ev: ActiveClimateEvent = {
      id,
      type,
      label: preset.label,
      startTick: tick,
      durationTicks,
      peakTempDelta: preset.peakTempDelta,
      peakHumidityDelta: preset.peakHumidityDelta,
      peakSeaLevelDelta: preset.peakSeaLevelDelta,
      progress: 0,
      intensity: computeEventEnvelope(type, 0),
      ...(tsunamiEdge ? { tsunamiEdge } : {}),
      ...(options?.tsunamiOriginX !== undefined ? { tsunamiOriginX: options.tsunamiOriginX } : {}),
      ...(options?.tsunamiOriginY !== undefined ? { tsunamiOriginY: options.tsunamiOriginY } : {}),
    };

    this.activeEvents.push(ev);
    this.markers.push({
      id,
      type,
      label: preset.label,
      startTick: tick,
      endTick: tick + durationTicks,
      color: preset.color,
    });
    if (this.markers.length > 80) {
      this.markers.shift();
    }

    return ev;
  }

  triggerMeteor(
    tick: number,
    rng: SeededRng,
    terrain: TerrainData,
    targetX?: number,
    targetY?: number,
  ): MeteorTriggerOutcome {
    const worldW = terrain.cols * terrain.cellSize;
    const worldH = terrain.rows * terrain.cellSize;
    const padX = worldW * 0.12;
    const padY = worldH * 0.12;

    const x =
      targetX !== undefined && Number.isFinite(targetX)
        ? clamp(targetX, terrain.cellSize * 2, worldW - terrain.cellSize * 2)
        : padX + rng.next() * (worldW - padX * 2);
    const y =
      targetY !== undefined && Number.isFinite(targetY)
        ? clamp(targetY, terrain.cellSize * 2, worldH - terrain.cellSize * 2)
        : padY + rng.next() * (worldH - padY * 2);

    const radius = Math.min(worldW, worldH) * 0.12;
    const depth = 0.24;

    const col = Math.min(terrain.cols - 1, Math.max(0, Math.floor(x / terrain.cellSize)));
    const row = Math.min(terrain.rows - 1, Math.max(0, Math.floor(y / terrain.cellSize)));
    const biome = terrain.biomes[row * terrain.cols + col] as BiomeId;
    const hitWater = biome === BiomeId.DeepWater || biome === BiomeId.ShallowWater;

    this.craters.push({ x, y, radius, depth, tick });
    this.shockwaves.push({
      x,
      y,
      maxRadius: radius * 1.9,
      startTick: tick,
      durationTicks: METEOR_SHOCKWAVE_DURATION_TICKS,
    });

    const markerId = this.nextEventId++;
    this.markers.push({
      id: markerId,
      type: 'meteor',
      label: hitWater ? 'Météore marin' : 'Météore',
      startTick: tick,
      endTick: tick + IMPACT_WINTER_DURATION_TICKS,
      color: '#fb7185',
    });
    if (this.markers.length > 80) {
      this.markers.shift();
    }

    // Hiver d'impact bref (~0.75 an)
    this.triggerClimateEvent('impact_winter', tick, rng, {
      durationTicks: IMPACT_WINTER_DURATION_TICKS,
    });

    // Bonus : impact en mer -> tsunami radial depuis le point d'impact
    if (hitWater) {
      this.triggerClimateEvent('tsunami', tick, rng, {
        durationTicks: TSUNAMI_DURATION_TICKS,
        tsunamiEdge: 'point',
        tsunamiOriginX: x,
        tsunamiOriginY: y,
      });
    }

    return { x, y, radius, depth, hitWater };
  }

  triggerEvent(
    eventType: TriggerableEventType,
    tick: number,
    rng: SeededRng,
    terrain: TerrainData,
    x?: number,
    y?: number,
  ): MeteorTriggerOutcome | null {
    if (eventType === 'meteor') {
      return this.triggerMeteor(tick, rng, terrain, x, y);
    }
    this.triggerClimateEvent(eventType, tick, rng);
    return null;
  }

  /**
   * Met à jour la progression des événements actifs et déclenche éventuellement
   * une crise aléatoire déterministe selon `randomEventsMode`.
   */
  update(
    tick: number,
    rng: SeededRng,
    terrain: TerrainData,
  ): MeteorTriggerOutcome | null {
    // 1. Avancer les crises actives et retirer celles arrivées à terme
    let writeIdx = 0;
    for (let i = 0; i < this.activeEvents.length; i += 1) {
      const ev = this.activeEvents[i];
      const elapsed = tick - ev.startTick;
      if (elapsed >= ev.durationTicks) {
        continue;
      }
      const progress = clamp(elapsed / Math.max(1, ev.durationTicks), 0, 1);
      ev.progress = progress;
      ev.intensity = computeEventEnvelope(ev.type, progress);
      this.activeEvents[writeIdx++] = ev;
    }
    this.activeEvents.length = writeIdx;

    // 2. Expirer les ondes de choc terminées
    let swWrite = 0;
    for (let i = 0; i < this.shockwaves.length; i += 1) {
      const sw = this.shockwaves[i];
      if (tick - sw.startTick < sw.durationTicks) {
        this.shockwaves[swWrite++] = sw;
      }
    }
    this.shockwaves.length = swWrite;

    // 3. Planificateur aléatoire déterministe (protège l'An 1 et vérifie tous les 600 ticks)
    if (
      this.randomEventsMode === 'off' ||
      tick < TICKS_PER_YEAR ||
      tick % 600 !== 0
    ) {
      return null;
    }

    const minCooldown =
      this.randomEventsMode === 'frequent' ? TICKS_PER_YEAR * 2 : TICKS_PER_YEAR * 4;
    if (tick - this.lastRandomEventTick < minCooldown) {
      return null;
    }

    // ~1 crise tous les 10-15 ans en 'rare', ~5-7 ans en 'frequent'
    const probPerCheck = this.randomEventsMode === 'frequent' ? 0.02 : 0.0085;
    if (rng.next() >= probPerCheck) {
      return null;
    }

    this.lastRandomEventTick = tick;
    const roll = rng.next();
    let chosen: TriggerableEventType;
    if (roll < 0.24) chosen = 'ice_age';
    else if (roll < 0.48) chosen = 'drought';
    else if (roll < 0.64) chosen = 'sea_rise';
    else if (roll < 0.80) chosen = 'sea_drop';
    else if (roll < 0.91) chosen = 'tsunami';
    else chosen = 'meteor';

    return this.triggerEvent(chosen, tick, rng, terrain);
  }

  /** Agrège l'ensemble des modificateurs climatiques, marée comprise. */
  getModifiers(
    tick: number,
    baseSeaLevel: number,
    terrainRevision: number,
  ): ClimateModifiers {
    let tempDelta = 0;
    let humidityDelta = 0;
    let crisisSeaDelta = 0;

    for (let i = 0; i < this.activeEvents.length; i += 1) {
      const ev = this.activeEvents[i];
      tempDelta += ev.peakTempDelta * ev.intensity;
      humidityDelta += ev.peakHumidityDelta * ev.intensity;
      crisisSeaDelta += ev.peakSeaLevelDelta * ev.intensity;
    }

    tempDelta = clamp(tempDelta, -22, 18);
    humidityDelta = clamp(humidityDelta, -0.55, 0.3);

    const tideDelta = computeNaturalTideDelta(tick);
    const seaLevelDelta = crisisSeaDelta + tideDelta;
    const effectiveSeaLevel = clamp(baseSeaLevel + seaLevelDelta, 0.18, 0.72);

    // Pression végétale pendant sécheresse ou refroidissement sévère (conserve un plancher refuge)
    const droughtPenalty = humidityDelta < 0 ? Math.max(0.42, 1 + humidityDelta * 0.95) : 1;
    const coldPenalty = tempDelta < -3 ? Math.max(0.38, 1 + (tempDelta + 3) * 0.042) : 1;
    const plantGrowthMult = clamp(droughtPenalty * coldPenalty, 0.26, 1.15);

    return {
      tempDelta,
      humidityDelta,
      seaLevelDelta,
      tideDelta,
      effectiveSeaLevel,
      plantGrowthMult,
      terrainRevision,
      activeEvents: this.activeEvents.map((ev) => ({ ...ev })),
      shockwaves: this.shockwaves.map((sw) => ({ ...sw })),
    };
  }

  /** Évalue la force cumulée des tsunamis actifs en un point donné. */
  sampleActiveTsunamis(
    x: number,
    y: number,
    worldWidth: number,
    worldHeight: number,
  ): TsunamiSample {
    let bestStrength = 0;
    let pushX = 0;
    let pushY = 0;
    for (let i = 0; i < this.activeEvents.length; i += 1) {
      const ev = this.activeEvents[i];
      if (ev.type !== 'tsunami') continue;
      const sample = sampleTsunamiAt(ev, x, y, worldWidth, worldHeight);
      if (sample.strength > bestStrength) {
        bestStrength = sample.strength;
        pushX = sample.pushX;
        pushY = sample.pushY;
      }
    }
    return { strength: bestStrength, pushX, pushY };
  }

  hasActiveTsunami(): boolean {
    for (let i = 0; i < this.activeEvents.length; i += 1) {
      if (this.activeEvents[i].type === 'tsunami') return true;
    }
    return false;
  }

  serialize(): SerializedEventsState {
    return {
      nextEventId: this.nextEventId,
      lastRandomEventTick: this.lastRandomEventTick,
      randomEventsMode: this.randomEventsMode,
      activeEvents: this.activeEvents.map((ev) => ({ ...ev })),
      craters: this.craters.map((c) => ({ ...c })),
      markers: this.markers.map((m) => ({ ...m })),
      shockwaves: this.shockwaves.map((sw) => ({ ...sw })),
    };
  }

  restore(data: SerializedEventsState | undefined): void {
    if (!data) {
      this.reset();
      return;
    }
    this.nextEventId = data.nextEventId;
    this.lastRandomEventTick = data.lastRandomEventTick;
    this.randomEventsMode = data.randomEventsMode;
    this.activeEvents = data.activeEvents.map((ev) => ({ ...ev }));
    this.craters = data.craters.map((c) => ({ ...c }));
    this.markers = data.markers.map((m) => ({ ...m }));
    this.shockwaves = data.shockwaves.map((sw) => ({ ...sw }));
  }
}
