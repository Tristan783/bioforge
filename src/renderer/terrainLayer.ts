import {
  BIOME_METADATA,
  BiomeId,
  type SeasonState,
  type TerrainData,
  type TerrainViewMode,
} from '../shared/types';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  c1: readonly [number, number, number],
  c2: readonly [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp01(t);
  return [lerp(c1[0], c2[0], k), lerp(c1[1], c2[1], k), lerp(c1[2], c2[2], k)];
}

/** Dégradé scientifique pour la vue Altitude [0..1] */
function sampleElevationGradient(e: number, seaLevel: number): [number, number, number] {
  if (e < seaLevel) {
    const t = e / Math.max(0.01, seaLevel);
    return lerpRgb([14, 38, 72], [58, 134, 174], t);
  }
  const t = (e - seaLevel) / Math.max(0.01, 1 - seaLevel);
  if (t < 0.35) return lerpRgb([86, 152, 92], [176, 190, 114], t / 0.35);
  if (t < 0.72) return lerpRgb([176, 190, 114], [150, 118, 92], (t - 0.35) / 0.37);
  return lerpRgb([150, 118, 92], [242, 246, 250], (t - 0.72) / 0.28);
}

/** Dégradé thermique pour la vue Température (-15°C .. +38°C) */
function sampleTemperatureGradient(tempC: number): [number, number, number] {
  const t = clamp01((tempC + 15) / 53);
  if (t < 0.25) return lerpRgb([36, 78, 168], [56, 168, 214], t / 0.25);
  if (t < 0.52) return lerpRgb([56, 168, 214], [116, 196, 118], (t - 0.25) / 0.27);
  if (t < 0.78) return lerpRgb([116, 196, 118], [242, 194, 78], (t - 0.52) / 0.26);
  return lerpRgb([242, 194, 78], [218, 68, 56], (t - 0.78) / 0.22);
}

/** Dégradé hydrique pour la vue Humidité [0..1] */
function sampleHumidityGradient(h: number): [number, number, number] {
  if (h < 0.35) return lerpRgb([198, 158, 98], [164, 186, 114], h / 0.35);
  if (h < 0.7) return lerpRgb([164, 186, 114], [62, 152, 134], (h - 0.35) / 0.35);
  return lerpRgb([62, 152, 134], [32, 102, 178], (h - 0.7) / 0.3);
}

/** Cloche douce dans [0, 1] centrée sur `center` avec demi-largeur `radius` */
function seasonalBell(yearProgress: number, center: number, radius: number): number {
  let d = Math.abs(yearProgress - center);
  if (d > 0.5) d = 1 - d;
  if (d >= radius) return 0;
  const x = 1 - d / radius;
  return x * x * (3 - 2 * x);
}

export interface TerrainClimateTint {
  tempDelta: number;
  humidityDelta: number;
  hasImpactWinter?: boolean;
}

/**
 * Construit un canvas mémoire (cache) contenant le rendu complet du terrain :
 * - Palette organique des biomes + teintes saisonnières (printemps, automne, neige hivernale)
 * - Teintes climatiques dynamiques (sécheresse aride, givre/cendres d'impact)
 * - Ombrage topographique (hillshading directionnel NW -> SE)
 * - Courbes de niveau subtiles (isohypses) + trait de côte discret
 */
