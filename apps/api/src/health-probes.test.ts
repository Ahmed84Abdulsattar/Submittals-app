import { describe, expect, it } from 'vitest';
import { storageProbe } from './health-probes.module';
import type { StoragePort } from './modules/files';

function memoryStorage(fail = { put: false }): StoragePort & { writes: number; keys: Set<string> } {
  const keys = new Set<string>();
  const store = {
    writes: 0,
    keys,
    put: (key: string) => {
      if (fail.put) return Promise.reject(new Error('container not found'));
      store.writes += 1;
      keys.add(key);
      return Promise.resolve();
    },
    get: (key: string) => Promise.resolve(keys.has(key) ? new Uint8Array([1]) : null),
    delete: (key: string) => {
      keys.delete(key);
      return Promise.resolve();
    },
    exists: (key: string) => Promise.resolve(keys.has(key)),
  };
  return store;
}

describe('storage readiness probe', () => {
  it('writes, reads back and deletes a probe file, at most once a minute', async () => {
    let now = 0;
    const storage = memoryStorage();
    const probe = storageProbe(storage, () => now);
    await probe.ping();
    await probe.ping();
    expect(storage.writes).toBe(1);
    expect(storage.keys.size).toBe(0);
    now = 60_000;
    await probe.ping();
    expect(storage.writes).toBe(2);
    expect(probe).toMatchObject({ name: 'storage', required: false });
  });

  it('fails while the storage refuses writes and retries on the next probe', async () => {
    const fail = { put: true };
    const storage = memoryStorage(fail);
    const probe = storageProbe(storage, () => 0);
    await expect(probe.ping()).rejects.toThrow();
    fail.put = false;
    await expect(probe.ping()).resolves.toBeUndefined();
  });
});
