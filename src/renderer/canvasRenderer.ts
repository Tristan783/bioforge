import {
  CARCASS_STRIDE,
  CREATURE_STRIDE,
  PLANT_STRIDE,
  type BiomeId,
  type HoveredCellInfo,
  type SimulationSnapshot,
  type TerrainData,
  type TerrainViewMode,
} from '../shared/types';
import { Camera2D } from './camera';
import { buildTerrainCacheCanvas } from './terrainLayer';

export interface RendererCallbacks {
  onZoomChange?: (zoom: number) => void;
  onHoverCell?: (cell: HoveredCellInfo | null) => void;
}

const SEASON_CACHE_BUCKETS = 48;

/**
 * Moteur de rendu Canvas 2D natif (indépendant de React).
 * Step 2 : terrain saisonnier mis en cache (pixels nets) + plantes individuelles organiques.
 */
export class CanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private camera: Camera2D;
  private callbacks: RendererCallbacks;

  private snapshot: SimulationSnapshot | null = null;
  private terrain: TerrainData | null = null;
  private terrainCache: HTMLCanvasElement | null = null;
  private viewMode: TerrainViewMode = 'biome';
  private lastSeasonBucket = -1;
  private lastSeasonIntensity = -1;

  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private lastWorldW = 0;
  private lastWorldH = 0;

  // État du glisser-déposer (pan)
  private isDragging = false;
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

    // Rafraîchit le cache visuel du terrain par paliers discrets de la saison (~48/an)
    if (this.terrain && (this.viewMode === 'biome' || this.viewMode === 'temperature')) {
      const bucket = Math.floor(snapshot.season.yearProgress * SEASON_CACHE_BUCKETS);
      const intensity = snapshot.config.seasonIntensity;
      if (bucket !== this.lastSeasonBucket || intensity !== this.lastSeasonIntensity) {
        this.lastSeasonBucket = bucket;
        this.lastSeasonIntensity = intensity;
        this.terrainCache = buildTerrainCacheCanvas(
          this.terrain,
          this.viewMode,
          snapshot.season,
          intensity,
        );
      }
    }

    // Met à jour la température affichée sous le curseur si la souris est sur la carte
    if (!this.isDragging && this.lastClientX !== null && this.lastClientY !== null) {
      this.emitHoverAt(this.lastClientX, this.lastClientY);
    }
  }

  setTerrain(terrain: TerrainData): void {
    this.terrain = terrain;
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
    this.lastSeasonBucket = season
      ? Math.floor(season.yearProgress * SEASON_CACHE_BUCKETS)
      : -1;
    this.lastSeasonIntensity = intensity;
    this.terrainCache = buildTerrainCacheCanvas(this.terrain, this.viewMode, season, intensity);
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

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    // 1. Dessin de la carte pré-rendue en pixels nets
    if (this.terrainCache) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.terrainCache, 0, 0, worldWidth, worldHeight);
    } else {
      ctx.fillStyle = '#0f1722';
      ctx.fillRect(0, 0, worldWidth, worldHeight);
    }

    // 2. Dessin des plantes, carcasses et créatures (en vue Biomes pour garder les calques météo lisibles)
    if (this.viewMode === 'biome' && this.snapshot) {
      if (this.snapshot.plantCount > 0) {
        this.drawPlants(ctx, this.snapshot);
      }
      if (this.snapshot.carcassCount > 0) {
        this.drawCarcasses(ctx, this.snapshot);
      }
      if (this.snapshot.creatureCount > 0) {
        this.drawCreatures(ctx, this.snapshot);
      }
    }

    // Cadre fin autour du terrarium
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1.5 / this.camera.zoom;
    ctx.strokeRect(0, 0, worldWidth, worldHeight);

    ctx.restore();
  }

  private drawPlants(ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot): void {
    const buf = snapshot.plantBuffer;
    const count = snapshot.plantCount;
    const isAutumn = snapshot.season.season === 'autumn';

    // Couleurs par type de plante [0 = plaine, 1 = forêt, 2 = aride]
    const fillColors = isAutumn
      ? ['#9eb84c', '#c98838', '#869952']
      : ['#5cd16b', '#229954', '#7ea858'];
    const coreColor = isAutumn ? '#f6d57a' : '#bef264';

    for (let i = 0; i < count; i += 1) {
      const base = i * PLANT_STRIDE;
      const x = buf[base];
      const y = buf[base + 1];
      const energy = buf[base + 2];
      const kind = buf[base + 3] | 0;

      const radius = 1.35 + energy * 2.1;

      // Petite ombre portée discrète au sol
      ctx.fillStyle = 'rgba(10, 20, 14, 0.28)';
      ctx.beginPath();
      ctx.arc(x + 0.7, y + 0.8, radius, 0, Math.PI * 2);
      ctx.fill();

      // Corps de la plante
      ctx.fillStyle = fillColors[kind] ?? fillColors[0];
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();

      // Petite pousse / baie lumineuse au centre quand la plante est bien mûre
      if (energy > 0.72) {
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

  private drawCreatures(ctx: CanvasRenderingContext2D, snapshot: SimulationSnapshot): void {
    const buf = snapshot.creatureBuffer;
    const count = snapshot.creatureCount;

    for (let i = 0; i < count; i += 1) {
      const base = i * CREATURE_STRIDE;
      const x = buf[base];
      const y = buf[base + 1];
      const angle = buf[base + 2];
      const size = buf[base + 3];
      const energy = buf[base + 4];
      const hue = Math.round(buf[base + 5]);
      const swimPhase = buf[base + 6];
      const diet = buf[base + 7];

      const wag = Math.sin(swimPhase) * size * 0.42;
      // Les carnivores (diet élevé) sont légèrement plus élancés que les herbivores
      const dietSlim = 1 - diet * 0.2;
      const widthScale = (0.62 + Math.min(0.24, energy * 0.14)) * dietSlim;
      const rx = size * (1.12 + diet * 0.14);
      const ry = size * widthScale;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);

      // Ombre douce au sol
      ctx.fillStyle = 'rgba(6, 10, 16, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0.6, 1.1, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Mandibules / crocs à l'avant pour les omnivores et carnivores (diet >= 0.38)
      if (diet >= 0.38) {
        const mandibleScale = (diet - 0.35) / 0.65;
        const mLen = size * (0.32 + mandibleScale * 0.48);
        const mSpread = ry * (0.48 - mandibleScale * 0.12);

        ctx.fillStyle = diet > 0.65 ? '#f1f5f9' : '#cbd5e1';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.65;

        // Mandibule gauche
        ctx.beginPath();
        ctx.moveTo(rx * 0.78, -mSpread * 0.7);
        ctx.lineTo(rx + mLen, -mSpread * 0.22);
        ctx.lineTo(rx * 0.88, -mSpread * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Mandibule droite
        ctx.beginPath();
        ctx.moveTo(rx * 0.78, mSpread * 0.7);
        ctx.lineTo(rx + mLen, mSpread * 0.22);
        ctx.lineTo(rx * 0.88, mSpread * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Petite queue / nageoire ondulante
      ctx.strokeStyle = `hsl(${hue}, 62%, 44%)`;
      ctx.lineWidth = Math.max(1.2, size * 0.26);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-rx * 0.8, 0);
      ctx.quadraticCurveTo(-rx * 1.35, wag * 0.6, -rx * 1.75, wag);
      ctx.stroke();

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

  private emitHoverAt(clientX: number, clientY: number): void {
    if (!this.terrain || !this.callbacks.onHoverCell) return;

    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const world = this.camera.screenToWorld(sx, sy, this.viewportWidth, this.viewportHeight);

    const col = Math.floor(world.x / this.terrain.cellSize);
    const row = Math.floor(world.y / this.terrain.cellSize);

    if (col < 0 || col >= this.terrain.cols || row < 0 || row >= this.terrain.rows) {
      this.callbacks.onHoverCell(null);
      return;
    }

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
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.style.cursor = 'grabbing';
  };

  private handlePointerMove = (event: PointerEvent): void => {
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;

    if (this.isDragging) {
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
    this.canvas.style.cursor = 'grab';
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
