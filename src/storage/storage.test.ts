import { describe, expect, it } from 'vitest';
import { Simulation } from '../engine/simulation';
import { DEFAULT_SIMULATION_CONFIG } from '../shared/types';
import { buildShareUrl, decodeConfigFromSearch, encodeConfigToQuery } from './shareUrl';
import { buildSaveFilename, parseBioForgeJson, stringifyBioForgeJson, validateSerializedWorld } from './validation';

describe('Persistance & Déterminisme Step 6', () => {
  it('restaure une simulation à l’identique au tick près après sérialisation JSON', () => {
    const simA = new Simulation({
      seed: 'save-determinism-42',
      mapSize: 'small',
      initialCreatures: 40,
      mutationRate: 0.25,
      mutationStrength: 0.3,
    });

    for (let i = 0; i < 300; i += 1) {
      simA.step();
    }

    const serialized = simA.serialize('Expérience Alpha');
    const json = stringifyBioForgeJson(serialized);
    const parsed = parseBioForgeJson(json);

    const simB = new Simulation();
    simB.loadState(parsed);

    for (let i = 0; i < 250; i += 1) {
      simA.step();
      simB.step();
    }

    simA.setObservatoryOpen(true);
    simB.setObservatoryOpen(true);

    const snapA = simA.getSnapshot(false, 1, 0);
    const snapB = simB.getSnapshot(false, 1, 0);

    expect(snapB.tick).toBe(snapA.tick);
    expect(snapB.tick).toBe(550);
    expect(snapB.plantCount).toBe(snapA.plantCount);
    expect(snapB.creatureCount).toBe(snapA.creatureCount);
    expect(snapB.carcassCount).toBe(snapA.carcassCount);
    expect(snapB.activeSpeciesCount).toBe(snapA.activeSpeciesCount);
    expect(snapB.totalSpeciesCount).toBe(snapA.totalSpeciesCount);
    expect(snapB.maxGeneration).toBe(snapA.maxGeneration);
    expect(snapB.heartbeatPhase).toBeCloseTo(snapA.heartbeatPhase, 10);
    expect(Array.from(snapB.plantBuffer)).toEqual(Array.from(snapA.plantBuffer));
    expect(Array.from(snapB.creatureBuffer)).toEqual(Array.from(snapA.creatureBuffer));
    expect(Array.from(snapB.carcassBuffer)).toEqual(Array.from(snapA.carcassBuffer));
    expect(snapB.observatoryData?.history).toEqual(snapA.observatoryData?.history);
    expect(snapB.observatoryData?.species).toEqual(snapA.observatoryData?.species);
  });

  it('rejette les fichiers JSON corrompus, versions inconnues et champs manquants', () => {
    expect(() => parseBioForgeJson('{not valid json')).toThrow();
    expect(() => validateSerializedWorld({ format: 'autre', formatVersion: 1 })).toThrow(
      /Format de fichier non reconnu/,
    );
    expect(() =>
      validateSerializedWorld({ format: 'bioforge-world', formatVersion: 1 }),
    ).toThrow(/Version de sauvegarde non supportée/);
    expect(() =>
      validateSerializedWorld({ format: 'bioforge-world', formatVersion: 2 }),
    ).toThrow(/Version de sauvegarde non supportée/);
    expect(() =>
      validateSerializedWorld({ format: 'bioforge-world', formatVersion: 3 }),
    ).toThrow(/Version de sauvegarde non supportée/);
    expect(() =>
      validateSerializedWorld({ format: 'bioforge-world', formatVersion: 4 }),
    ).toThrow(/Version de sauvegarde non supportée/);
    expect(() =>
      validateSerializedWorld({ format: 'bioforge-world', formatVersion: 99 }),
    ).toThrow(/Version de sauvegarde non supportée/);

    const valid = new Simulation({ seed: 'valid-seed', mapSize: 'small' }).serialize();
    const withoutCreatures: Record<string, unknown> = { ...valid, creatures: null };
    expect(() => validateSerializedWorld(withoutCreatures)).toThrow(
      /Données des créatures manquantes/,
    );
  });

  it('encode et décode proprement les liens de partage de monde', () => {
    expect(decodeConfigFromSearch('')).toBeNull();
    expect(decodeConfigFromSearch('?foo=bar')).toBeNull();

    const customConfig = {
      ...DEFAULT_SIMULATION_CONFIG,
      seed: 'galapagos & corail #7',
      mapSize: 'large' as const,
      lifeOrigin: 'ocean' as const,
      seaLevel: 0.51,
      mountainStrength: 1.45,
      baseTemperature: 22,
      baseHumidity: 0.8,
      seasonIntensity: 0.3,
      initialCreatures: 120,
      mutationRate: 0.25,
      mutationStrength: 0.4,
      autoReseed: false,
    };

    const query = encodeConfigToQuery(customConfig);
    const decoded = decodeConfigFromSearch(`?${query}`);
    expect(decoded).toEqual({
      seed: 'galapagos & corail #7',
      mapSize: 'large',
      lifeOrigin: 'ocean',
      seaLevel: 0.51,
      mountainStrength: 1.45,
      baseTemperature: 22,
      baseHumidity: 0.8,
      seasonIntensity: 0.3,
      initialCreatures: 120,
      mutationRate: 0.25,
      mutationStrength: 0.4,
      autoReseed: false,
    });

    const url = buildShareUrl(DEFAULT_SIMULATION_CONFIG, 'http://localhost:5173/');
    expect(url).toBe('http://localhost:5173/?seed=bioforge-alpha');

    // Clamping des valeurs hors bornes
    const clamped = decodeConfigFromSearch('?seed=test&sea=99&temp=-50&pop=5000');
    expect(clamped?.seaLevel).toBe(0.62);
    expect(clamped?.baseTemperature).toBe(-4);
    expect(clamped?.initialCreatures).toBe(200);
  });

  it('génère un nom de fichier .bioforge.json propre', () => {
    expect(buildSaveFilename('Écosystème Boréal!', 'boréal-12', 7200)).toBe(
      'bioforge-ecosysteme-boreal-t7200.bioforge.json',
    );
  });
});
