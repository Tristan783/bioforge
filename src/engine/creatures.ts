import {
  BiomeId,
  CARCASS_STRIDE,
  CREATURE_STRIDE,
  MAP_SIZE_DIMENSIONS,
  type SeasonState,
  type SimulationConfig,
  type TerrainData,
} from '../shared/types';
import type { PlantSystem } from './plants';
import type { SeededRng } from './rng';
import { SpatialGrid } from './spatialGrid';

export interface Creature {
  id: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  maxSpeed: number;
  size: number;
  /** Énergie interne dans [0 .. 1.6] */
  energy: number;
  age: number;
  maxAge: number;
  /** Teinte HSL de lignée [0 .. 360) */
  hue: number;
  swimPhase: number;
  wanderAngle: number;
  reproCooldown: number;
}

export interface Carcass {
  x: number;
  y: number;
  energy: number;
  maxEnergy: number;
}

const VISION_RADIUS = 72;
const CARCASS_DECAY_PER_TICK = 0.0012;

function normalizeAngle(a: number): number {
  let res = a;
  while (res > Math.PI) res -= Math.PI * 2;
  while (res < -Math.PI) res += Math.PI * 2;
  return res;
}

function getBiomeAt(terrain: TerrainData, x: number, y: number): BiomeId {
  const col = Math.min(terrain.cols - 1, Math.max(0, Math.floor(x / terrain.cellSize)));
  const row = Math.min(terrain.rows - 1, Math.max(0, Math.floor(y / terrain.cellSize)));
  return terrain.biomes[row * terrain.cols + col] as BiomeId;
}

function getCellIndexAt(terrain: TerrainData, x: number, y: number): number {
  const col = Math.min(terrain.cols - 1, Math.max(0, Math.floor(x / terrain.cellSize)));
  const row = Math.min(terrain.rows - 1, Math.max(0, Math.floor(y / terrain.cellSize)));
  return row * terrain.cols + col;
}

function isHabitableLand(biome: BiomeId): boolean {
  return (
    biome === BiomeId.Plains ||
    biome === BiomeId.Forest ||
    biome === BiomeId.DenseForest ||
    biome === BiomeId.Beach ||
    biome === BiomeId.Desert
  );
}

/**
 * Système de créatures Step 3 (100 % pur et déterministe).
 * Gère le déplacement, l'évitement de l'eau profonde, les coûts de terrain,
 * la recherche de plantes via grille spatiale, la reproduction simple et les carcasses.
 */
export class CreatureSystem {
  private creatures: Creature[] = [];
  private carcasses: Carcass[] = [];
  private plantGrid: SpatialGrid;
  private maxCreatures: number;
  private nextId = 1;

  constructor(terrain: TerrainData, config: SimulationConfig, rng: SeededRng) {
    const worldW = terrain.cols * terrain.cellSize;
    const worldH = terrain.rows * terrain.cellSize;
    this.plantGrid = new SpatialGrid(worldW, worldH, 36);
    this.maxCreatures = MAP_SIZE_DIMENSIONS[config.mapSize].maxCreatures;
    this.spawnInitial(terrain, config.initialCreatures, rng);
  }

  get count(): number {
    return this.creatures.length;
  }

  get carcassCount(): number {
    return this.carcasses.length;
  }

  get list(): readonly Creature[] {
    return this.creatures;
  }

  get carcassList(): readonly Carcass[] {
    return this.carcasses;
  }

  private spawnInitial(terrain: TerrainData, targetCount: number, rng: SeededRng): void {
    const { cols, cellSize } = terrain;
    const clampedTarget = Math.min(this.maxCreatures, Math.max(0, targetCount));

    // Collecter les cellules terrestres habitables (fallback vers tout sauf DeepWater si carte très océanique)
    const preferredCells: number[] = [];
    const fallbackCells: number[] = [];
    for (let idx = 0; idx < terrain.biomes.length; idx += 1) {
      const b = terrain.biomes[idx] as BiomeId;
      if (isHabitableLand(b)) {
        preferredCells.push(idx);
      } else if (b !== BiomeId.DeepWater) {
        fallbackCells.push(idx);
      }
    }

    const pool = preferredCells.length > 0 ? preferredCells : fallbackCells;
    if (pool.length === 0) return;

    for (let i = 0; i < clampedTarget; i += 1) {
      const cellIdx = pool[Math.floor(rng.next() * pool.length)];
      const col = cellIdx % cols;
      const row = Math.floor(cellIdx / cols);

      const x = (col + 0.2 + rng.next() * 0.6) * cellSize;
      const y = (row + 0.2 + rng.next() * 0.6) * cellSize;

      this.creatures.push({
        id: this.nextId++,
        x,
        y,
        angle: rng.range(-Math.PI, Math.PI),
        speed: 0.4,
        maxSpeed: rng.range(0.75, 1.05),
        size: rng.range(4.3, 5.4),
        energy: rng.range(0.72, 1.05),
        age: rng.int(0, 600),
        maxAge: rng.int(8500, 14500),
        hue: rng.range(18, 340),
        swimPhase: rng.range(0, Math.PI * 2),
        wanderAngle: 0,
        reproCooldown: rng.int(80, 260),
      });
    }
  }

