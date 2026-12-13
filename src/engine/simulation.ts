import {
  DEFAULT_SIMULATION_CONFIG,
  SAVE_FORMAT_VERSION,
  resolveConfigDimensions,
  type DietCounts,
  type SeasonState,
  type SerializedWorldState,
  type SimulationConfig,
  type SimulationSnapshot,
  type SimulationSpeed,
  type TerrainData,
} from '../shared/types';
import { CreatureSystem } from './creatures';
import { HistoryTracker } from './history';
import { PheromoneGrid } from './pheromones';
import { PlantSystem } from './plants';
import { SeededRng } from './rng';
import { getSeasonState } from './seasons';
import { generateTerrain } from './terrain';

const PLANT_UPDATE_INTERVAL = 4;

/**
 * Moteur de simulation BioForge (100 % pur, sans aucune dépendance au DOM ou à React).
 *
 * Step 5 : intègre le suivi temporel des populations/dérive génétique (`HistoryTracker`),
 * l'inspection détaillée de la créature sélectionnée et le mode snapshot headless.
 */
export class Simulation {
  private config: SimulationConfig;
  private rng: SeededRng;
  private terrainData: TerrainData;
  private seasonState: SeasonState;
  private plants: PlantSystem;
  private pheromones: PheromoneGrid;
  private creatures: CreatureSystem;
  private history = new HistoryTracker();
  private tickCount = 0;
  private heartbeatPhase = 0;
  private selectedCreatureId: number | null = null;
  private observatoryOpen = false;

  constructor(config: Partial<SimulationConfig> = {}) {
    this.config = resolveConfigDimensions(config, DEFAULT_SIMULATION_CONFIG);
    this.rng = new SeededRng(this.config.seed);
    this.terrainData = generateTerrain(this.config);
    this.seasonState = getSeasonState(0, this.config.seasonIntensity);
    this.plants = new PlantSystem(
      this.terrainData,
      this.config.mapSize,
      this.rng,
      this.seasonState,
    );
    this.pheromones = new PheromoneGrid(this.config.worldWidth, this.config.worldHeight);
    this.creatures = new CreatureSystem(this.terrainData, this.config, this.rng);
    this.heartbeatPhase = this.rng.next() * Math.PI * 2;
    this.recordHistoryPoint(true);
  }

  get tick(): number {
    return this.tickCount;
  }

  get seed(): string {
    return this.config.seed;
  }

  get terrain(): TerrainData {
    return this.terrainData;
  }

  get season(): SeasonState {
    return this.seasonState;
  }

  get plantCount(): number {
    return this.plants.count;
  }

  get creatureCount(): number {
    return this.creatures.count;
  }

  get carcassCount(): number {
    return this.creatures.carcassCount;
  }

  get activeSpeciesCount(): number {
    return this.creatures.activeSpecies;
  }

  get totalSpeciesCount(): number {
    return this.creatures.totalSpecies;
  }

  get maxGeneration(): number {
    return this.creatures.highestGeneration;
  }

  get dietCounts(): DietCounts {
    return this.creatures.currentDietCounts;
  }

  setSelectedCreature(creatureId: number | null): void {
    this.selectedCreatureId = creatureId;
  }

  setObservatoryOpen(open: boolean): void {
    this.observatoryOpen = open;
  }

  private recordHistoryPoint(force = false): void {
    if (!force && this.tickCount % this.history.interval !== 0) return;

    const avgs = this.creatures.getGeneticAverages();
    const diets = this.creatures.currentDietCounts;
    this.history.recordIfDue(
      this.tickCount,
      {
        tick: this.tickCount,
        plants: this.plants.count,
        herbivores: diets.herbivores,
        omnivores: diets.omnivores,
        carnivores: diets.carnivores,
        activeSpecies: this.creatures.activeSpecies,
        avgSize: avgs.avgSize,
        avgSpeed: avgs.avgSpeed,
        avgVision: avgs.avgVision,
        avgDiet: avgs.avgDiet,
        avgAquatic: avgs.avgAquatic,
      },
      force,
    );
  }

  /** Fait avancer la simulation d'un pas de temps fixe (1 tick). */
  step(): void {
    this.tickCount += 1;
    this.seasonState = getSeasonState(this.tickCount, this.config.seasonIntensity);

    if (this.tickCount % PLANT_UPDATE_INTERVAL === 0) {
      this.plants.update(this.terrainData, this.rng, this.seasonState, PLANT_UPDATE_INTERVAL);
      this.pheromones.update();
    }

    this.creatures.update(
      this.terrainData,
      this.plants,
      this.pheromones,
      this.rng,
      this.seasonState,
      this.config,
      this.tickCount,
    );

    this.recordHistoryPoint(false);
    this.heartbeatPhase = (this.heartbeatPhase + 0.04 + this.rng.next() * 0.005) % (Math.PI * 2);
  }

  /**
   * Applique une mise à jour de configuration.
   * Retourne `true` si le terrain / la population doivent être régénérés (reset),
   * ou `false` si seuls des paramètres évolutifs/climatiques à chaud ont changé.
   */
  applyConfig(partial: Partial<SimulationConfig>): boolean {
    const next = resolveConfigDimensions(partial, this.config);
    const needsReset =
      next.seed !== this.config.seed ||
      next.mapSize !== this.config.mapSize ||
      next.lifeOrigin !== this.config.lifeOrigin ||
      next.seaLevel !== this.config.seaLevel ||
      next.mountainStrength !== this.config.mountainStrength ||
      next.baseTemperature !== this.config.baseTemperature ||
      next.baseHumidity !== this.config.baseHumidity ||
      next.initialCreatures !== this.config.initialCreatures;

    if (needsReset) {
      this.reset(next);
      return true;
    }

    this.config = next;
    this.seasonState = getSeasonState(this.tickCount, this.config.seasonIntensity);
    return false;
  }

