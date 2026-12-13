import type { SerializedSpeciesRecord, SpeciesSummary } from '../shared/types';
import { brainDistance, cloneBrain, deserializeBrain, serializeBrain, type NeuralBrain } from './brain';
import { cloneGenome, genomeDistance, type Genome } from './genome';
import type { SeededRng } from './rng';

export interface SpeciesRecord {
  id: number;
  name: string;
  parentId: number | null;
  hue: number;
  createdTick: number;
  extinctTick: number | null;
  founderGenome: Genome;
  founderBrain: NeuralBrain;
  livingCount: number;
  totalBorn: number;
}

const GENERA = [
  'Sylva',
  'Terra',
  'Aqua',
  'Velox',
  'Flora',
  'Umbra',
  'Solis',
  'Ferrum',
  'Alba',
  'Viridis',
  'Rubra',
  'Noctis',
  'Vesper',
  'Aureus',
  'Borea',
  'Corvus',
] as const;

const EPITHETS = [
  'agilis',
  'mordax',
  'mitis',
  'vorax',
  'tenax',
  'vaga',
  'parva',
  'magna',
  'clara',
  'ferox',
  'lenta',
  'prima',
  'rapax',
  'viridis',
  'mutans',
  'fortis',
] as const;

export const SPECIATION_THRESHOLD = 0.165;

/**
 * Registre phylogénétique pur et déterministe :
 * suit chaque espèce fondée, détecte automatiquement les nouvelles espèces par divergence
 * génétique et prépare les données de parenté pour l'arbre phylogénétique (Step 5).
 */
export class SpeciesRegistry {
  private speciesList: SpeciesRecord[] = [];
  private speciesById = new Map<number, SpeciesRecord>();
  private usedNames = new Set<string>();
  private nextId = 1;

  get totalCount(): number {
    return this.speciesList.length;
  }

  get all(): readonly SpeciesRecord[] {
    return this.speciesList;
  }

  getById(id: number): SpeciesRecord | undefined {
    return this.speciesById.get(id);
  }

  private generateName(rng: SeededRng): string {
    const genus = GENERA[Math.floor(rng.next() * GENERA.length)];
    const epithet = EPITHETS[Math.floor(rng.next() * EPITHETS.length)];
    const base = `${genus} ${epithet}`;
    if (!this.usedNames.has(base)) {
      this.usedNames.add(base);
      return base;
    }

    let suffix = 2;
    while (this.usedNames.has(`${base} ${suffix}`)) {
      suffix += 1;
    }
    const unique = `${base} ${suffix}`;
    this.usedNames.add(unique);
    return unique;
  }

  /** Enregistre une nouvelle espèce fondatrice ou issue d'une spéciation. */
  createSpecies(
    parentId: number | null,
    founderGenome: Genome,
    founderBrain: NeuralBrain,
    hue: number,
    createdTick: number,
    rng: SeededRng,
  ): SpeciesRecord {
    const id = this.nextId++;
    const normalizedHue = ((hue % 360) + 360) % 360;
    const record: SpeciesRecord = {
      id,
      name: this.generateName(rng),
      parentId,
      hue: normalizedHue,
      createdTick,
      extinctTick: null,
      founderGenome: cloneGenome(founderGenome),
      founderBrain: cloneBrain(founderBrain),
      livingCount: 0,
      totalBorn: 1,
    };
    record.founderGenome.hue = normalizedHue;
    this.speciesList.push(record);
    this.speciesById.set(id, record);
    return record;
  }

