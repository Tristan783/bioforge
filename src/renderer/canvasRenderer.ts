import {
  CARCASS_STRIDE,
  CREATURE_STRIDE,
  PLANT_STRIDE,
  type BiomeId,
  type HoveredCellInfo,
  type ObservationOverlays,
  type SimulationSnapshot,
  type TerrainData,
  type TerrainViewMode,
} from '../shared/types';
import { Camera2D } from './camera';
import { buildTerrainCacheCanvas } from './terrainLayer';

export interface RendererCallbacks {
  onZoomChange?: (zoom: number) => void;
  onHoverCell?: (cell: HoveredCellInfo | null) => void;
  onSelectCreature?: (creatureId: number | null) => void;
  onBreakFollow?: () => void;
  onMeteorTargetClick?: (worldX: number, worldY: number) => void;
}

const SEASON_CACHE_BUCKETS = 48;
const MAX_TRAIL_POINTS = 14;
const TRAIL_SAMPLE_TICKS = 6;

/**
 * Moteur de rendu Canvas 2D natif (indépendant de React).
 * Step 5 : sélection au clic, suivi caméra automatique, cônes de vision,
 * traces de déplacement, jauges d'énergie et gel propre pendant le mode Turbo.
 */
export class CanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private camera: Camera2D;
  private callbacks: RendererCallbacks;

  private snapshot: SimulationSnapshot | null = null;
  private renderSnapshot: SimulationSnapshot | null = null;
  private terrain: TerrainData | null = null;
  private terrainCache: HTMLCanvasElement | null = null;
  private viewMode: TerrainViewMode = 'biome';
  private lastSeasonBucket = -1;
  private lastSeasonIntensity = -1;
  private lastClimateTempBucket = 0;
  private lastClimateHumBucket = 0;
  private lastImpactWinter = false;

  private selectedCreatureId: number | null = null;
  private followSelected = false;
  private meteorTargetMode = false;
  private hoverWorldPos: { x: number; y: number } | null = null;
  private overlays: ObservationOverlays = {
    vision: 'selected',
    trails: false,
    energyBars: false,
    pheromones: false,
    socialLinks: false,
  };
  private pheromoneCanvas: HTMLCanvasElement | null = null;
  private pheromoneImageData: ImageData | null = null;

  // Historique court des positions par ID de créature pour le calque Traces
  private trails = new Map<number, { hue: number; pts: number[] }>();
  private lastTrailTick = -1;

  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private lastWorldW = 0;
  private lastWorldH = 0;

  // État du glisser-déposer (pan) vs clic simple
  private isDragging = false;
  private pointerMoved = false;
  private downClientX = 0;
  private downClientY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastClientX: number | null = null;
  private lastClientY: number | null = null;

  constructor(canvas: HTMLCanvasElement, callbacks: RendererCallbacks = {}) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Impossible de créer un contexte Canvas 2D.');
    }

    this.canvas = canvas;
    this.ctx = ctx;
    this.camera = new Camera2D();
    this.callbacks = callbacks;

    this.handleResize();
    this.attachEvents();
  }

  setOverlays(overlays: ObservationOverlays): void {
    this.overlays = overlays;
    if (!overlays.trails) {
      this.trails.clear();
      this.lastTrailTick = -1;
    }
  }

  setSelection(creatureId: number | null, follow: boolean): void {
    this.selectedCreatureId = creatureId;
    this.followSelected = follow;
  }

  setMeteorTargetMode(active: boolean): void {
    this.meteorTargetMode = active;
    if (!this.isDragging) {
      this.canvas.style.cursor = active ? 'crosshair' : 'grab';
    }
  }

  setSnapshot(snapshot: SimulationSnapshot): void {
    this.snapshot = snapshot;

    if (
      (snapshot.worldWidth !== this.lastWorldW || snapshot.worldHeight !== this.lastWorldH) &&
      this.viewportWidth > 0 &&
      this.viewportHeight > 0
    ) {
      this.lastWorldW = snapshot.worldWidth;
      this.lastWorldH = snapshot.worldHeight;
      this.recenter();
    }

    // Pendant le mode Turbo / +1 An, on conserve le dernier snapshot complet pour garder l'image nette
    if (!snapshot.headlessActive) {
      this.renderSnapshot = snapshot;

      if (snapshot.tick < this.lastTrailTick) {
        this.trails.clear();
        this.lastTrailTick = -1;
      }

      if (this.overlays.trails) {
        this.recordTrails(snapshot);
      }

      if (this.terrain && (this.viewMode === 'biome' || this.viewMode === 'temperature')) {
        const bucket = Math.floor(snapshot.season.yearProgress * SEASON_CACHE_BUCKETS);
        const intensity = snapshot.config.seasonIntensity;
        const tempBucket = Math.round(snapshot.climate.tempDelta);
        const humBucket = Math.round(snapshot.climate.humidityDelta * 20);
        const impactWinter = snapshot.climate.activeEvents.some(
          (ev) => ev.type === 'impact_winter',
        );
        if (
          bucket !== this.lastSeasonBucket ||
          intensity !== this.lastSeasonIntensity ||
          tempBucket !== this.lastClimateTempBucket ||
          humBucket !== this.lastClimateHumBucket ||
          impactWinter !== this.lastImpactWinter
        ) {
          this.lastSeasonBucket = bucket;
          this.lastSeasonIntensity = intensity;
          this.lastClimateTempBucket = tempBucket;
          this.lastClimateHumBucket = humBucket;
          this.lastImpactWinter = impactWinter;
          this.terrainCache = buildTerrainCacheCanvas(
            this.terrain,
            this.viewMode,
            snapshot.season,
            intensity,
            {
              tempDelta: snapshot.climate.tempDelta,
              humidityDelta: snapshot.climate.humidityDelta,
              hasImpactWinter: impactWinter,
            },
          );
        }
      }
    }

    if (!this.isDragging && this.lastClientX !== null && this.lastClientY !== null) {
      this.emitHoverAt(this.lastClientX, this.lastClientY);
    }
  }

  private recordTrails(snapshot: SimulationSnapshot): void {
    if (snapshot.tick < this.lastTrailTick) {
      this.trails.clear();
      this.lastTrailTick = -1;
    }
    if (this.lastTrailTick >= 0 && snapshot.tick - this.lastTrailTick < TRAIL_SAMPLE_TICKS) {
      return;
    }
    this.lastTrailTick = snapshot.tick;

    const buf = snapshot.creatureBuffer;
    const count = snapshot.creatureCount;
    for (let i = 0; i < count; i += 1) {
      const base = i * CREATURE_STRIDE;
      const x = buf[base];
      const y = buf[base + 1];
      const hue = Math.round(buf[base + 5]);
      const id = buf[base + 8];

      let entry = this.trails.get(id);
      if (!entry) {
        entry = { hue, pts: [x, y] };
        this.trails.set(id, entry);
      } else {
        entry.hue = hue;
        entry.pts.push(x, y);
        if (entry.pts.length > MAX_TRAIL_POINTS * 2) {
          entry.pts.splice(0, 2);
        }
      }
    }

    // Nettoyage périodique des créatures disparues
    if (this.trails.size > count + 50) {
      const aliveIds = new Set<number>();
      for (let i = 0; i < count; i += 1) {
        aliveIds.add(buf[i * CREATURE_STRIDE + 8]);
      }
      for (const id of this.trails.keys()) {
        if (!aliveIds.has(id)) {
          this.trails.delete(id);
        }
      }
    }
  }

  setTerrain(terrain: TerrainData): void {
    const dimsChanged =
      !this.terrain || this.terrain.cols !== terrain.cols || this.terrain.rows !== terrain.rows;
    this.terrain = terrain;
    if (dimsChanged) {
      this.trails.clear();
      this.lastTrailTick = -1;
    }
    this.rebuildTerrainCache();

    const worldW = terrain.cols * terrain.cellSize;
    const worldH = terrain.rows * terrain.cellSize;
    if (
      (worldW !== this.lastWorldW || worldH !== this.lastWorldH) &&
      this.viewportWidth > 0 &&
      this.viewportHeight > 0
    ) {
      this.lastWorldW = worldW;
      this.lastWorldH = worldH;
      this.recenter();
    }
  }

  setViewMode(mode: TerrainViewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.rebuildTerrainCache();
  }

  private rebuildTerrainCache(): void {
    if (!this.terrain) return;
    const season = this.snapshot?.season;
    const intensity = this.snapshot?.config.seasonIntensity ?? 0.65;
    const climate = this.snapshot?.climate;
    const impactWinter = climate
      ? climate.activeEvents.some((ev) => ev.type === 'impact_winter')
      : false;
    this.lastSeasonBucket = season
      ? Math.floor(season.yearProgress * SEASON_CACHE_BUCKETS)
      : -1;
    this.lastSeasonIntensity = intensity;
    this.lastClimateTempBucket = climate ? Math.round(climate.tempDelta) : 0;
    this.lastClimateHumBucket = climate ? Math.round(climate.humidityDelta * 20) : 0;
    this.lastImpactWinter = impactWinter;
    this.terrainCache = buildTerrainCacheCanvas(
      this.terrain,
      this.viewMode,
      season,
      intensity,
      climate
        ? {
            tempDelta: climate.tempDelta,
            humidityDelta: climate.humidityDelta,
            hasImpactWinter: impactWinter,
          }
        : undefined,
    );
  }

  recenter(): void {
    const worldW = this.terrain
      ? this.terrain.cols * this.terrain.cellSize
      : (this.snapshot?.worldWidth ?? 1440);
    const worldH = this.terrain
      ? this.terrain.rows * this.terrain.cellSize
      : (this.snapshot?.worldHeight ?? 900);
    this.camera.fitWorld(worldW, worldH, this.viewportWidth, this.viewportHeight);
    this.callbacks.onZoomChange?.(this.camera.zoom);
  }

  /** Réinitialise l'état visuel (traces, sélection et caméra) lors d'un chargement de monde. */
  resetVisualState(): void {
    this.trails.clear();
    this.lastTrailTick = -1;
    this.selectedCreatureId = null;
    this.followSelected = false;
    this.recenter();
  }

  /** Génère une miniature légère de la carte (terrain + créatures) pour les sauvegardes IndexedDB. */
  captureThumbnail(maxWidth = 220): string | undefined {
    try {
      if (!this.terrainCache) return undefined;
      const srcW = this.terrainCache.width;
      const srcH = this.terrainCache.height;
      if (srcW <= 0 || srcH <= 0) return undefined;

      const scale = Math.min(1, maxWidth / srcW);
      const width = Math.max(40, Math.round(srcW * scale));
      const height = Math.max(25, Math.round(srcH * scale));

      const offscreen = document.createElement('canvas');
      offscreen.width = width;
      offscreen.height = height;
      const ctx = offscreen.getContext('2d');
      if (!ctx) return undefined;

      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.terrainCache, 0, 0, width, height);

      const snap = this.renderSnapshot;
      if (snap && snap.creatureCount > 0 && snap.creatureBuffer.length > 0 && snap.worldWidth > 0) {
        const sx = width / snap.worldWidth;
        const sy = height / snap.worldHeight;
        const buf = snap.creatureBuffer;
        for (let i = 0; i < snap.creatureCount; i += 1) {
          const base = i * CREATURE_STRIDE;
          const x = buf[base] * sx;
          const y = buf[base + 1] * sy;
          const hue = Math.round(buf[base + 5]);
          ctx.fillStyle = `hsl(${hue} 85% 64%)`;
          ctx.fillRect(x - 1, y - 1, 2.2, 2.2);
        }
      }

      return offscreen.toDataURL('image/jpeg', 0.72);
    } catch {
      return undefined;
    }
  }

  start(): void {
    if (this.rafId !== null) return;
    const loop = () => {
      this.draw();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.detachEvents();
  }

  private draw(): void {
    const ctx = this.ctx;
    const w = this.viewportWidth;
    const h = this.viewportHeight;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dpr = window.devicePixelRatio || 1;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, w, h);

    const worldWidth = this.terrain
      ? this.terrain.cols * this.terrain.cellSize
      : (this.snapshot?.worldWidth ?? 0);
    const worldHeight = this.terrain
      ? this.terrain.rows * this.terrain.cellSize
      : (this.snapshot?.worldHeight ?? 0);

    if (worldWidth <= 0 || worldHeight <= 0) return;

    const snap = this.renderSnapshot;

    // Suivi caméra automatique sur la créature sélectionnée
    let selectedPos: { x: number; y: number; size: number } | null = null;
    if (snap && this.selectedCreatureId !== null) {
      const buf = snap.creatureBuffer;
      for (let i = 0; i < snap.creatureCount; i += 1) {
        const base = i * CREATURE_STRIDE;
        if (buf[base + 8] === this.selectedCreatureId) {
          selectedPos = { x: buf[base], y: buf[base + 1], size: buf[base + 3] };
          break;
        }
      }
      if (selectedPos && this.followSelected && !this.isDragging) {
        this.camera.x += (selectedPos.x - this.camera.x) * 0.25;
        this.camera.y += (selectedPos.y - this.camera.y) * 0.25;
      }
    }

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    // 1. Carte pré-rendue en pixels nets
    if (this.terrainCache) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.terrainCache, 0, 0, worldWidth, worldHeight);
    } else {
      ctx.fillStyle = '#0f1722';
      ctx.fillRect(0, 0, worldWidth, worldHeight);
    }

    // 2. Plantes, phéromones, carcasses, calques et créatures (vue Biomes)
    if (this.viewMode === 'biome' && snap) {
      if (this.overlays.pheromones && snap.pheromoneBuffer.length > 0) {
        this.drawPheromones(ctx, snap, worldWidth, worldHeight);
      }
      if (snap.plantCount > 0) {
        this.drawPlants(ctx, snap);
      }
      if (snap.carcassCount > 0) {
        this.drawCarcasses(ctx, snap);
      }
      if (this.overlays.trails && this.trails.size > 0) {
        this.drawTrails(ctx);
      }
      if (this.overlays.vision !== 'off' && snap.creatureCount > 0) {
        this.drawVisionCones(ctx, snap);
      }
      if (this.overlays.socialLinks && snap.creatureCount > 1) {
        this.drawSocialLinks(ctx, snap);
      }
      if (snap.creatureCount > 0) {
        this.drawCreatures(ctx, snap);
      }
      if (snap.biteEffects.length > 0) {
        this.drawBiteEffects(ctx, snap);
      }
      if (this.overlays.energyBars && snap.creatureCount > 0) {
        this.drawEnergyBars(ctx, snap);
      }
      if (selectedPos) {
        this.drawSelectionHalo(ctx, selectedPos.x, selectedPos.y, selectedPos.size);
      }
    }

    if (snap && snap.climate.activeEvents.length > 0) {
      this.drawTsunamiWaves(ctx, snap, worldWidth, worldHeight);
    }

    if (snap && snap.climate.shockwaves.length > 0) {
      this.drawShockwaves(ctx, snap);
    }

    if (this.meteorTargetMode && this.hoverWorldPos) {
      this.drawMeteorTargetReticle(ctx, worldWidth, worldHeight);
    }

    // Cadre fin autour du terrarium
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1.5 / this.camera.zoom;
    ctx.strokeRect(0, 0, worldWidth, worldHeight);

    ctx.restore();
  }

  private drawTsunamiWaves(
    ctx: CanvasRenderingContext2D,
    snapshot: SimulationSnapshot,
    worldWidth: number,
    worldHeight: number,
  ): void {
    for (const ev of snapshot.climate.activeEvents) {
      if (ev.type !== 'tsunami') continue;
      const p = Math.min(1, Math.max(0, ev.progress));
      const fade = Math.sin(Math.min(0.98, Math.max(0.05, p)) * Math.PI);
      const alpha = 0.22 + 0.42 * fade;
      const edge = ev.tsunamiEdge ?? 'west';

      if (edge === 'point') {
        const ox = ev.tsunamiOriginX ?? worldWidth * 0.5;
        const oy = ev.tsunamiOriginY ?? worldHeight * 0.5;
        const maxDist = Math.hypot(worldWidth, worldHeight) * 0.65;
        const radius = p * maxDist;
        const band = Math.min(worldWidth, worldHeight) * 0.08;

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, worldWidth, worldHeight);
        ctx.clip();

        ctx.beginPath();
        ctx.arc(ox, oy, Math.max(2, radius), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(34, 211, 238, ${alpha * 0.55})`;
        ctx.lineWidth = band * 1.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(ox, oy, Math.max(2, radius), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(224, 242, 254, ${alpha * 0.9})`;
        ctx.lineWidth = Math.max(2.5, 4 / this.camera.zoom);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const isHoriz = edge === 'west' || edge === 'east';
      const span = isHoriz ? worldWidth : worldHeight;
      const band = span * 0.11;
      const pos = p * span * 1.05;

      ctx.save();
      if (edge === 'west') {
        const grad = ctx.createLinearGradient(pos - band, 0, pos + band * 0.35, 0);
        grad.addColorStop(0, 'rgba(14, 165, 233, 0)');
        grad.addColorStop(0.65, `rgba(34, 211, 238, ${alpha * 0.48})`);
        grad.addColorStop(0.92, `rgba(224, 242, 254, ${alpha * 0.85})`);
        grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(Math.max(0, pos - band), 0, band * 1.35, worldHeight);
      } else if (edge === 'east') {
        const frontX = worldWidth - pos;
        const grad = ctx.createLinearGradient(frontX + band, 0, frontX - band * 0.35, 0);
        grad.addColorStop(0, 'rgba(14, 165, 233, 0)');
        grad.addColorStop(0.65, `rgba(34, 211, 238, ${alpha * 0.48})`);
        grad.addColorStop(0.92, `rgba(224, 242, 254, ${alpha * 0.85})`);
        grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(Math.max(0, frontX - band * 0.35), 0, band * 1.35, worldHeight);
      } else if (edge === 'north') {
        const grad = ctx.createLinearGradient(0, pos - band, 0, pos + band * 0.35);
        grad.addColorStop(0, 'rgba(14, 165, 233, 0)');
        grad.addColorStop(0.65, `rgba(34, 211, 238, ${alpha * 0.48})`);
        grad.addColorStop(0.92, `rgba(224, 242, 254, ${alpha * 0.85})`);
        grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, Math.max(0, pos - band), worldWidth, band * 1.35);
      } else {
        const frontY = worldHeight - pos;
        const grad = ctx.createLinearGradient(0, frontY + band, 0, frontY - band * 0.35);
        grad.addColorStop(0, 'rgba(14, 165, 233, 0)');
        grad.addColorStop(0.65, `rgba(34, 211, 238, ${alpha * 0.48})`);
        grad.addColorStop(0.92, `rgba(224, 242, 254, ${alpha * 0.85})`);
        grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, Math.max(0, frontY - band * 0.35), worldWidth, band * 1.35);
      }
      ctx.restore();
    }
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot): void {
    for (const sw of snapshot.climate.shockwaves) {
      const elapsed = snapshot.tick - sw.startTick;
      if (elapsed < 0 || elapsed >= sw.durationTicks) continue;
      const t = elapsed / sw.durationTicks;
      const easeOut = 1 - (1 - t) * (1 - t);
      const r = sw.maxRadius * (0.12 + 0.88 * easeOut);
      const alpha = (1 - t) * 0.9;

      if (t < 0.35) {
        const flashAlpha = (1 - t / 0.35) * 0.55;
        const flashR = sw.maxRadius * 0.48 * (1 - t * 0.5);
        const grad = ctx.createRadialGradient(sw.x, sw.y, 0, sw.x, sw.y, flashR);
        grad.addColorStop(0, `rgba(255, 247, 224, ${flashAlpha})`);
        grad.addColorStop(0.45, `rgba(251, 146, 60, ${flashAlpha * 0.7})`);
        grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, flashR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(sw.x, sw.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(251, 146, 60, ${alpha})`;
      ctx.lineWidth = Math.max(2, 5 / this.camera.zoom) * (1 - t * 0.6);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(sw.x, sw.y, r * 0.72, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(254, 240, 138, ${alpha * 0.75})`;
      ctx.lineWidth = Math.max(1.2, 2.4 / this.camera.zoom);
      ctx.stroke();
    }
  }

  private drawMeteorTargetReticle(
    ctx: CanvasRenderingContext2D,
    worldWidth: number,
    worldHeight: number,
  ): void {
    if (!this.hoverWorldPos) return;
    const x = Math.min(worldWidth, Math.max(0, this.hoverWorldPos.x));
    const y = Math.min(worldHeight, Math.max(0, this.hoverWorldPos.y));
    const radius = Math.min(worldWidth, worldHeight) * 0.12;

    ctx.save();
    ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.setLineDash([6 / this.camera.zoom, 4 / this.camera.zoom]);
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.9)';
    ctx.lineWidth = 1.6 / this.camera.zoom;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    const cross = Math.max(8, radius * 0.22);
    ctx.beginPath();
    ctx.moveTo(x - cross, y);
    ctx.lineTo(x + cross, y);
    ctx.moveTo(x, y - cross);
    ctx.lineTo(x, y + cross);
    ctx.stroke();
    ctx.restore();
  }

  private drawPlants(ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot): void {
    const buf = snapshot.plantBuffer;
    const count = snapshot.plantCount;
    const isAutumn = snapshot.season.season === 'autumn';
    const isWinter = snapshot.season.season === 'winter';
    const showShadows = this.camera.zoom >= 0.85;
    const showCores = this.camera.zoom >= 0.65;

    const fillColors = isWinter
      ? ['#6f9f6c', '#3d695b', '#738d58', '#0f766e', '#0891b2']
      : isAutumn
        ? ['#9eb84c', '#c98838', '#869952', '#14b8a6', '#06b6d4']
        : ['#5cd16b', '#1f8a4c', '#7ea858', '#2dd4bf', '#22d3ee'];
    const berryColor = isWinter ? '#93c5fd' : isAutumn ? '#f59e0b' : '#f472b6';

    for (let i = 0; i < count; i += 1) {
      const base = i * PLANT_STRIDE;
      const x = buf[base];
      const y = buf[base + 1];
      const energy = buf[base + 2];
      const kind = buf[base + 3] | 0;

      const radius =
        kind === 1
          ? 1.75 + energy * 2.4
          : kind === 4
            ? 1.15 + energy * 1.65
            : kind === 3
              ? 1.35 + energy * 1.9
              : kind === 2
                ? 1.3 + energy * 1.8
                : 1.2 + energy * 1.7;

      if (showShadows) {
        ctx.fillStyle = kind >= 3 ? 'rgba(6, 24, 38, 0.32)' : 'rgba(10, 20, 14, 0.28)';
        ctx.beginPath();
        ctx.arc(x + 0.7, y + 0.8, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = kind === 1 && energy < 0.28 ? '#3e4c44' : (fillColors[kind] ?? fillColors[0]);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();

      if (showCores && kind === 1 && energy > 0.52) {
        ctx.fillStyle = berryColor;
        ctx.beginPath();
        ctx.arc(x + radius * 0.25, y - radius * 0.22, radius * 0.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (showCores && kind >= 3 && energy > 0.58) {
        ctx.fillStyle = kind === 4 ? '#a5f3fc' : '#99f6e4';
        ctx.beginPath();
        ctx.arc(x - radius * 0.15, y - radius * 0.15, radius * 0.34, 0, Math.PI * 2);
        ctx.fill();
      } else if (showCores && kind !== 1 && energy > 0.72) {
        const coreColor = isAutumn ? '#f6d57a' : '#bef264';
        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.arc(x - radius * 0.2, y - radius * 0.2, radius * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawCarcasses(ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot): void {
    const buf = snapshot.carcassBuffer;
    const count = snapshot.carcassCount;

    for (let i = 0; i < count; i += 1) {
      const base = i * CARCASS_STRIDE;
      const x = buf[base];
      const y = buf[base + 1];
      const ratio = buf[base + 2];

      const alpha = 0.22 + ratio * 0.65;
      const radius = 2.1 + ratio * 1.5;

      ctx.fillStyle = `rgba(156, 78, 72, ${alpha})`;
      ctx.beginPath();
      ctx.ellipse(x, y, radius * 1.2, radius * 0.85, (i * 0.9) % Math.PI, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(226, 198, 178, ${alpha * 0.7})`;
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawTrails(ctx: CanvasRenderingContext2D): void {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(0.8, 1.4 / Math.sqrt(this.camera.zoom));

    for (const entry of this.trails.values()) {
      const pts = entry.pts;
      if (pts.length < 4) continue;
      ctx.strokeStyle = `hsla(${entry.hue}, 75%, 62%, 0.34)`;
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) {
        ctx.lineTo(pts[i], pts[i + 1]);
      }
      ctx.stroke();
    }
  }

  private drawPheromones(
    ctx: CanvasRenderingContext2D,
    snapshot: SimulationSnapshot,
    worldWidth: number,
    worldHeight: number,
  ): void {
    const cols = snapshot.pheromoneCols;
    const rows = snapshot.pheromoneRows;
    const buf = snapshot.pheromoneBuffer;
    if (cols <= 0 || rows <= 0 || buf.length < cols * rows * 2) return;

    if (
      !this.pheromoneCanvas ||
      this.pheromoneCanvas.width !== cols ||
      this.pheromoneCanvas.height !== rows
    ) {
      this.pheromoneCanvas = document.createElement('canvas');
      this.pheromoneCanvas.width = cols;
      this.pheromoneCanvas.height = rows;
      this.pheromoneImageData = null;
    }

    const pCtx = this.pheromoneCanvas.getContext('2d');
    if (!pCtx) return;

    if (!this.pheromoneImageData) {
      this.pheromoneImageData = pCtx.createImageData(cols, rows);
    }

    const pixels = this.pheromoneImageData.data;
    const total = cols * rows;
    for (let i = 0; i < total; i += 1) {
      const g = buf[i * 2];
      const r = buf[i * 2 + 1];
      const pIdx = i * 4;
      if (g === 0 && r === 0) {
        pixels[pIdx] = 0;
        pixels[pIdx + 1] = 0;
        pixels[pIdx + 2] = 0;
        pixels[pIdx + 3] = 0;
      } else {
        pixels[pIdx] = Math.min(255, Math.round(r * 0.98 + g * 0.2));
        pixels[pIdx + 1] = Math.min(255, Math.round(g * 0.85 + r * 0.44));
        pixels[pIdx + 2] = Math.min(255, Math.round(g * 0.6 + r * 0.52));
        pixels[pIdx + 3] = Math.min(185, Math.max(g, r));
      }
    }

    pCtx.putImageData(this.pheromoneImageData, 0, 0);
    const prevSmoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.pheromoneCanvas, 0, 0, worldWidth, worldHeight);
    ctx.imageSmoothingEnabled = prevSmoothing;
  }

  private drawVisionCones(ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot): void {
    const buf = snapshot.creatureBuffer;
    const count = snapshot.creatureCount;
    const onlySelected = this.overlays.vision === 'selected';

    for (let i = 0; i < count; i += 1) {
      const base = i * CREATURE_STRIDE;
      const id = buf[base + 8];
      const isSelected = id === this.selectedCreatureId;
      if (onlySelected && !isSelected) continue;

      const x = buf[base];
      const y = buf[base + 1];
      const angle = buf[base + 2];
      const hue = Math.round(buf[base + 5]);
      const visionRange = buf[base + 9];
      const visionFov = buf[base + 10];
      const halfFov = visionFov * 0.5;

      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, visionRange, angle - halfFov, angle + halfFov);
      ctx.closePath();

      ctx.fillStyle = isSelected
        ? `hsla(${hue}, 82%, 66%, 0.16)`
        : `hsla(${hue}, 72%, 62%, 0.055)`;
      ctx.fill();

      ctx.strokeStyle = isSelected
        ? `hsla(${hue}, 86%, 72%, 0.45)`
        : `hsla(${hue}, 72%, 65%, 0.14)`;
      ctx.lineWidth = (isSelected ? 1.2 : 0.7) / this.camera.zoom;
      ctx.stroke();
    }
  }

  private drawSocialLinks(ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot): void {
    const buf = snapshot.creatureBuffer;
    const count = snapshot.creatureCount;
    const maxDist = 68;
    const maxDistSq = maxDist * maxDist;
    const invZoom = 1 / this.camera.zoom;

    ctx.save();
    ctx.lineWidth = Math.max(0.8, 1.15 * invZoom);
    ctx.lineCap = 'round';

    for (let i = 0; i < count; i += 1) {
      const bi = i * CREATURE_STRIDE;
      const xi = buf[bi];
      const yi = buf[bi + 1];
      const hue = Math.round(buf[bi + 5]);
      const spI = buf[bi + 12];
      let drawn = 0;

      for (let j = i + 1; j < count; j += 1) {
        const bj = j * CREATURE_STRIDE;
        if (buf[bj + 12] !== spI) continue;
        const dx = buf[bj] - xi;
        const dy = buf[bj + 1] - yi;
        const d2 = dx * dx + dy * dy;
        if (d2 > maxDistSq) continue;

        const t = 1 - Math.sqrt(d2) / maxDist;
        const alpha = 0.16 + t * 0.42;
        ctx.strokeStyle = `hsla(${hue}, 80%, 70%, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(xi, yi);
        ctx.lineTo(buf[bj], buf[bj + 1]);
        ctx.stroke();

        drawn += 1;
        if (drawn >= 4) break;
      }
    }

    ctx.restore();
  }

  private drawCreatures(ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot): void {
    const buf = snapshot.creatureBuffer;
    const count = snapshot.creatureCount;
    const zoom = this.camera.zoom;
    const showDetails = zoom >= 0.7;

    for (let i = 0; i < count; i += 1) {
      const base = i * CREATURE_STRIDE;
      const x = buf[base];
      const y = buf[base + 1];
      const angle = buf[base + 2];
      const size = buf[base + 3];
      const energyRatio = buf[base + 4];
      const hue = Math.round(buf[base + 5]);
      const swimPhase = buf[base + 6];
      const diet = buf[base + 7];
      const aquatic = buf[base + 11] ?? 0;

      const wag = Math.sin(swimPhase) * size * (0.42 + aquatic * 0.24);
      const dietSlim = 1 - diet * 0.2;
      const aquaSlim = 1 - aquatic * 0.16;
      const widthScale = (0.62 + Math.min(0.24, energyRatio * 0.22)) * dietSlim * aquaSlim;
      const rx = size * (1.12 + diet * 0.14 + aquatic * 0.22);
      const ry = size * widthScale;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);

      // Ombre douce au sol / fond marin (masquée en dézoom fort)
      if (showDetails) {
        ctx.fillStyle = 'rgba(6, 10, 16, 0.34)';
        ctx.beginPath();
        ctx.ellipse(0.6, 1.1, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Nageoires pectorales latérales pour les nageurs & amphibiens
      if (aquatic >= 0.3) {
        const finSpan = ry * (0.75 + aquatic * 0.75);
        const finLen = rx * (0.38 + aquatic * 0.22);
        ctx.fillStyle = `hsl(${hue}, 66%, 44%)`;
        ctx.strokeStyle = `hsl(${hue}, 74%, 26%)`;
        ctx.lineWidth = 0.65;

        ctx.beginPath();
        ctx.moveTo(rx * 0.22, -ry * 0.75);
        ctx.quadraticCurveTo(-rx * 0.05, -ry - finSpan, -finLen, -ry * 0.95);
        ctx.lineTo(-rx * 0.22, -ry * 0.62);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(rx * 0.22, ry * 0.75);
        ctx.quadraticCurveTo(-rx * 0.05, ry + finSpan, -finLen, ry * 0.95);
        ctx.lineTo(-rx * 0.22, ry * 0.62);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Mandibules / crocs à l'avant pour les omnivores et carnivores
      if (diet >= 0.38) {
        const mandibleScale = (diet - 0.35) / 0.65;
        const mLen = size * (0.32 + mandibleScale * 0.48);
        const mSpread = ry * (0.48 - mandibleScale * 0.12);

        ctx.fillStyle = diet > 0.65 ? '#f1f5f9' : '#cbd5e1';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.65;

        ctx.beginPath();
        ctx.moveTo(rx * 0.78, -mSpread * 0.7);
        ctx.lineTo(rx + mLen, -mSpread * 0.22);
        ctx.lineTo(rx * 0.88, -mSpread * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(rx * 0.78, mSpread * 0.7);
        ctx.lineTo(rx + mLen, mSpread * 0.22);
        ctx.lineTo(rx * 0.88, mSpread * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Queue / nageoire caudale ondulante (fourchue pour les espèces aquatiques)
      if (aquatic >= 0.48) {
        const tailBaseX = -rx * 0.86;
        const tailTipX = -rx * (1.75 + aquatic * 0.25);
        const forkSpread = ry * (0.55 + aquatic * 0.45);
        ctx.fillStyle = `hsl(${hue}, 64%, 46%)`;
        ctx.strokeStyle = `hsl(${hue}, 74%, 26%)`;
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(tailBaseX, -ry * 0.22);
        ctx.lineTo(tailTipX, wag - forkSpread);
        ctx.lineTo(-rx * 1.38, wag);
        ctx.lineTo(tailTipX, wag + forkSpread);
        ctx.lineTo(tailBaseX, ry * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.strokeStyle = `hsl(${hue}, 62%, 44%)`;
        ctx.lineWidth = Math.max(1.2, size * 0.26);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-rx * 0.8, 0);
        ctx.quadraticCurveTo(-rx * 1.35, wag * 0.6, -rx * 1.75, wag);
        ctx.stroke();
      }

      // Corps en goutte / ovale organique
      ctx.fillStyle = `hsl(${hue}, 70%, 54%)`;
      ctx.strokeStyle = `hsl(${hue}, 76%, 28%)`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.bezierCurveTo(rx * 0.55, -ry * 1.15, -rx * 0.65, -ry * 0.95, -rx, 0);
      ctx.bezierCurveTo(-rx * 0.65, ry * 0.95, rx * 0.55, ry * 1.15, rx, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Deux yeux orientés vers l'avant
      const eyeX = rx * 0.42;
      const eyeY = ry * 0.44;
      const eyeR = Math.max(0.95, size * 0.21);

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(eyeX, -eyeY, eyeR, 0, Math.PI * 2);
      ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
      ctx.fill();

      const pupilR = eyeR * 0.54;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(eyeX + eyeR * 0.28, -eyeY, pupilR, 0, Math.PI * 2);
      ctx.arc(eyeX + eyeR * 0.28, eyeY, pupilR, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawBiteEffects(ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot): void {
    const duration = 18;
    const invZoom = 1 / this.camera.zoom;

    ctx.save();
    for (let i = 0; i < snapshot.biteEffects.length; i += 1) {
      const ev = snapshot.biteEffects[i];
      const age = snapshot.tick - ev.tick;
      if (age < 0 || age > duration) continue;

      const t = age / duration;
      const alpha = (1 - t) * (ev.killed ? 0.9 : 0.72);
      const radius = 4 + t * (ev.killed ? 15 : 10);

      ctx.strokeStyle = ev.killed
        ? `rgba(244, 63, 94, ${alpha})`
        : `rgba(251, 113, 133, ${alpha})`;
      ctx.lineWidth = (ev.killed ? 2.1 : 1.5) * invZoom * (1 - t * 0.45);
      ctx.beginPath();
      ctx.arc(ev.x, ev.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      if (t < 0.45) {
        const sparkAlpha = (1 - t / 0.45) * (ev.killed ? 0.95 : 0.75);
        const r = (ev.killed ? 6.5 : 4.5) * (0.7 + t);
        ctx.strokeStyle = `rgba(254, 205, 211, ${sparkAlpha})`;
        ctx.lineWidth = (ev.killed ? 1.8 : 1.2) * invZoom;
        ctx.beginPath();
        ctx.moveTo(ev.x - r, ev.y - r);
        ctx.lineTo(ev.x + r, ev.y + r);
        ctx.moveTo(ev.x + r, ev.y - r);
        ctx.lineTo(ev.x - r, ev.y + r);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawEnergyBars(ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot): void {
    const buf = snapshot.creatureBuffer;
    const count = snapshot.creatureCount;

    for (let i = 0; i < count; i += 1) {
      const base = i * CREATURE_STRIDE;
      const x = buf[base];
      const y = buf[base + 1];
      const size = buf[base + 3];
      const ratio = buf[base + 4];

      const barW = size * 2.4;
      const barH = 1.9;
      const bx = x - barW / 2;
      const by = y - size * 1.55 - 2;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(bx - 0.4, by - 0.4, barW + 0.8, barH + 0.8);

      ctx.fillStyle = ratio > 0.55 ? '#34d399' : ratio > 0.28 ? '#fbbf24' : '#fb7185';
      ctx.fillRect(bx, by, barW * ratio, barH);
    }
  }

  private drawSelectionHalo(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
  ): void {
    const pulse = (Math.sin(performance.now() * 0.007) + 1) * 0.5;
    const r = size * 1.85 + pulse * 2.5;

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
    ctx.lineWidth = 1.6 / this.camera.zoom;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, r + 3 / this.camera.zoom, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
    ctx.lineWidth = 1.1 / this.camera.zoom;
    ctx.stroke();
  }

  private pickCreatureAt(clientX: number, clientY: number): number | null {
    const snap = this.renderSnapshot;
    if (!snap || snap.creatureCount === 0) return null;

    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const world = this.camera.screenToWorld(sx, sy, this.viewportWidth, this.viewportHeight);

    const buf = snap.creatureBuffer;
    let bestId: number | null = null;
    let bestDistSq = Infinity;

    for (let i = 0; i < snap.creatureCount; i += 1) {
      const base = i * CREATURE_STRIDE;
      const cx = buf[base];
      const cy = buf[base + 1];
      const size = buf[base + 3];
      const hitRadius = Math.max(10, size * 2.2 + 6 / this.camera.zoom);

      const dx = cx - world.x;
      const dy = cy - world.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= hitRadius * hitRadius && d2 < bestDistSq) {
        bestDistSq = d2;
        bestId = buf[base + 8];
      }
    }

    return bestId;
  }

  private emitHoverAt(clientX: number, clientY: number): void {
    if (!this.terrain) return;

    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const world = this.camera.screenToWorld(sx, sy, this.viewportWidth, this.viewportHeight);

    const col = Math.floor(world.x / this.terrain.cellSize);
    const row = Math.floor(world.y / this.terrain.cellSize);

    if (col < 0 || col >= this.terrain.cols || row < 0 || row >= this.terrain.rows) {
      this.hoverWorldPos = null;
      this.callbacks.onHoverCell?.(null);
      return;
    }

    this.hoverWorldPos = world;
    if (!this.callbacks.onHoverCell) return;

    const idx = row * this.terrain.cols + col;
    const tempOffset = this.snapshot?.season.temperatureOffset ?? 0;
    this.callbacks.onHoverCell({
      col,
      row,
      biome: this.terrain.biomes[idx] as BiomeId,
      elevation: this.terrain.elevation[idx],
      temperature: this.terrain.temperature[idx] + tempOffset,
      humidity: this.terrain.humidity[idx],
    });
  }

  private handleResize = (): void => {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    const dpr = window.devicePixelRatio || 1;

    this.viewportWidth = width;
    this.viewportHeight = height;

    this.canvas.width = Math.max(1, Math.floor(width * dpr));
    this.canvas.height = Math.max(1, Math.floor(height * dpr));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    if (this.lastWorldW === 0 && (this.terrain || this.snapshot)) {
      this.recenter();
    }
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.isDragging = true;
    this.pointerMoved = false;
    this.downClientX = event.clientX;
    this.downClientY = event.clientY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.style.cursor = 'grabbing';
  };

  private handlePointerMove = (event: PointerEvent): void => {
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;

    if (this.isDragging) {
      const totalMoved = Math.hypot(
        event.clientX - this.downClientX,
        event.clientY - this.downClientY,
      );
      if (totalMoved > 5) {
        this.pointerMoved = true;
        if (this.followSelected) {
          this.followSelected = false;
          this.callbacks.onBreakFollow?.();
        }
      }
      const dx = event.clientX - this.lastPointerX;
      const dy = event.clientY - this.lastPointerY;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      this.camera.panByScreenDelta(dx, dy);
    } else {
      this.emitHoverAt(event.clientX, event.clientY);
    }
  };

  private handlePointerLeave = (): void => {
    this.lastClientX = null;
    this.lastClientY = null;
    this.hoverWorldPos = null;
    if (!this.isDragging) {
      this.callbacks.onHoverCell?.(null);
    }
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (!this.isDragging) return;
    this.isDragging = false;
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
    this.canvas.style.cursor = this.meteorTargetMode ? 'crosshair' : 'grab';

    if (!this.pointerMoved) {
      if (this.meteorTargetMode && this.terrain) {
        const rect = this.canvas.getBoundingClientRect();
        const sx = event.clientX - rect.left;
        const sy = event.clientY - rect.top;
        const world = this.camera.screenToWorld(sx, sy, this.viewportWidth, this.viewportHeight);
        const worldW = this.terrain.cols * this.terrain.cellSize;
        const worldH = this.terrain.rows * this.terrain.cellSize;
        if (world.x >= 0 && world.x <= worldW && world.y >= 0 && world.y <= worldH) {
          this.callbacks.onMeteorTargetClick?.(world.x, world.y);
        }
      } else if (this.viewMode === 'biome') {
        const picked = this.pickCreatureAt(event.clientX, event.clientY);
        this.callbacks.onSelectCreature?.(picked);
      }
    }

    this.emitHoverAt(event.clientX, event.clientY);
  };

  private handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;
    const zoomFactor = event.deltaY < 0 ? 1.12 : 1 / 1.12;

    this.camera.zoomAtScreenPoint(
      zoomFactor,
      mouseX,
      mouseY,
      this.viewportWidth,
      this.viewportHeight,
    );
    this.callbacks.onZoomChange?.(this.camera.zoom);
  };

  private attachEvents(): void {
    this.canvas.style.cursor = 'grab';
    window.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.canvas.parentElement);
    }
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  private detachEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
  }
}
