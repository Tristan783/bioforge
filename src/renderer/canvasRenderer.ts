import type {
  BiomeId,
  HoveredCellInfo,
  SimulationSnapshot,
  TerrainData,
  TerrainViewMode,
} from '../shared/types';
import { Camera2D } from './camera';
import { buildTerrainCacheCanvas } from './terrainLayer';

export interface RendererCallbacks {
  onZoomChange?: (zoom: number) => void;
  onHoverCell?: (cell: HoveredCellInfo | null) => void;
}

/**
 * Moteur de rendu Canvas 2D natif (indépendant de React).
 * Step 1 : affiche la carte procédurale mise en cache (60 FPS fluides)
 * et remonte les informations de la cellule survolée à l'observateur.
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
  }

  setTerrain(terrain: TerrainData): void {
    this.terrain = terrain;
    this.terrainCache = buildTerrainCacheCanvas(terrain, this.viewMode);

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
    if (this.terrain) {
      this.terrainCache = buildTerrainCacheCanvas(this.terrain, this.viewMode);
    }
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

    // 1. Fond hors-monde (espace observatoire)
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

    // 2. Transformation caméra (monde -> écran)
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    // 3. Dessin de la carte pré-rendue en pixels nets (sans flou bilinéaire)
    if (this.terrainCache) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.terrainCache, 0, 0, worldWidth, worldHeight);
    } else {
      ctx.fillStyle = '#0f1722';
      ctx.fillRect(0, 0, worldWidth, worldHeight);
    }

    // Cadre fin autour du terrarium
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1.5 / this.camera.zoom;
    ctx.strokeRect(0, 0, worldWidth, worldHeight);

    ctx.restore();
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
    this.callbacks.onHoverCell({
      col,
      row,
      biome: this.terrain.biomes[idx] as BiomeId,
      elevation: this.terrain.elevation[idx],
      temperature: this.terrain.temperature[idx],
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
