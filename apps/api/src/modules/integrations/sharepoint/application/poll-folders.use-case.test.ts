import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../../platform/clock';
import type { EventBus, EventDefinition } from '../../../../platform/events';
import type { JsonObject } from '../../../../platform/json';
import { MemoryStateStore } from '../infrastructure/memory-state.store';
import { SourceFileChanged, SourceFilesGone } from './events';
import { PollFolders } from './poll-folders.use-case';
import { DELTA_STATE_KEY, LAST_LISTING_STATE_KEY, LAST_POLL_STATE_KEY, type ChangeSet, type SourceFilesPort } from './ports';

class RecordingBus implements EventBus {
  readonly published: { name: string; payload: JsonObject }[] = [];

  publish<T extends JsonObject>(event: EventDefinition<T>, payload: T): Promise<void> {
    this.published.push({ name: event.name, payload });
    return Promise.resolve();
  }

  /** Set: announcing this event fails, as when the job queue does not answer. */
  failOn: string | null = null;

  publishOrFail<T extends JsonObject>(event: EventDefinition<T>, payload: T): Promise<void> {
    return this.failOn === event.name ? Promise.reject(new TypeError('queue down')) : this.publish(event, payload);
  }

  subscribe(): () => void {
    return () => undefined;
  }
}

const file = {
  itemId: '9',
  name: 'a.xlsx',
  logType: 'SD' as const,
  eTag: 'e1',
  lastModifiedAt: '2026-10-19T08:00:00.000Z',
  sizeBytes: 1,
  folderPath: 'F',
};

const clock = new FixedClock(new Date('2026-10-19T09:00:00.000Z'));
const unused = (): Promise<Uint8Array> => Promise.reject(new TypeError('unused'));

