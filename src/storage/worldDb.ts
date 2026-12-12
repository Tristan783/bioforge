import { getSeasonState } from '../engine/seasons';
import type {
  SavedWorldMeta,
  SavedWorldRecord,
  SerializedWorldState,
} from '../shared/types';

const DB_NAME = 'bioforge-db';
const DB_VERSION = 1;
const STORE_NAME = 'worlds';

export const AUTOSAVE_ID = '__autosave__';

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openWorldDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB indisponible dans ce navigateur.'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erreur ouverture IndexedDB.'));
  });
}

function runTx<T>(
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openWorldDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        const req = executor(store);

        let result: T;
        req.onsuccess = () => {
          result = req.result;
        };
        tx.oncomplete = () => {
          db.close();
          resolve(result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('Erreur transaction IndexedDB.'));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error('Transaction IndexedDB annulée.'));
        };
      }),
  );
}

export function buildWorldMeta(
  id: string,
  name: string,
  isAutosave: boolean,
  state: SerializedWorldState,
  thumbnail?: string,
): SavedWorldMeta {
  const seasonState = getSeasonState(state.tick, state.config.seasonIntensity);

  let activeSpeciesCount = 0;
  for (let i = 0; i < state.species.items.length; i += 1) {
    if (state.species.items[i].livingCount > 0) {
      activeSpeciesCount += 1;
    }
  }

  let maxGeneration = 1;
  for (let i = 0; i < state.creatures.items.length; i += 1) {
    if (state.creatures.items[i].generation > maxGeneration) {
      maxGeneration = state.creatures.items[i].generation;
    }
  }

  return {
    id,
    name: name.trim() || state.config.seed,
    isAutosave,
    savedAt: state.savedAt,
    seed: state.config.seed,
    mapSize: state.config.mapSize,
    tick: state.tick,
    year: seasonState.year,
    season: seasonState.season,
    creatureCount: state.creatures.items.length,
    plantCount: state.plants.items.length,
    activeSpeciesCount,
    maxGeneration,
    thumbnail,
  };
}

export function createWorldSlotId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `world-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function saveWorldToDb(record: SavedWorldRecord): Promise<void> {
  await runTx('readwrite', (store) => store.put(record));
}

export async function loadWorldFromDb(id: string): Promise<SavedWorldRecord | null> {
  if (!isIndexedDbAvailable()) return null;
  const result = await runTx<SavedWorldRecord | undefined>('readonly', (store) => store.get(id));
  return result ?? null;
}

export async function listSavedWorlds(): Promise<SavedWorldMeta[]> {
  if (!isIndexedDbAvailable()) return [];
  const records = await runTx<SavedWorldRecord[]>('readonly', (store) => store.getAll());
  return records
    .map((r) => r.meta)
    .sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime());
}

export async function deleteWorldFromDb(id: string): Promise<void> {
  await runTx('readwrite', (store) => store.delete(id));
}

export async function renameWorldInDb(id: string, newName: string): Promise<SavedWorldMeta | null> {
  const existing = await loadWorldFromDb(id);
  if (!existing) return null;
  const trimmed = newName.trim();
  if (!trimmed) return existing.meta;

  const updated: SavedWorldRecord = {
    ...existing,
    meta: {
      ...existing.meta,
      name: trimmed,
    },
    state: {
      ...existing.state,
      name: trimmed,
    },
  };
  await saveWorldToDb(updated);
  return updated.meta;
}

export async function duplicateWorldInDb(id: string): Promise<SavedWorldMeta | null> {
  const existing = await loadWorldFromDb(id);
  if (!existing) return null;

  const copyId = createWorldSlotId();
  const now = new Date().toISOString();
  const copyName = `${existing.meta.name} (copie)`;

  const copyRecord: SavedWorldRecord = {
    id: copyId,
    meta: {
      ...existing.meta,
      id: copyId,
      name: copyName,
      isAutosave: false,
      savedAt: now,
    },
    state: {
      ...existing.state,
      name: copyName,
      savedAt: now,
    },
  };

  await saveWorldToDb(copyRecord);
  return copyRecord.meta;
}