  /** Réinitialise la simulation et régénère terrain, plantes, créatures et lignées. */
  reset(nextConfig?: Partial<SimulationConfig>): void {
    this.config = resolveConfigDimensions(nextConfig ?? {}, this.config);
    this.rng = new SeededRng(this.config.seed);
    this.terrainData = generateTerrain(this.config);
    this.tickCount = 0;
    this.selectedCreatureId = null;
    this.seasonState = getSeasonState(0, this.config.seasonIntensity);
    this.plants = new PlantSystem(
      this.terrainData,
      this.config.mapSize,
      this.rng,
      this.seasonState,
    );
    this.pheromones = new PheromoneGrid(this.config.worldWidth, this.config.worldHeight);
    this.creatures = new CreatureSystem(this.terrainData, this.config, this.rng);
    this.history.reset();
    this.recordHistoryPoint(true);
    this.heartbeatPhase = this.rng.next() * Math.PI * 2;
  }

  /** Construit un snapshot léger prêt à être envoyé au thread principal. */
  getSnapshot(
    running: boolean,
    speed: SimulationSpeed,
    ticksPerSecond: number,
    headlessActive = false,
    advanceRemainingTicks = 0,
  ): SimulationSnapshot {
    const selectedCreature =
      this.selectedCreatureId !== null
        ? this.creatures.getInspectedDetail(this.selectedCreatureId)
        : null;

    const observatoryData = this.observatoryOpen
      ? {
          history: this.history.getPoints(),
          species: this.creatures.speciesRegistry.getSummaries(),
        }
      : null;

    return {
      tick: this.tickCount,
      config: { ...this.config },
      worldWidth: this.config.worldWidth,
      worldHeight: this.config.worldHeight,
      running,
      speed,
      ticksPerSecond,
      heartbeatPhase: this.heartbeatPhase,
      season: { ...this.seasonState },
      plantCount: this.plants.count,
      plantBuffer: headlessActive ? new Float32Array(0) : this.plants.packBuffer(),
      creatureCount: this.creatures.count,
      creatureBuffer: headlessActive ? new Float32Array(0) : this.creatures.packCreatureBuffer(),
      carcassCount: this.creatures.carcassCount,
      carcassBuffer: headlessActive ? new Float32Array(0) : this.creatures.packCarcassBuffer(),
      activeSpeciesCount: this.creatures.activeSpecies,
      totalSpeciesCount: this.creatures.totalSpecies,
      maxGeneration: this.creatures.highestGeneration,
      dietCounts: { ...this.creatures.currentDietCounts },
      sexualBirthCount: this.creatures.sexualBirths,
      asexualBirthCount: this.creatures.asexualBirths,
      pheromoneCols: this.pheromones.cols,
      pheromoneRows: this.pheromones.rows,
      pheromoneBuffer: headlessActive ? new Uint8Array(0) : this.pheromones.packBuffer(),
      headlessActive,
      advanceRemainingTicks,
      selectedCreature,
      observatoryData,
    };
  }

  /** Sérialise l'intégralité de la simulation pour sauvegarde locale ou export JSON. */
  serialize(name?: string): SerializedWorldState {
    const creaturesData = this.creatures.serialize();
    return {
      format: 'bioforge-world',
      formatVersion: SAVE_FORMAT_VERSION,
      savedAt: new Date().toISOString(),
      ...(name ? { name } : {}),
      config: { ...this.config },
      tick: this.tickCount,
      rngState: this.rng.getState(),
      heartbeatPhase: this.heartbeatPhase,
      plants: this.plants.serialize(),
      creatures: {
        nextId: creaturesData.nextId,
        items: creaturesData.items,
        carcasses: creaturesData.carcasses,
      },
      species: creaturesData.species,
      history: this.history.serialize(),
      pheromones: this.pheromones.serialize(),
      birthStats: {
        sexual: this.creatures.sexualBirths,
        asexual: this.creatures.asexualBirths,
      },
    };
  }

  /** Restaure l'état complet d'une simulation sérialisée de façon 100 % déterministe. */
  loadState(state: SerializedWorldState): void {
    this.config = resolveConfigDimensions(state.config, DEFAULT_SIMULATION_CONFIG);
    this.rng = new SeededRng(this.config.seed);
    this.rng.setState(state.rngState);
    this.terrainData = generateTerrain(this.config);
    this.tickCount = state.tick;
    this.heartbeatPhase = state.heartbeatPhase;
    this.selectedCreatureId = null;
    this.seasonState = getSeasonState(this.tickCount, this.config.seasonIntensity);

    this.plants.restore(state.plants, this.terrainData, this.config.mapSize);
    this.pheromones = new PheromoneGrid(this.config.worldWidth, this.config.worldHeight);
    this.pheromones.restore(state.pheromones);
    this.creatures.restore(
      this.terrainData,
      this.config,
      {
        nextId: state.creatures.nextId,
        items: state.creatures.items,
        carcasses: state.creatures.carcasses,
        species: state.species,
        birthStats: state.birthStats,
      },
      this.tickCount,
    );
    this.history.restore(state.history);
  }
}
