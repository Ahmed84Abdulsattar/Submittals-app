// @vitest-environment node
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createIndexedDbStore } from './store';

describe('IndexedDB store', () => {
  it('starts empty', async () => {
    const store = createIndexedDbStore('test-empty');
    await expect(store.get('anything')).resolves.toBeUndefined();
  });

  it('round-trips, deletes and clears values', async () => {
    const store = createIndexedDbStore('test-round-trip');
    await store.set('a', { reference: 'X-1' });
    await store.set('b', 2);
    await expect(store.get('a')).resolves.toEqual({ reference: 'X-1' });
    await store.delete('a');
    await expect(store.get('a')).resolves.toBeUndefined();
    await store.clear();
    await expect(store.get('b')).resolves.toBeUndefined();
  });

  it('persists across store instances (survives a page reload)', async () => {
    await createIndexedDbStore('test-persist').set('k', 'v');
    await expect(createIndexedDbStore('test-persist').get('k')).resolves.toBe('v');
  });
});
