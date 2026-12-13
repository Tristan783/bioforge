import {
  BiomeId,
  MAP_SIZE_DIMENSIONS,
  type SimulationConfig,
  type TerrainData,
} from '../shared/types';
import { Noise2D } from './noise';
import { SeededRng } from './rng';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Classifie une cellule en l'un des 9 biomes à partir de ses couches physiques.
 */
export function classifyBiome(
  elevation: number,
  temperature: number,
  humidity: number,
  seaLevel: number,
): BiomeId {
  if (elevation < seaLevel - 0.08) return BiomeId.DeepWater;
  if (elevation < seaLevel) return BiomeId.ShallowWater;

  const altitudeAboveSea = (elevation - seaLevel) / Math.max(0.05, 1 - seaLevel);

  // Plage basse proche du niveau de la mer (sauf climat glacial)
  if (altitudeAboveSea < 0.065 && temperature > 2) {
    return BiomeId.Beach;
  }

  // Sommets neigeux ou toundra glaciale
  if (altitudeAboveSea > 0.78 || temperature < -2) {
    return BiomeId.Snow;
  }

  // Montagnes rocheuses
  if (altitudeAboveSea > 0.58) {
    return BiomeId.Mountain;
  }

  // Déserts chauds et secs
  if (humidity < 0.3 && temperature > 14) {
    return BiomeId.Desert;
  }

  // Forêts denses (humides et pas trop froides)
  if (humidity > 0.68 && temperature > 6) {
    return BiomeId.DenseForest;
  }

  // Forêts tempérées
  if (humidity > 0.46 && temperature > 2) {
    return BiomeId.Forest;
  }

  return BiomeId.Plains;
}

/**
 * Génère un monde insulaire / archipel naturel 100 % déterministe à partir de la config.
 */
export function generateTerrain(config: SimulationConfig): TerrainData {
  const { cols, rows, cellSize } = MAP_SIZE_DIMENSIONS[config.mapSize];
  const total = cols * rows;

  const elevation = new Float32Array(total);
  const temperature = new Float32Array(total);
  const humidity = new Float32Array(total);
  const biomes = new Uint8Array(total);

  // On dérive des RNG indépendants pour chaque couche afin de garder la graine propre
  const elevNoise = new Noise2D(new SeededRng(`${config.seed}::elevation`));
  const ridgeNoise = new Noise2D(new SeededRng(`${config.seed}::ridge`));
  const warpNoise = new Noise2D(new SeededRng(`${config.seed}::warp`));
  const humidNoise = new Noise2D(new SeededRng(`${config.seed}::humidity`));
  const tempNoise = new Noise2D(new SeededRng(`${config.seed}::temperature`));

  const aspect = cols / rows;

  for (let row = 0; row < rows; row += 1) {
    // Coordonnée normalisée [-1 .. 1]
    const ny = (row / (rows - 1)) * 2 - 1;
    // Latitude absolue [0 au centre .. 1 aux bords nord/sud]
    const latFactor = Math.abs(ny);

    for (let col = 0; col < cols; col += 1) {
      const idx = row * cols + col;
      const nx = (col / (cols - 1)) * 2 - 1;

      // Légère distorsion organique (domain warping) pour des côtes naturelles non-circulaires
      const wx = nx * aspect * 1.45;
      const wy = ny * 1.45;
      const warpX = (warpNoise.fbm(wx * 1.2 + 3.1, wy * 1.2 - 1.7, 3) - 0.5) * 0.42;
      const warpY = (warpNoise.fbm(wx * 1.2 - 4.3, wy * 1.2 + 2.9, 3) - 0.5) * 0.42;

      const baseElev = elevNoise.fbm(wx + warpX, wy + warpY, 5, 2.05, 0.52);

      // Crêtes de montagnes (ridged multifractal léger)
      const rawRidge = 1 - Math.abs(ridgeNoise.sample((wx + warpX) * 1.9, (wy + warpY) * 1.9));
      const ridge = rawRidge * rawRidge;

      // Masque d'île / archipel entouré d'océan :
      // doux au centre, tombe vers 0 sur les bords (garantit une bordure océanique naturelle)
      const edgeDist = Math.max(Math.abs(nx), Math.abs(ny));
      const radialDist = Math.hypot(nx * 0.92, ny * 0.96);
      const dist = radialDist * 0.72 + edgeDist * 0.28;
      const islandMask = clamp(1 - Math.pow(clamp(dist * 1.04, 0, 1), 2.65), 0, 1);

      // Combinaison relief + montagnes selon mountainStrength
      const shapedElev =
        (baseElev * 0.78 + ridge * 0.22 * config.mountainStrength) *
        (0.15 + 0.85 * islandMask);

      // Effet d'accentuation des sommets quand mountainStrength > 1
      const aboveSea = Math.max(0, shapedElev - config.seaLevel);
      const boostedElev =
        shapedElev + aboveSea * Math.max(0, config.mountainStrength - 1) * 0.55;

      // On force les 2 rangées de bordure à rester sous le niveau de la mer
      const borderFade = clamp((1 - edgeDist) * 12, 0, 1);
      const finalElev = clamp(boostedElev * borderFade, 0, 1);
      elevation[idx] = finalElev;

      // Température (°C) : base globale - refroidissement altitude - gradient latitude + bruit doux
      const altAboveSea = Math.max(0, finalElev - config.seaLevel);
      const tempVariation = (tempNoise.fbm(wx * 0.9 + 10, wy * 0.9 - 5, 3) - 0.5) * 10;
      const localTemp =
        config.baseTemperature - altAboveSea * 34 - latFactor * 6 + tempVariation;
      temperature[idx] = localTemp;

      // Humidité [0..1] : base globale + bruit + léger bonus côtier
      const humidVariation = (humidNoise.fbm(wx * 1.1 - 7, wy * 1.1 + 8, 4) - 0.5) * 0.62;
      const coastalBonus = finalElev < config.seaLevel + 0.08 ? 0.14 : 0;
      const localHumid = clamp(config.baseHumidity + humidVariation + coastalBonus, 0, 1);
      humidity[idx] = localHumid;

      biomes[idx] = classifyBiome(finalElev, localTemp, localHumid, config.seaLevel);
    }
  }

  return {
    cols,
    rows,
    cellSize,
    seaLevel: config.seaLevel,
    elevation,
    temperature,
    humidity,
    biomes,
  };
}