export function buildTerrainCacheCanvas(
  terrain: TerrainData,
  viewMode: TerrainViewMode,
  season?: SeasonState,
  seasonIntensity = 0.65,
  climate?: TerrainClimateTint,
): HTMLCanvasElement {
  const { cols, rows, elevation, temperature, humidity, biomes, seaLevel } = terrain;
  const offscreen = document.createElement('canvas');
  offscreen.width = cols;
  offscreen.height = rows;

  const ctx = offscreen.getContext('2d');
  if (!ctx) return offscreen;

  const imageData = ctx.createImageData(cols, rows);
  const data = imageData.data;

  const tempOffset = season?.temperatureOffset ?? 0;
  const yearProgress = season?.yearProgress ?? 0.125;
  const autumnStrength = seasonalBell(yearProgress, 0.625, 0.2) * seasonIntensity;
  const springStrength = seasonalBell(yearProgress, 0.125, 0.18) * seasonIntensity;
  const dryTint =
    climate && climate.humidityDelta < -0.05
      ? clamp01((-climate.humidityDelta - 0.05) / 0.35) * 0.48
      : 0;
  const coldTint = climate
    ? Math.min(
        0.45,
        (climate.tempDelta < -4 ? clamp01((-climate.tempDelta - 4) / 10) * 0.32 : 0) +
          (climate.hasImpactWinter ? 0.14 : 0),
      )
    : 0;

  // Direction de la lumière (soleil au Nord-Ouest, angle rasant doux)
  const lightX = -0.65;
  const lightY = -0.65;
  const lightZ = 0.4;
  const lightLen = Math.hypot(lightX, lightY, lightZ);
  const lx = lightX / lightLen;
  const ly = lightY / lightLen;
  const lz = lightZ / lightLen;

  const contourSteps = 10;

  for (let row = 0; row < rows; row += 1) {
    const rowUp = Math.max(0, row - 1);
    const rowDown = Math.min(rows - 1, row + 1);

    for (let col = 0; col < cols; col += 1) {
      const idx = row * cols + col;
      const e = elevation[idx];
      const biome = biomes[idx] as BiomeId;
      const isWater = biome === BiomeId.DeepWater || biome === BiomeId.ShallowWater;
      const localTemp = temperature[idx] + tempOffset;

      let r: number;
      let g: number;
      let b: number;

      if (viewMode === 'biome') {
        if (isWater) {
          const depthT = clamp01(e / Math.max(0.01, seaLevel));
          const waterRgb = lerpRgb([18, 46, 78], [56, 132, 162], Math.pow(depthT, 1.4));
          r = waterRgb[0];
          g = waterRgb[1];
          b = waterRgb[2];
        } else {
          const base = BIOME_METADATA[biome].rgb;
          const altT = (e - seaLevel) / Math.max(0.05, 1 - seaLevel);
          const toneShift = (altT - 0.35) * 14;
          r = base[0] + toneShift;
          g = base[1] + toneShift * 0.85;
          b = base[2] + toneShift * 0.65;

          // Teinte printanière (vert plus frais sur plaines/forêts)
          if (
            springStrength > 0.01 &&
            (biome === BiomeId.Plains || biome === BiomeId.Forest)
          ) {
            r = lerp(r, r - 6, springStrength * 0.45);
            g = lerp(g, g + 14, springStrength * 0.45);
            b = lerp(b, b - 4, springStrength * 0.45);
          }

          // Teinte automnale dorée / cuivrée sur forêts et plaines
          if (autumnStrength > 0.01) {
            if (biome === BiomeId.Forest) {
              [r, g, b] = lerpRgb([r, g, b], [176, 120, 62], autumnStrength * 0.72);
            } else if (biome === BiomeId.Plains) {
              [r, g, b] = lerpRgb([r, g, b], [178, 158, 92], autumnStrength * 0.52);
            } else if (biome === BiomeId.DenseForest) {
              [r, g, b] = lerpRgb([r, g, b], [116, 102, 54], autumnStrength * 0.4);
            }
          }

          // Teinte sèche / aride lors d'une sécheresse sévère
          if (
            dryTint > 0.01 &&
            (biome === BiomeId.Plains || biome === BiomeId.Forest || biome === BiomeId.DenseForest)
          ) {
            [r, g, b] = lerpRgb([r, g, b], [188, 152, 92], dryTint);
          }

          // Voile froid / cendré lors d'une ère glaciaire ou d'un hiver d'impact
          if (coldTint > 0.01 && biome !== BiomeId.Snow) {
            [r, g, b] = lerpRgb([r, g, b], [186, 202, 218], coldTint);
          }

          // Manteau neigeux dynamique quand la température saisonnière passe sous 1°C
          if (localTemp < 1 && biome !== BiomeId.Snow) {
            const snowBlend = clamp01((1 - localTemp) / 4.8) * 0.9;
            [r, g, b] = lerpRgb([r, g, b], [228, 236, 244], snowBlend);
          }
        }
      } else if (viewMode === 'elevation') {
        [r, g, b] = sampleElevationGradient(e, seaLevel);
      } else if (viewMode === 'temperature') {
        [r, g, b] = sampleTemperatureGradient(localTemp);
      } else {
        [r, g, b] = isWater ? [22, 52, 82] : sampleHumidityGradient(humidity[idx]);
      }

      // Calcul de la pente locale (hillshading) sur les terres
      const colLeft = Math.max(0, col - 1);
      const colRight = Math.min(cols - 1, col + 1);

      const eLeft = elevation[row * cols + colLeft];
      const eRight = elevation[row * cols + colRight];
      const eUp = elevation[rowUp * cols + col];
      const eDown = elevation[rowDown * cols + col];

      if (!isWater) {
        const dzdx = (eRight - eLeft) * 14;
        const dzdy = (eDown - eUp) * 14;
        const nx = -dzdx;
        const ny = -dzdy;
        const nz = 1;
        const nLen = Math.hypot(nx, ny, nz);
        const dot = (nx * lx + ny * ly + nz * lz) / nLen;

        const shadeStrength = viewMode === 'biome' || viewMode === 'elevation' ? 0.36 : 0.16;
        const shade = 1 + (dot - 0.55) * shadeStrength;
        r *= shade;
        g *= shade;
        b *= shade;

        // Courbes de niveau subtiles (isohypses)
        if (viewMode === 'biome' || viewMode === 'elevation') {
          const landNorm = (e - seaLevel) / Math.max(0.05, 1 - seaLevel);
          const band = Math.floor(landNorm * contourSteps);
          const bandRight = Math.floor(
            ((eRight - seaLevel) / Math.max(0.05, 1 - seaLevel)) * contourSteps,
          );
          const bandDown = Math.floor(
            ((eDown - seaLevel) / Math.max(0.05, 1 - seaLevel)) * contourSteps,
          );

          if (band !== bandRight || band !== bandDown) {
            r *= 0.89;
            g *= 0.89;
            b *= 0.89;
          }
        }
      } else {
        const touchesLand =
          eLeft >= seaLevel || eRight >= seaLevel || eUp >= seaLevel || eDown >= seaLevel;
        if (touchesLand && viewMode === 'biome') {
          r = lerp(r, 175, 0.32);
          g = lerp(g, 218, 0.32);
          b = lerp(b, 226, 0.32);
        }
      }

      const p = idx * 4;
      data[p] = clampByte(r);
      data[p + 1] = clampByte(g);
      data[p + 2] = clampByte(b);
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return offscreen;
}
