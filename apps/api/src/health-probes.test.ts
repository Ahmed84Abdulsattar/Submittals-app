import { describe, expect, it } from 'vitest';
import { storageKeySegments } from './modules/files/infrastructure/storage-key';
import { probeKeyOf, storageProbe } from './health-probes.module';
import type { StoragePort } from './modules/files';

function memoryStorage(fail = { put: false }, keys = new Set<string>()): StoragePort & { writes: number; keys: Set<string>; written: string[] } {
  const store = {
    writes: 0,
    keys,
    written: [] as string[],
    put: (key: string) => {
      if (fail.put) return Promise.reject(new Error('container not found'));
      store.writes += 1;
      store.written.push(key);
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

describe('storage readiness probe: one file per process (L3)', () => {
  it('two replicas on one storage never read or delete each other\'s probe file', async () => {
    const shared = new Set<string>();
    const a = memoryStorage({ put: false }, shared);
    const b = memoryStorage({ put: false }, shared);
    const one = storageProbe(a, () => 0, probeKeyOf('api-1', 7));
    const two = storageProbe(b, () => 0, probeKeyOf('api-2', 7));
    // Replica one deletes its file while replica two is between its put and its read back.
    const get = b.get.bind(b);
    b.get = async (key) => {
      await one.ping();
      return get(key);
    };
    await expect(two.ping()).resolves.toBeUndefined();
    expect(new Set([...a.written, ...b.written]).size).toBe(2);
    expect(shared.size).toBe(0);
  });

  it('the key names the host and the process, with only the characters a storage key allows', () => {
    expect(probeKeyOf('api-7f9c', 42)).toBe('health/ready-probe-api-7f9c-42.txt');
    expect(probeKeyOf('Worker.Prod_01.internal', 1)).toBe('health/ready-probe-Worker-Prod-01-internal-1.txt');
    expect(probeKeyOf('../..', 3)).toBe('health/ready-probe-host-3.txt');
    expect(probeKeyOf('x'.repeat(300), 9)).toHaveLength('health/ready-probe-'.length + 63 + '-9.txt'.length);
    for (const host of ['api-7f9c', 'Worker.Prod_01.internal', '../..', 'ü ß', 'x'.repeat(300)]) {
      expect(() => storageKeySegments(probeKeyOf(host, 12345))).not.toThrow();
    }
  });

  it('by default the key of this process', async () => {
    const storage = memoryStorage();
    await storageProbe(storage, () => 0).ping();
    expect(storage.written).toEqual([expect.stringMatching(new RegExp(`^health/ready-probe-[A-Za-z0-9-]+-${process.pid}\\.txt$`))]);
  });
});