/**
 * Creuse un cratère météoritique permanent dans `baseElevation` et `terrain.elevation` :
 * bol parabolique central (-depth) entouré d'un léger bourrelet périphérique (+0.18 * depth).
 */
export function carveMeteorCrater(
  baseElevation: Float32Array,
  terrain: TerrainData,
  worldX: number,
  worldY: number,
  radius: number,
  depth = 0.24,
): void {
  const { cols, rows, cellSize, elevation } = terrain;
  const outerRadius = radius * 1.18;
  const minCol = Math.max(2, Math.floor((worldX - outerRadius) / cellSize));
  const maxCol = Math.min(cols - 3, Math.ceil((worldX + outerRadius) / cellSize));
  const minRow = Math.max(2, Math.floor((worldY - outerRadius) / cellSize));
  const maxRow = Math.min(rows - 3, Math.ceil((worldY + outerRadius) / cellSize));

  for (let row = minRow; row <= maxRow; row += 1) {
    const cy = (row + 0.5) * cellSize;
    const dy = cy - worldY;
    for (let col = minCol; col <= maxCol; col += 1) {
      const cx = (col + 0.5) * cellSize;
      const dx = cx - worldX;
      const dist = Math.hypot(dx, dy);
      if (dist > outerRadius) continue;

      const rNorm = dist / radius;
      let delta = 0;
      if (rNorm <= 0.85) {
        // Cuvette parabolique lisse
        const bowl = 1 - (rNorm / 0.85) * (rNorm / 0.85);
        delta = -depth * bowl;
      } else {
        // Léger bourrelet d'éjectas autour de r = 1.0
        const rimT = 1 - Math.abs(rNorm - 1.0) / 0.18;
        if (rimT > 0) {
          delta = depth * 0.18 * rimT * rimT;
        }
      }

      if (delta !== 0) {
        const idx = row * cols + col;
        const nextElev = clamp(baseElevation[idx] + delta, 0, 1);
        baseElevation[idx] = nextElev;
        elevation[idx] = nextElev;
      }
    }
  }
}

/**
 * Recalcule l'humidité effective et la classification des biomes de la carte
 * lorsque le niveau de mer, l'humidité globale ou un cratère modifient le terrain.
 */
export function recomputeDynamicTerrain(
  terrain: TerrainData,
  baseTemperature: Float32Array,
  baseHumidity: Float32Array,
  tempDelta: number,
  humidityDelta: number,
  effectiveSeaLevel: number,
): void {
  terrain.seaLevel = effectiveSeaLevel;
  const { elevation, humidity, biomes } = terrain;
  const len = elevation.length;
  const tempShift = tempDelta * 0.65;

  for (let i = 0; i < len; i += 1) {
    const effHum = clamp(baseHumidity[i] + humidityDelta, 0, 1);
    humidity[i] = effHum;
    biomes[i] = classifyBiome(elevation[i], baseTemperature[i] + tempShift, effHum, effectiveSeaLevel);
  }
}