describe('PollFolders', () => {
  it('announces each changed file and moves the delta link afterwards', async () => {
    const seen: (string | null)[] = [];
    const port: SourceFilesPort = {
      pollChanges: (token) => {
        seen.push(token);
        return Promise.resolve<ChangeSet>({ files: [file], goneItemIds: ['x'], nextToken: 'T2' });
      },
      download: unused,
      describe: () => Promise.resolve(null),
    };
    const state = new MemoryStateStore();
    const bus = new RecordingBus();
    const poll = new PollFolders(port, state, bus, clock);
    expect(await poll.run()).toEqual({ changed: 1, gone: 1 });
    expect(seen).toEqual([null]);
    expect(bus.published).toEqual([
      { name: SourceFilesGone.name, payload: { itemIds: ['x'] } },
      {
        name: SourceFileChanged.name,
        payload: {
          sourceFileRef: 'sp:9',
          logType: 'SD',
          eTag: 'e1',
          fileName: 'a.xlsx',
          folderPath: 'F',
          lastModifiedAt: file.lastModifiedAt,
          sizeBytes: 1,
          origin: 'sharepoint',
          uploadedBy: null,
        },
      },
    ]);
    expect(await state.get(DELTA_STATE_KEY)).toBe('T2');
    await poll.run();
    expect(seen).toEqual([null, 'T2']);
  });

  it('once a day announces every file in the folders, each version once, and keeps the delta link of the changes', async () => {
    const state = new MemoryStateStore();
    await state.set(DELTA_STATE_KEY, 'T1');
    const lost = { ...file, itemId: '7' };
    const seen: (string | null)[] = [];
    const port: SourceFilesPort = {
      pollChanges: (token) => {
        seen.push(token);
        return Promise.resolve<ChangeSet>(
          token === null ? { files: [file, lost], goneItemIds: [], nextToken: 'L' } : { files: token === 'T1' ? [file] : [], goneItemIds: [], nextToken: 'T2' },
        );
      },
      download: unused,
      describe: () => Promise.resolve(null),
    };
    const bus = new RecordingBus();
    const at = (iso: string) => new PollFolders(port, state, bus, new FixedClock(new Date(iso)));
    const announced = () => bus.published.splice(0).map((e) => e.payload['sourceFileRef']);
    await at('2026-10-19T09:00:00.000Z').run();
    expect(announced()).toEqual(['sp:9', 'sp:7']);
    expect(await state.get(DELTA_STATE_KEY)).toBe('T2');
    await at('2026-10-20T08:59:00.000Z').run();
    expect(announced()).toEqual([]);
    bus.failOn = SourceFileChanged.name;
    await expect(at('2026-10-20T09:00:00.000Z').run()).rejects.toThrow('queue down');
    bus.failOn = null;
    await at('2026-10-20T09:05:00.000Z').run();
    expect(announced()).toEqual(['sp:9', 'sp:7']);
    expect(seen).toEqual(['T1', null, 'T2', 'T2', null, 'T2', null]);
  });

  it('announces many files that left in parts', async () => {
    const ids = Array.from({ length: 1001 }, (_, i) => `item-${i}`);
    const port: SourceFilesPort = {
      pollChanges: () => Promise.resolve<ChangeSet>({ files: [], goneItemIds: ids, nextToken: 'T2' }),
      download: unused,
      describe: () => Promise.resolve(null),
    };
    const bus = new RecordingBus();
    expect(await new PollFolders(port, new MemoryStateStore(), bus, clock).run()).toEqual({ changed: 0, gone: 1001 });
    expect(bus.published.map((e) => (e.payload['itemIds'] as string[]).length)).toEqual([500, 500, 1]);
  });

  it.each([SourceFileChanged.name, SourceFilesGone.name])('keeps the old delta link when %s could not be queued', async (name) => {
    const state = new MemoryStateStore();
    await state.set(DELTA_STATE_KEY, 'T1');
    await state.set(LAST_LISTING_STATE_KEY, clock.now().toISOString());
    const seen: (string | null)[] = [];
    const port: SourceFilesPort = {
      pollChanges: (token) => {
        seen.push(token);
        return Promise.resolve<ChangeSet>({ files: [file], goneItemIds: ['x'], nextToken: 'T2' });
      },
      download: unused,
      describe: () => Promise.resolve(null),
    };
    const bus = new RecordingBus();
    const poll = new PollFolders(port, state, bus, clock);
    bus.failOn = name;
    await expect(poll.run()).rejects.toThrow('queue down');
    expect(await state.get(DELTA_STATE_KEY)).toBe('T1');
    expect(await state.get(LAST_POLL_STATE_KEY)).toBeNull();
    // The next poll asks from the same place and finds the file again.
    bus.failOn = null;
    await poll.run();
    expect(seen).toEqual(['T1', 'T1']);
    expect(await state.get(DELTA_STATE_KEY)).toBe('T2');
  });

  it('a complete listing (expired link) announces what it found, so the files that left meanwhile are noted; no second listing', async () => {
    const state = new MemoryStateStore();
    await state.set(DELTA_STATE_KEY, 'T1');
    const seen: (string | null)[] = [];
    const port: SourceFilesPort = {
      pollChanges: (token) => {
        seen.push(token);
        return Promise.resolve<ChangeSet>({ files: [file], goneItemIds: [], nextToken: 'L', complete: true });
      },
      download: unused,
      describe: () => Promise.resolve(null),
    };
    const bus = new RecordingBus();
    await new PollFolders(port, state, bus, clock).run();
    expect(bus.published[0]).toEqual({ name: SourceFilesGone.name, payload: { itemIds: [], listed: { itemIds: ['9'], at: clock.now().toISOString() } } });
    expect(bus.published.map((e) => e.name)).toEqual([SourceFilesGone.name, SourceFileChanged.name]);
    expect(seen).toEqual(['T1']);
    expect(await state.get(LAST_LISTING_STATE_KEY)).toBe(clock.now().toISOString());
  });

  it('the daily listing announces what it found; a listing that fails or is not complete marks nothing', async () => {
    const state = new MemoryStateStore();
    await state.set(DELTA_STATE_KEY, 'T1');
    let listing: () => Promise<ChangeSet> = () => Promise.reject(new TypeError('graph down'));
    const port: SourceFilesPort = {
      pollChanges: (token) => (token === null ? listing() : Promise.resolve<ChangeSet>({ files: [], goneItemIds: [], nextToken: 'T2' })),
      download: unused,
      describe: () => Promise.resolve(null),
    };
    const bus = new RecordingBus();
    const poll = new PollFolders(port, state, bus, clock);
    await expect(poll.run()).rejects.toThrow('graph down');
    listing = () => Promise.resolve({ files: [file], goneItemIds: [], nextToken: 'L' });
    await poll.run();
    expect(bus.published.filter((e) => e.payload['listed'] !== undefined)).toEqual([]);
    await state.delete(LAST_LISTING_STATE_KEY);
    listing = () => Promise.resolve({ files: [file], goneItemIds: [], nextToken: 'L', complete: true });
    await poll.run();
    expect(bus.published.filter((e) => e.payload['listed'] !== undefined).map((e) => e.payload)).toEqual([
      { itemIds: [], listed: { itemIds: ['9'], at: clock.now().toISOString() } },
    ]);
    expect(await state.get(DELTA_STATE_KEY)).toBe('T2');
  });

  it('keeps the old delta link when the poll fails, so the same changes come again', async () => {
    const state = new MemoryStateStore();
    await state.set(DELTA_STATE_KEY, 'T1');
    const port: SourceFilesPort = {
      pollChanges: () => Promise.reject(new TypeError('graph down')),
      download: unused,
      describe: () => Promise.resolve(null),
    };
    await expect(new PollFolders(port, state, new RecordingBus(), clock).run()).rejects.toThrow('graph down');
    expect(await state.get(DELTA_STATE_KEY)).toBe('T1');
  });
});
