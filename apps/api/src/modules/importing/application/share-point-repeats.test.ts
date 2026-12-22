import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import { InProcessEventBus } from '../../../platform/events/in-process-event-bus';
import { InMemoryJobQueue, JobCatalog } from '../../../platform/jobs/testing';
import { SourceFilesGone } from '../../integrations/sharepoint';
import { failedSyncEntries } from './attention-summary.use-case';
import { ADMIN, buildWorld } from './importing.fixture';
import { ImportingJobsRegistration } from './jobs.registration';
import { PruneFileHistory } from './prune-file-history.use-case';
import { PruneRunDetails } from './prune-run-details.use-case';
import { SweepUploads } from './sweep-uploads.use-case';
import { msWorkbook, upload } from './workbooks.fixture';

const version = (eTag: string, itemId = 'item-1') => ({
  sourceFileRef: `sp:${itemId}`,
  logType: 'MS' as const,
  eTag,
  fileName: 'i200 MS.xlsx',
  folderPath: 'Submittals/Materials',
  lastModifiedAt: '2026-10-18T07:30:00.000Z',
  sizeBytes: 40_000,
});

describe('SharePoint versions are read once (L2)', () => {
  it('a log uploaded by hand and then found unchanged in SharePoint is linked to the item, so it is not read again', async () => {
    const w = buildWorld();
    const bytes = msWorkbook('i200');
    await w.sync.execute(upload(bytes));
    w.sharepoint.set('item-1', bytes);
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('applied');
    expect([...w.files.files.values()]).toMatchObject([{ origin: 'UPLOAD', sharepointItemId: 'item-1', eTag: '"e1"', status: 'ACTIVE' }]);
    w.sharepoint.delete('item-1'); // a download would fail
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('already-read');
    expect(w.runs.runs.size).toBe(1);
  });

  it('a version whose apply keeps failing is tried again, but keeps one failed file and run, shown under "Needs your attention"', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    const project = w.projects.add('i200');
    for (let attempt = 0; attempt < 3; attempt += 1) {
      w.rows.failNext = new TypeError('transient');
      await expect(w.sharePointFile.execute(version('"e1"'))).rejects.toThrow('transient');
    }
    expect([w.files.files.size, w.runs.runs.size]).toEqual([1, 1]);
    expect([...w.runs.runs.values()]).toMatchObject([{ status: 'FAILED', fileETag: '"e1"' }]);
    expect(failedSyncEntries((await w.catalog.list({})).reverse())).toHaveLength(1);
    expect((await w.attention.execute(ADMIN)).failedFiles).toHaveLength(1);
    w.rows.failNext = null;
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('applied');
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(51);
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('already-read');
  });

  it('a version that cannot be downloaded day after day keeps one failed record', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    await w.sharePointFile.execute(version('"e1"'));
    w.sharepoint.delete('item-1');
    for (let day = 0; day < 3; day += 1) await expect(w.sharePointFile.execute(version('"e2"'), true)).rejects.toThrow('no bytes');
    expect([w.files.files.size, w.runs.runs.size]).toEqual([2, 2]);
    expect([...w.runs.runs.values()].at(-1)).toMatchObject({ status: 'FAILED', fileETag: '"e2"' });
  });
});

describe('a complete listing notes the known files that left (L7)', () => {
  it('marks every known SharePoint file not in the listing, never a listed one or an upload that never met SharePoint', async () => {
    const w = buildWorld();
    const clock = new FixedClock(new Date('2026-10-20T08:00:00.000Z'));
    const queue = new InMemoryJobQueue(new JobCatalog());
    const bus = new InProcessEventBus(clock, { handlerFailed: () => undefined });
    const runDetails = new PruneRunDetails({ deleteOfReplacedFiles: () => Promise.resolve(0) }, clock);
    const fileHistory = new PruneFileHistory({ replacedBefore: () => Promise.resolve([]), forget: () => Promise.resolve(false) }, clock);
    const uploads = new SweepUploads(
      { notedBefore: () => Promise.resolve([]), inUse: () => Promise.resolve(new Set()), deleteCopy: () => Promise.resolve(), forget: () => Promise.resolve() },
      clock,
    );
    new ImportingJobsRegistration(bus, queue, queue, w.sharePointFile, w.files, clock, runDetails, fileHistory, uploads).onModuleInit();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    w.sharepoint.set('item-2', msWorkbook('i201'));
    await w.sharePointFile.execute(version('"e1"'));
    await w.sharePointFile.execute(version('"e1"', 'item-2'));
    await w.sync.execute(upload(msWorkbook('i202')));
    await bus.publishOrFail(SourceFilesGone, { itemIds: [], listed: { itemIds: ['item-2', 'unknown'], at: '2026-10-20T07:59:00.000Z' } });
    await queue.drain();
    const missing = [...w.files.files.values()].map((f) => [f.sharepointItemId, f.missingSince ?? null]);
    expect(missing).toEqual([['item-1', clock.now().toISOString()], ['item-2', null], [null, null]]);
    expect((await w.attention.execute(ADMIN)).missingFiles).toMatchObject([{ projectCode: 'i200' }]);
  });
});