  /**
   * Évalue un nouveau-né par rapport à son espèce parente.
   * Si la divergence génétique + synaptique dépasse `SPECIATION_THRESHOLD`,
   * une nouvelle espèce fille est créée avec sa propre teinte.
   */
  registerBirth(
    parentSpeciesId: number,
    childGenome: Genome,
    childBrain: NeuralBrain,
    tick: number,
    rng: SeededRng,
  ): number {
    const parentSpecies = this.speciesById.get(parentSpeciesId);
    if (!parentSpecies) {
      const created = this.createSpecies(null, childGenome, childBrain, childGenome.hue, tick, rng);
      childGenome.hue = created.hue;
      return created.id;
    }

    const gDist = genomeDistance(childGenome, parentSpecies.founderGenome);
    const bDist = brainDistance(childBrain, parentSpecies.founderBrain);
    const combinedDist = gDist * 0.72 + bDist * 0.28;

    const founder = parentSpecies.founderGenome;
    const keyTraitShift =
      Math.abs(childGenome.diet - founder.diet) >= 0.28 ||
      Math.abs(childGenome.optimalTemp - founder.optimalTemp) >= 10.5 ||
      Math.abs(childGenome.size - founder.size) >= 1.85 ||
      Math.abs(childGenome.maxSpeed - founder.maxSpeed) >= 0.42 ||
      Math.abs(childGenome.aquatic - founder.aquatic) >= 0.32;

    if (combinedDist >= SPECIATION_THRESHOLD || keyTraitShift) {
      const hueShift = rng.range(38, 95) * (rng.next() < 0.5 ? -1 : 1);
      const nextHue = (parentSpecies.hue + hueShift + 360) % 360;
      const daughter = this.createSpecies(
        parentSpecies.id,
        childGenome,
        childBrain,
        nextHue,
        tick,
        rng,
      );
      childGenome.hue = daughter.hue;
      return daughter.id;
    }

    // Même espèce : garde la couleur familiale avec une très légère nuance
    parentSpecies.totalBorn += 1;
    parentSpecies.extinctTick = null;
    childGenome.hue = (parentSpecies.hue + rng.range(-7, 7) + 360) % 360;
    return parentSpecies.id;
  }

  /** Met à jour les effectifs vivants et marque les espèces éteintes. Retourne le nombre d'espèces actives. */
  syncLivingCounts(creatures: readonly { speciesId: number }[], tick: number): number {
    for (let i = 0; i < this.speciesList.length; i += 1) {
      this.speciesList[i].livingCount = 0;
    }

    for (let i = 0; i < creatures.length; i += 1) {
      const sp = this.speciesById.get(creatures[i].speciesId);
      if (sp) {
        sp.livingCount += 1;
        sp.extinctTick = null;
      }
    }

    let activeCount = 0;
    for (let i = 0; i < this.speciesList.length; i += 1) {
      const sp = this.speciesList[i];
      if (sp.livingCount > 0) {
        activeCount += 1;
      } else if (sp.extinctTick === null) {
        sp.extinctTick = tick;
      }
    }

    return activeCount;
  }

  /** Retourne un résumé léger de toutes les lignées pour l'arbre phylogénétique. */
  getSummaries(): SpeciesSummary[] {
    return this.speciesList.map((sp) => ({
      id: sp.id,
      name: sp.name,
      parentId: sp.parentId,
      hue: sp.hue,
      createdTick: sp.createdTick,
      extinctTick: sp.extinctTick,
      livingCount: sp.livingCount,
      totalBorn: sp.totalBorn,
      founderDiet: sp.founderGenome.diet,
    }));
  }

  serialize(): { nextId: number; items: SerializedSpeciesRecord[] } {
    return {
      nextId: this.nextId,
      items: this.speciesList.map((sp) => ({
        id: sp.id,
        name: sp.name,
        parentId: sp.parentId,
        hue: sp.hue,
        createdTick: sp.createdTick,
        extinctTick: sp.extinctTick,
        founderGenome: cloneGenome(sp.founderGenome),
        founderBrain: serializeBrain(sp.founderBrain),
        livingCount: sp.livingCount,
        totalBorn: sp.totalBorn,
      })),
    };
  }

  restore(data: { nextId: number; items: SerializedSpeciesRecord[] }): void {
    this.speciesList = [];
    this.speciesById.clear();
    this.usedNames.clear();
    this.nextId = data.nextId;

    for (let i = 0; i < data.items.length; i += 1) {
      const raw = data.items[i];
      const record: SpeciesRecord = {
        id: raw.id,
        name: raw.name,
        parentId: raw.parentId,
        hue: raw.hue,
        createdTick: raw.createdTick,
        extinctTick: raw.extinctTick,
        founderGenome: cloneGenome(raw.founderGenome),
        founderBrain: deserializeBrain(raw.founderBrain),
        livingCount: raw.livingCount,
        totalBorn: raw.totalBorn,
      };
      this.speciesList.push(record);
      this.speciesById.set(record.id, record);
      this.usedNames.add(record.name);
    }
  }
}