  /** Fait avancer toutes les créatures et carcasses d'un tick. */
  update(terrain: TerrainData, plants: PlantSystem, rng: SeededRng, season: SeasonState): void {
    const worldW = terrain.cols * terrain.cellSize;
    const worldH = terrain.rows * terrain.cellSize;
    const margin = terrain.cellSize * 1.5;

    // 1. Indexation spatiale des plantes vivantes pour recherche O(1)
    this.plantGrid.clear();
    const plantList = plants.list;
    for (let i = 0; i < plantList.length; i += 1) {
      const p = plantList[i];
      if (p.energy > 0.04) {
        this.plantGrid.insert(p.x, p.y, i);
      }
    }

    const getPlantPos = (idx: number) => {
      const p = plantList[idx];
      return { x: p.x, y: p.y, alive: p.energy > 0.04 };
    };

    const creatures = this.creatures;
    const initialCount = creatures.length;
    let writeIdx = 0;

    for (let i = 0; i < initialCount; i += 1) {
      const c = creatures[i];
      c.age += 1;
      if (c.reproCooldown > 0) c.reproCooldown -= 1;

      // 2. Détection d'obstacle / eau profonde devant la créature
      const lookDist = c.size * 2.5 + 4;
      const aheadX = c.x + Math.cos(c.angle) * lookDist;
      const aheadY = c.y + Math.sin(c.angle) * lookDist;
      const outOfBounds =
        aheadX < margin || aheadX > worldW - margin || aheadY < margin || aheadY > worldH - margin;
      const aheadBiome = getBiomeAt(terrain, aheadX, aheadY);

      let nearestPlant: { index: number; distSq: number } | null = null;
      let targetSpeed = c.maxSpeed * 0.65;

      if (outOfBounds || aheadBiome === BiomeId.DeepWater) {
        // Cherche à droite ou à gauche le côté praticable
        const leftAngle = c.angle - 0.85;
        const rightAngle = c.angle + 0.85;
        const lx = c.x + Math.cos(leftAngle) * lookDist;
        const ly = c.y + Math.sin(leftAngle) * lookDist;
        const rx = c.x + Math.cos(rightAngle) * lookDist;
        const ry = c.y + Math.sin(rightAngle) * lookDist;

        const leftOk =
          lx >= margin &&
          lx <= worldW - margin &&
          ly >= margin &&
          ly <= worldH - margin &&
          getBiomeAt(terrain, lx, ly) !== BiomeId.DeepWater;
        const rightOk =
          rx >= margin &&
          rx <= worldW - margin &&
          ry >= margin &&
          ry <= worldH - margin &&
          getBiomeAt(terrain, rx, ry) !== BiomeId.DeepWater;

        if (leftOk && !rightOk) {
          c.angle -= 0.24;
        } else if (rightOk && !leftOk) {
          c.angle += 0.24;
        } else {
          c.angle += (i % 2 === 0 ? 1 : -1) * 0.28;
        }
        targetSpeed = c.maxSpeed * 0.55;
      } else {
        // 3. Recherche de la plante la plus proche via grille spatiale
        nearestPlant =
          c.energy < 1.32
            ? this.plantGrid.findNearest(c.x, c.y, VISION_RADIUS, getPlantPos)
            : null;

        if (nearestPlant) {
          const target = plantList[nearestPlant.index];
          const desiredAngle = Math.atan2(target.y - c.y, target.x - c.x);
          const diff = normalizeAngle(desiredAngle - c.angle);
          c.angle += Math.max(-0.18, Math.min(0.18, diff * 0.45));
          targetSpeed = c.maxSpeed;
        } else {
          // Errance organique douce
          c.wanderAngle = Math.max(-0.12, Math.min(0.12, c.wanderAngle + (rng.next() - 0.5) * 0.06));
          c.angle += c.wanderAngle;
          targetSpeed = c.maxSpeed * 0.62;
        }
      }

      c.angle = normalizeAngle(c.angle);

      // 4. Modificateurs physiques du terrain actuel
      const cellIdx = getCellIndexAt(terrain, c.x, c.y);
      const currentBiome = terrain.biomes[cellIdx] as BiomeId;
      let terrainSpeedMult = 1.0;
      let terrainEnergyMult = 1.0;

      if (currentBiome === BiomeId.ShallowWater) {
        terrainSpeedMult = 0.45;
        terrainEnergyMult = 2.2;
      } else if (currentBiome === BiomeId.Mountain || currentBiome === BiomeId.Snow) {
        terrainSpeedMult = 0.58;
        terrainEnergyMult = 1.75;
      }

      // Lissage de la vitesse et déplacement candidat
      c.speed += (targetSpeed * terrainSpeedMult - c.speed) * 0.28;
      const nx = Math.min(worldW - margin, Math.max(margin, c.x + Math.cos(c.angle) * c.speed));
      const ny = Math.min(worldH - margin, Math.max(margin, c.y + Math.sin(c.angle) * c.speed));

      if (getBiomeAt(terrain, nx, ny) !== BiomeId.DeepWater) {
        c.x = nx;
        c.y = ny;
      } else {
        // Rebonds doux hors de l'eau profonde : une créature n'y entre jamais
        c.angle = normalizeAngle(c.angle + Math.PI * 0.65);
        c.speed *= 0.25;
      }

      c.swimPhase = (c.swimPhase + (0.08 + c.speed * 0.34)) % (Math.PI * 2);

      // 5. Alimentation sur la plante atteinte
      if (nearestPlant) {
        const eatRange = c.size + 3.2;
        if (nearestPlant.distSq <= eatRange * eatRange) {
          const harvested = plants.consumePlant(nearestPlant.index);
          if (harvested > 0) {
            c.energy = Math.min(1.6, c.energy + harvested * 0.55);
          }
        }
      }

      // 6. Métabolisme continu (exister + bouger + terrain + froid hivernal)
      const localTemp = terrain.temperature[cellIdx] + season.temperatureOffset;
      const coldPenalty = localTemp < 2 ? Math.min(0.00055, (2 - localTemp) * 0.000045) : 0;
      const baseCost = 0.00028 * (c.size / 4.8);
      const moveCost = 0.00038 * c.speed * c.speed * terrainEnergyMult;
      c.energy -= baseCost + moveCost + coldPenalty;

      // 7. Reproduction simple par division (Step 3)
      if (
        c.energy >= 1.18 &&
        c.reproCooldown <= 0 &&
        creatures.length < this.maxCreatures
      ) {
        const childEnergy = c.energy * 0.44;
        c.energy *= 0.52;
        c.reproCooldown = 260;

        const spawnAngle = normalizeAngle(c.angle + Math.PI + rng.range(-0.35, 0.35));
        const offset = c.size * 1.4;
        const cx = Math.min(worldW - margin, Math.max(margin, c.x + Math.cos(spawnAngle) * offset));
        const cy = Math.min(worldH - margin, Math.max(margin, c.y + Math.sin(spawnAngle) * offset));
        const childOnDeepWater = getBiomeAt(terrain, cx, cy) === BiomeId.DeepWater;

        creatures.push({
          id: this.nextId++,
          x: childOnDeepWater ? c.x : cx,
          y: childOnDeepWater ? c.y : cy,
          angle: rng.range(-Math.PI, Math.PI),
          speed: 0.3,
          maxSpeed: Math.max(0.6, Math.min(1.25, c.maxSpeed + rng.range(-0.04, 0.04))),
          size: Math.max(3.8, Math.min(6.2, c.size + rng.range(-0.2, 0.2))),
          energy: childEnergy,
          age: 0,
          maxAge: rng.int(8500, 14500),
          hue: (c.hue + rng.range(-10, 10) + 360) % 360,
          swimPhase: rng.range(0, Math.PI * 2),
          wanderAngle: 0,
          reproCooldown: 260,
        });
      }

      // 8. Survie ou mort (dépôt d'une carcasse)
      if (c.energy > 0 && c.age < c.maxAge) {
        creatures[writeIdx++] = c;
      } else {
        const carcassEnergy = 0.55 + c.size * 0.08;
        this.carcasses.push({
          x: c.x,
          y: c.y,
          energy: carcassEnergy,
          maxEnergy: carcassEnergy,
        });
      }
    }

    // Conserver les nouveau-nés ajoutés pendant ce tick
    for (let i = initialCount; i < creatures.length; i += 1) {
      creatures[writeIdx++] = creatures[i];
    }
    creatures.length = writeIdx;

    // 9. Compacter les plantes consommées ce tick et décomposer les carcasses
    plants.compactConsumed();

    let carcassWrite = 0;
    for (let i = 0; i < this.carcasses.length; i += 1) {
      const car = this.carcasses[i];
      car.energy -= CARCASS_DECAY_PER_TICK;
      if (car.energy > 0) {
        this.carcasses[carcassWrite++] = car;
      }
    }
    this.carcasses.length = carcassWrite;
  }

  /** Empaquette les créatures : [x, y, angle, size, energy, hue, swimPhase] × N */
  packCreatureBuffer(): Float32Array {
    const buf = new Float32Array(this.creatures.length * CREATURE_STRIDE);
    for (let i = 0; i < this.creatures.length; i += 1) {
      const c = this.creatures[i];
      const base = i * CREATURE_STRIDE;
      buf[base] = c.x;
      buf[base + 1] = c.y;
      buf[base + 2] = c.angle;
      buf[base + 3] = c.size;
      buf[base + 4] = c.energy;
      buf[base + 5] = c.hue;
      buf[base + 6] = c.swimPhase;
    }
    return buf;
  }

  /** Empaquette les carcasses : [x, y, decayRatio] × M */
  packCarcassBuffer(): Float32Array {
    const buf = new Float32Array(this.carcasses.length * CARCASS_STRIDE);
    for (let i = 0; i < this.carcasses.length; i += 1) {
      const car = this.carcasses[i];
      const base = i * CARCASS_STRIDE;
      buf[base] = car.x;
      buf[base + 1] = car.y;
      buf[base + 2] = Math.max(0, Math.min(1, car.energy / car.maxEnergy));
    }
    return buf;
  }
}
