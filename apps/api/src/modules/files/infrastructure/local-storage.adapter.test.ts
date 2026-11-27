import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StoragePort } from '../application/storage-port';
import { LocalStorageAdapter } from './local-storage.adapter';
import { InvalidStorageKeyError } from './storage-key';

describe('LocalStorageAdapter', () => {
  let dir = '';
  let storage: StoragePort;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'innovo-storage-'));
    storage = new LocalStorageAdapter(join(dir, 'var'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('stores, reads, checks and deletes bytes under nested keys', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    await storage.put('attachments/p1/s1/a1', bytes, 'application/pdf');
    expect(await storage.exists('attachments/p1/s1/a1')).toBe(true);
    expect(Array.from((await storage.get('attachments/p1/s1/a1')) ?? [])).toEqual([1, 2, 3]);
    await storage.delete('attachments/p1/s1/a1');
    expect(await storage.exists('attachments/p1/s1/a1')).toBe(false);
    expect(await storage.get('attachments/p1/s1/a1')).toBeNull();
  });

  it('replaces the bytes of an existing key and leaves no temporary file', async () => {
    await storage.put('files/a', new Uint8Array([1]), 'text/plain');
    await storage.put('files/a', new Uint8Array([9, 9]), 'text/plain');
    expect(Array.from((await storage.get('files/a')) ?? [])).toEqual([9, 9]);
    expect(await readdir(join(dir, 'var', 'files'))).toEqual(['a']);
  });

  it('deleting a missing key is not an error', async () => {
    await expect(storage.delete('files/none')).resolves.toBeUndefined();
  });

  it.each(['../escape', 'a/../../b', '/abs', 'a//b', 'a/.hidden', 'a b', 'a\\b', ''])(
    'refuses the key %j',
    async (key) => {
      await expect(storage.put(key, new Uint8Array(), 'text/plain')).rejects.toBeInstanceOf(
        InvalidStorageKeyError,
      );
      await expect(storage.get(key)).rejects.toBeInstanceOf(InvalidStorageKeyError);
    },
  );
});
