import { describe, expect, it } from 'vitest';
import { defineJob } from './job';
import { InMemoryJobQueue, JobCatalog } from './testing';

type SyncData = { readonly sourceFileId: string };
const SyncFile = defineJob<SyncData>('importing.sync-file', { concurrency: 'one-active' });
const Poll = defineJob<{ readonly folder: string }>('integrations/sharepoint.poll', {
  concurrency: 'one-waiting-one-active',
});

describe('defineJob', () => {
  it('fills the documented defaults', () => {
    expect(defineJob('notifications.send-email').options).toEqual({
      concurrency: 'parallel',
      retryLimit: 2,
      retryDelaySeconds: 30,
      expireInSeconds: 900,
    });
  });

  it('requires <module>.<kebab-name>', () => {
    expect(() => defineJob('SyncFile')).toThrow(TypeError);
    expect(() => defineJob('importing.SyncFile')).toThrow(TypeError);
  });
});

describe('InMemoryJobQueue', () => {
  it('keeps sent jobs pending until drained, then runs their handler with the data', async () => {
    const queue = new InMemoryJobQueue(new JobCatalog());
    const seen: string[] = [];
    queue.handle(SyncFile, async (data, context) => {
      seen.push(`${data.sourceFileId}#${context.retryCount}`);
    });

    const id = await queue.send(SyncFile, { sourceFileId: 'sd-1' }, { key: 'sd-1' });
    expect(id).not.toBeNull();
    expect(queue.pending).toHaveLength(1);
    expect(seen).toEqual([]);

    expect(await queue.drain()).toBe(1);
    expect(seen).toEqual(['sd-1#0']);
  });

  it('drops a second waiting job with the same key for one-waiting-one-active queues', async () => {
    const queue = new InMemoryJobQueue(new JobCatalog());
    expect(await queue.send(Poll, { folder: 'SD' }, { key: 'SD' })).not.toBeNull();
    expect(await queue.send(Poll, { folder: 'SD' }, { key: 'SD' })).toBeNull();
    expect(await queue.send(Poll, { folder: 'MS' }, { key: 'MS' })).not.toBeNull();
  });

  it('runs jobs that handlers enqueue in the same drain', async () => {
    const queue = new InMemoryJobQueue(new JobCatalog());
    queue.handle(Poll, async (data) => {
      await queue.send(SyncFile, { sourceFileId: `${data.folder}-file` });
    });
    const synced: string[] = [];
    queue.handle(SyncFile, async (data) => {
      synced.push(data.sourceFileId);
    });
    await queue.send(Poll, { folder: 'SD' });
    expect(await queue.drain()).toBe(2);
    expect(synced).toEqual(['SD-file']);
  });

  it('refuses a second handler for the same job and a job without a handler', async () => {
    const queue = new InMemoryJobQueue(new JobCatalog());
    queue.handle(SyncFile, async () => undefined);
    expect(() => queue.handle(SyncFile, async () => undefined)).toThrow(TypeError);
    await queue.send(Poll, { folder: 'SD' });
    await expect(queue.drain()).rejects.toThrow('No handler');
  });
});
