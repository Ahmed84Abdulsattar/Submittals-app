import { describe, expect, it } from 'vitest';
import type { EventBus, EventDefinition } from '../../../../platform/events';
import type { JsonObject } from '../../../../platform/json';
import { MemoryStateStore } from '../infrastructure/memory-state.store';
import { SourceFileChanged, SourceFilesGone } from './events';
import { PollFolders } from './poll-folders.use-case';
import { DELTA_STATE_KEY, type ChangeSet, type SourceFilesPort } from './ports';

class RecordingBus implements EventBus {
  readonly published: { name: string; payload: JsonObject }[] = [];

  publish<T extends JsonObject>(event: EventDefinition<T>, payload: T): Promise<void> {
    this.published.push({ name: event.name, payload });
    return Promise.resolve();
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
    const poll = new PollFolders(port, state, bus);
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
          origin: 'sharepoint',
          uploadedBy: null,
        },
      },
    ]);
    expect(await state.get(DELTA_STATE_KEY)).toBe('T2');
    await poll.run();
    expect(seen).toEqual([null, 'T2']);
  });

  it('announces many files that left in parts', async () => {
    const ids = Array.from({ length: 1001 }, (_, i) => `item-${i}`);
    const port: SourceFilesPort = {
      pollChanges: () => Promise.resolve<ChangeSet>({ files: [], goneItemIds: ids, nextToken: 'T2' }),
      download: unused,
      describe: () => Promise.resolve(null),
    };
    const bus = new RecordingBus();
    expect(await new PollFolders(port, new MemoryStateStore(), bus).run()).toEqual({ changed: 0, gone: 1001 });
    expect(bus.published.map((e) => (e.payload['itemIds'] as string[]).length)).toEqual([500, 500, 1]);
  });

  it('keeps the old delta link when the poll fails, so the same changes come again', async () => {
    const state = new MemoryStateStore();
    await state.set(DELTA_STATE_KEY, 'T1');
    const port: SourceFilesPort = {
      pollChanges: () => Promise.reject(new TypeError('graph down')),
      download: unused,
      describe: () => Promise.resolve(null),
    };
    await expect(new PollFolders(port, state, new RecordingBus()).run()).rejects.toThrow('graph down');
    expect(await state.get(DELTA_STATE_KEY)).toBe('T1');
  });
});
