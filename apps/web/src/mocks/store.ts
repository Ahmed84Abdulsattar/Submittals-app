import { clear, createStore, del, get, set } from 'idb-keyval';

/**
 * Key-value persistence for the mock API, kept in the browser's IndexedDB so demo data survives reloads.
 * Values come back as `unknown`: handlers validate every read with the @innovo/contracts schemas,
 * because data saved by an older version of the app may no longer match.
 */
export interface Store {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

export const MOCK_DB_NAME = 'innovo-mock-api';
const MOCK_STORE_NAME = 'records';

export function createIndexedDbStore(dbName = MOCK_DB_NAME): Store {
  const idb = createStore(dbName, MOCK_STORE_NAME);
  return {
    get: (key) => get<unknown>(key, idb),
    set: (key, value) => set(key, value, idb),
    delete: (key) => del(key, idb),
    clear: () => clear(idb),
  };
}
