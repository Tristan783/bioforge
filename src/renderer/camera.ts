export interface Point2D {
  x: number;
  y: number;
}

/**
 * Caméra 2D pour naviguer librement sur la carte (pan + zoom centré sur le curseur).
 * (x, y) représente le point du monde situé au centre de l'écran.
 */
export class Camera2D {
  public x = 0;
  public y = 0;
  public zoom = 1;

  public readonly minZoom = 0.25;
  public readonly maxZoom = 6;

  /** Centre la caméra sur le monde entier avec une petite marge visuelle. */
  fitWorld(worldWidth: number, worldHeight: number, viewportWidth: number, viewportHeight: number): void {
    this.x = worldWidth / 2;
    this.y = worldHeight / 2;

    if (viewportWidth <= 0 || viewportHeight <= 0) {
      this.zoom = 1;
      return;
    }

    const padding = 80;
    const scaleX = (viewportWidth - padding * 2) / worldWidth;
    const scaleY = (viewportHeight - padding * 2) / worldHeight;
    this.zoom = this.clampZoom(Math.min(scaleX, scaleY));
  }

  /** Déplace la caméra d'un décalage exprimé en pixels écran. */
  panByScreenDelta(dx: number, dy: number): void {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
  }

  /** Zoom fluide centré sur la position du curseur à l'écran. */
  zoomAtScreenPoint(
    factor: number,
    screenX: number,
    screenY: number,
    viewportWidth: number,
    viewportHeight: number,
  ): void {
    const worldBefore = this.screenToWorld(screenX, screenY, viewportWidth, viewportHeight);
    this.zoom = this.clampZoom(this.zoom * factor);
    const worldAfter = this.screenToWorld(screenX, screenY, viewportWidth, viewportHeight);

    this.x += worldBefore.x - worldAfter.x;
    this.y += worldBefore.y - worldAfter.y;
  }

  screenToWorld(screenX: number, screenY: number, viewportWidth: number, viewportHeight: number): Point2D {
    return {
      x: (screenX - viewportWidth / 2) / this.zoom + this.x,
      y: (screenY - viewportHeight / 2) / this.zoom + this.y,
    };
  }

  private clampZoom(value: number): number {
    return Math.min(this.maxZoom, Math.max(this.minZoom, value));
  }
}
