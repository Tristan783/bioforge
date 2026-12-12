import type { SimulationSnapshot } from '../shared/types';
import { Camera2D } from './camera';

export interface RendererCallbacks {
  onZoomChange?: (zoom: number) => void;
}

/**
 * Moteur de rendu Canvas 2D natif (indépendant de React).
 *
 * Au Step 0, il affiche la zone du monde, une grille discrète et un repère central
 * animé par le "heartbeat" du Web Worker. Au Step 1, la carte procédurale viendra
 * remplacer cette grille.
 */
export class CanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private camera: Camera2D;
  private callbacks: RendererCallbacks;

  private snapshot: SimulationSnapshot | null = null;
  private rafId: number | null = null;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private hasFittedOnce = false;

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
    if (!this.hasFittedOnce && this.viewportWidth > 0 && this.viewportHeight > 0) {
      this.recenter();
      this.hasFittedOnce = true;
    }
  }

  recenter(): void {
    const worldW = this.snapshot?.worldWidth ?? 1600;
    const worldH = this.snapshot?.worldHeight ?? 1000;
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

    if (!this.snapshot) return;

    const { worldWidth, worldHeight, heartbeatPhase, tick } = this.snapshot;

    // 2. Transformation caméra (monde -> écran)
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    // Surface du monde (Step 0 placeholder avant la carte procédurale du Step 1)
    ctx.fillStyle = '#0f1722';
    ctx.fillRect(0, 0, worldWidth, worldHeight);

    // Grille de repère discrète
    const gridSize = 100;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1 / this.camera.zoom;
    ctx.beginPath();
    for (let x = gridSize; x < worldWidth; x += gridSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, worldHeight);
    }
    for (let y = gridSize; y < worldHeight; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(worldWidth, y);
    }
    ctx.stroke();

    // Bordure du monde
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
    ctx.lineWidth = 2 / this.camera.zoom;
    ctx.strokeRect(0, 0, worldWidth, worldHeight);

    // Repère central "heartbeat" piloté par le Web Worker (confirme le pipeline temps réel)
    const cx = worldWidth / 2;
    const cy = worldHeight / 2;
    const pulse = (Math.sin(heartbeatPhase) + 1) / 2; // [0..1]

    ctx.beginPath();
    ctx.arc(cx, cy, 26 + pulse * 18, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(52, 211, 153, ${0.18 + pulse * 0.35})`;
    ctx.lineWidth = 2 / this.camera.zoom;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#34d399';
    ctx.fill();

    // Légende discrète au centre du canevas Step 0
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.font = '600 18px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BioForge — Step 0 prêt', cx, cy + 68);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.font = '13px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(
      `Monde ${worldWidth}×${worldHeight} · Web Worker actif · Tick #${tick}`,
      cx,
      cy + 92,
    );

    ctx.restore();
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

    if (!this.hasFittedOnce && this.snapshot) {
      this.recenter();
      this.hasFittedOnce = true;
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
    if (!this.isDragging) return;
    const dx = event.clientX - this.lastPointerX;
    const dy = event.clientY - this.lastPointerY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.camera.panByScreenDelta(dx, dy);
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (!this.isDragging) return;
    this.isDragging = false;
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
    this.canvas.style.cursor = 'grab';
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
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  private detachEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
  }
}
